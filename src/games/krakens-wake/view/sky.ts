import * as THREE from "three";
import type { Sea } from "../core/constants";
import { seaFor } from "./camera";

export interface Sky {
  readonly moon: THREE.Vector3;
  resize(camera: THREE.PerspectiveCamera, sea: Sea): void;
  update(time: number): void;
  setFlash(value: number): void;
  dispose(): void;
}

function listenReducedMotion(onChange: (value: boolean) => void): () => void {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return (): void => {};
  }
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  const handler = (event: MediaQueryListEvent): void => {
    onChange(event.matches);
  };
  if (typeof query.addEventListener === "function") {
    query.addEventListener("change", handler);
    return (): void => {
      query.removeEventListener("change", handler);
    };
  }
  const legacy = query as MediaQueryList & {
    addListener?: (listener: (event: MediaQueryListEvent) => void) => void;
    removeListener?: (listener: (event: MediaQueryListEvent) => void) => void;
  };
  legacy.addListener?.(handler);
  return (): void => {
    legacy.removeListener?.(handler);
  };
}

const VERTEX_SHADER = /* glsl */ `
uniform float uAspect;
varying vec2 vScreen;

void main() {
  // position.xy is -0.5..0.5 on PlaneGeometry(1,1)
  vScreen = vec2((position.x + 0.5) * uAspect, position.y + 0.5);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT_SHADER = /* glsl */ `
uniform float uAspect;
uniform float uTime;
uniform vec2 uMoon;
uniform float uMoonR;
uniform float uHorizon;
uniform float uFlash;

