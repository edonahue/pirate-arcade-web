import * as THREE from "three";
import type { Sea } from "../core/constants";
import { seaFor } from "./camera";

export interface Sky {
  readonly moon: THREE.Vector3;
  resize(camera: THREE.PerspectiveCamera, sea: Sea): void;
  update(time: number): void;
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

varying vec2 vScreen;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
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

  // Night gradient: top to horizon (bottom).
  vec3 col = mix(vec3(0.15, 0.21, 0.30), vec3(0.05, 0.08, 0.14), uv.y);

  float d = distance(uv, uMoon);

  // Halo round the moon.
  col += vec3(0.45, 0.36, 0.22) * exp(-d / 0.09);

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

  // Clouds: layered noise, 3x as wide as high, torn, drifting left.
  vec2 cp = uv;
  cp.x += uTime * 0.006;
  vec2 cloudUv = vec2(cp.x / 3.0, cp.y);

  // Bend by a second noise.
  float warp = noise(cloudUv * 1.8 + vec2(0.0, uTime * 0.003));
  float warp2 = noise(cloudUv * 2.6 - vec2(uTime * 0.002, 1.3));
  vec2 bent = cloudUv + (vec2(warp, warp2) - 0.5) * 0.55;

  float n = fbm(bent * 2.4);
  float detail = fbm(bent * 5.2 + vec2(3.1, 0.7));
  float cloudShape = n * 0.72 + detail * 0.28;

  // Cover a bit more than half of the sky.
  float density = smoothstep(0.38, 0.62, cloudShape);
  // Make them torn / patchy.
  float tear = smoothstep(0.30, 0.55, noise(bent * 4.0 + 5.0));
  density *= mix(0.55, 1.0, tear);

  // Thin rags pass over the moon, but at least two thirds stays free.
  float moonClear = smoothstep(0.0, 0.05, d);
  density *= mix(0.18, 1.0, moonClear);

  // Fade clouds a bit near horizon and top edges for a natural look.
  density *= smoothstep(0.0, 0.08, uv.y);
  density *= 1.0 - smoothstep(0.88, 1.0, uv.y);

  if (density > 0.001) {
    vec3 cloudDark = vec3(0.05, 0.07, 0.11);
    vec3 cloudThin = vec3(0.19, 0.24, 0.32);
    // Thin parts where noise is lower within the cloud.
    float thin = 1.0 - smoothstep(0.45, 0.72, cloudShape);
    vec3 cloudCol = mix(cloudDark, cloudThin, thin * 0.85);

    // Edges near the moon catch its light.
    float moonLight = exp(-d / 0.12);
    vec3 lit = vec3(0.75, 0.62, 0.42);
    // Stronger on thinner / edge bits.
    float edgeGlow = thin * 0.7 + (1.0 - abs(density - 0.5) * 2.0) * 0.3;
    cloudCol = mix(cloudCol, lit, clamp(moonLight * edgeGlow, 0.0, 1.0));

    col = mix(col, cloudCol, clamp(density, 0.0, 1.0));
  }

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

  function dispose(): void {
    stopMotionListen();
    scene.remove(mesh);
    geometry.dispose();
    material.dispose();
  }

  return { moon, resize, update, dispose };
}