varying vec2 vScreen;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = rot * p * 2.0;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec2 uv = vScreen;
  float h = clamp((vScreen.y - uHorizon) / (1.0 - uHorizon), 0.0, 1.0);

  // Night gradient by visible band: haze at horizon, night above.
  vec3 hazeColor = vec3(0.15, 0.21, 0.30);
  vec3 nightColor = vec3(0.05, 0.08, 0.14);
  float t = smoothstep(0.12, 0.6, h);
  vec3 col = mix(hazeColor, nightColor, t);

  float d = distance(uv, uMoon);

  // Halo round the moon (kept clear of the horizon line).
  col += vec3(0.45, 0.36, 0.22) * exp(-d / 0.09) * smoothstep(0.0, 0.1, h);

  // Moon: soft grey seas and edge.
  if (d < uMoonR + 0.01) {
    vec2 moonUv = (uv - uMoon) / max(uMoonR, 0.0001);
    float seas = fbm(moonUv * 2.2 + vec2(1.7, 0.3));
    float shade = mix(1.0, 0.88, smoothstep(0.25, 0.85, seas));
    vec3 moonCol = vec3(1.0, 0.96, 0.84) * shade;
    float edge = 1.0 - smoothstep(uMoonR - 0.004, uMoonR, d);
    // Keep the moon round and soft at the rim.
    col = mix(col, moonCol, edge);
  }

  // Clouds in the visible band's own measure, drifting slowly left.
  float drift = uTime * 0.006;
  vec2 p = vec2((vScreen.x + drift) / ((1.0 - uHorizon) * 2.0), h);
  float n =
    0.6 * fbm(p * 2.4) +
    0.28 * fbm(p * 5.3 + 3.0) +
    0.12 * fbm(p * 12.0 + 5.0);

  // Cover a bit more than half of the band; thin out only toward the horizon.
  float density = smoothstep(0.38, 0.46, n);
  density *= smoothstep(0.05, 0.3, h);

  // Thin rags pass over the moon, but at least two thirds stays free.
  float moonClear = smoothstep(uMoonR * 0.9, uMoonR * 1.6, d);
  density *= mix(0.12, 1.0, moonClear);

  if (density > 0.001) {
    vec3 cloudDark = vec3(0.05, 0.07, 0.11);
    vec3 cloudLight = vec3(0.30, 0.36, 0.46);
    float thin = 1.0 - smoothstep(0.47, 0.56, n);
    vec3 cloudCol = mix(cloudDark, cloudLight, thin);

    // Edges near the moon catch its light.
    float moonLight = exp(-d / 0.12);
    vec3 lit = vec3(0.75, 0.62, 0.42);
    float edgeGlow = thin * 0.7 + (1.0 - abs(density - 0.5) * 2.0) * 0.3;
    cloudCol = mix(cloudCol, lit, clamp(moonLight * edgeGlow, 0.0, 1.0));

    // Lightning lights clouds from inside.
    cloudCol += vec3(0.42, 0.48, 0.58) * uFlash * (0.4 + n);

    col = mix(col, cloudCol, clamp(density, 0.0, 1.0));
  }

  // Whole sky flash on top.
  col += vec3(0.10, 0.12, 0.16) * uFlash;

  gl_FragColor = vec4(col, 1.0);
}
`;

export function createSky(scene: THREE.Scene): Sky {
  const moon = new THREE.Vector3();
  const geometry = new THREE.PlaneGeometry(1, 1);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uAspect: { value: 1 },
      uTime: { value: 0 },
      uMoon: { value: new THREE.Vector2(0.68, 0.9) },
      uMoonR: { value: 0.05 },
      uHorizon: { value: 0.81 },
      uFlash: { value: 0 },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    depthTest: false,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = -100;
  mesh.frustumCulled = false;
  scene.add(mesh);

  scene.background = new THREE.Color(0.15, 0.21, 0.3);

  let reducedMotion =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false;
  const stopMotionListen = listenReducedMotion((value) => {
    reducedMotion = value;
  });

  const ndc = new THREE.Vector3();
  const dir = new THREE.Vector3();

  function resize(camera: THREE.PerspectiveCamera, sea: Sea): void {
    const aspect = camera.aspect > 0 ? camera.aspect : 1;
    material.uniforms.uAspect.value = aspect;

    const tall = seaFor(sea.width, sea.height) === "tall";
    material.uniforms.uHorizon.value = tall ? 0.84 : 0.81;
    const down = tall ? 0.105 : 0.12;
    const radius = tall ? 0.045 : 0.06;

    // Moon position in screen-height units (x across, y up from bottom).
    const moonX = 0.68 * aspect;
    const moonY = 1 - down;
    material.uniforms.uMoon.value.set(moonX, moonY);
    material.uniforms.uMoonR.value = radius;

    // Place the plane at distance 700, facing the camera, covering the frustum.
    const distance = 700;
    const vFov = THREE.MathUtils.degToRad(camera.fov);
    const planeHeight = 2 * Math.tan(vFov / 2) * distance;
    const planeWidth = planeHeight * aspect;
    mesh.scale.set(planeWidth, planeHeight, 1);

    camera.getWorldDirection(dir);
    mesh.position.copy(camera.position).addScaledVector(dir, distance);
    mesh.quaternion.copy(camera.quaternion);
    mesh.updateMatrixWorld();

    // Moon world position: unproject the screen point at the plane distance.
    ndc.set(0.68 * 2 - 1, 1 - down * 2, 0.5);
    ndc.unproject(camera);
    moon.copy(ndc.sub(camera.position).normalize());
    // Intersect camera ray with the sky plane (distance along view dir).
    // The plane is perpendicular to camera direction at `distance`.
    const denom = moon.dot(dir);
    if (Math.abs(denom) > 0.00001) {
      moon.multiplyScalar(distance / denom);
    } else {
      moon.multiplyScalar(distance);
    }
    moon.add(camera.position);
  }

  function update(time: number): void {
    material.uniforms.uTime.value = reducedMotion ? 0 : time;
  }

  function setFlash(value: number): void {
    material.uniforms.uFlash.value = value;
  }

  function dispose(): void {
    stopMotionListen();
    scene.remove(mesh);
    geometry.dispose();
    material.dispose();
  }

  return { moon, resize, update, setFlash, dispose };
}
