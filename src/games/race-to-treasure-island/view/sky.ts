import * as THREE from "three";
import { NOISE_GLSL } from "./noise";

export interface Sky {
  place(camera: THREE.PerspectiveCamera): void;
  update(time: number, storm: number, turn: number): void;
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
out vec3 vDir;

void main() {
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vDir = worldPos.xyz - cameraPosition;
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const FRAGMENT_SHADER = /* glsl */ `
precision highp float;
precision highp int;

uniform float uTime;
uniform float uStorm;
uniform float uTurn;

in vec3 vDir;
out vec4 outColor;

${NOISE_GLSL}

void main() {
  vec3 d = normalize(vDir);
  float storm = clamp(uStorm, 0.0, 1.0);
  float h = clamp(d.y, 0.0, 1.0);

  vec3 hazeColor = mix(vec3(0.70, 0.69, 0.66), vec3(0.36, 0.40, 0.43), storm);
  vec3 skyColor = mix(vec3(0.42, 0.49, 0.54), vec3(0.14, 0.18, 0.21), storm);
  float skyBlend = smoothstep(0.0, 0.45, h);
  vec3 col = mix(hazeColor, skyColor, skyBlend);

  // Soft clouds that drift slowly and close up in the squall.
  float drift = uTime * 0.012;
  vec2 cp = vec2((d.x + uTurn * 0.35) * 1.5 + drift, d.y * 2.8);
  float n = fbm(cp * 2.0 + vec2(1.3, 0.7));
  float n2 = fbm(cp * 5.2 + vec2(-2.4, 3.1));
  float cloudBase = n * 0.72 + n2 * 0.28;
  float low = mix(0.44, 0.24, storm);
  float high = mix(0.74, 0.58, storm);
  float density = smoothstep(low, high, cloudBase);
  // Keep the low horizon clear so the dawn glow reads.
  density *= smoothstep(0.02, 0.28, d.y);
  density *= smoothstep(0.95, 0.25, h);

  vec3 cloudLight = mix(vec3(0.83, 0.78, 0.70), vec3(0.34, 0.38, 0.41), storm);
  vec3 cloudDark = mix(vec3(0.44, 0.48, 0.51), vec3(0.11, 0.14, 0.17), storm);
  float cloudShade = smoothstep(0.30, 0.78, cloudBase + n2 * 0.12);
  vec3 cloudCol = mix(cloudDark, cloudLight, cloudShade);
  col = mix(col, cloudCol, clamp(density, 0.0, 1.0));

  // Wide amber light low over the horizon, a little right of the middle.
  vec2 glowCenter = vec2(0.18 + uTurn * 0.25, 0.06);
  vec2 glowDelta = vec2(d.x - glowCenter.x, d.y - glowCenter.y);
  float glow = exp(-dot(glowDelta * vec2(2.4, 10.0), glowDelta * vec2(2.4, 10.0)));
  glow *= smoothstep(-0.02, 0.12, d.y);
  float glowStrength = mix(1.0, 0.05, storm);
  col += vec3(0.30, 0.17, 0.02) * glow * glowStrength;

  // Keep below-horizon band as haze (the water fog meets this).
  if (d.y < 0.0) {
    col = hazeColor;
  }

  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

export function createSky(scene: THREE.Scene): Sky {
  const geometry = new THREE.SphereGeometry(800, 32, 16);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uStorm: { value: 0 },
      uTurn: { value: 0 },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    toneMapped: false,
    fog: false,
    glslVersion: THREE.GLSL3,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = -100;
  mesh.frustumCulled = false;
  scene.add(mesh);

  let reducedMotion =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false;
  const stopMotionListen = listenReducedMotion((value) => {
    reducedMotion = value;
  });

  function place(camera: THREE.PerspectiveCamera): void {
    mesh.position.copy(camera.position);
  }

  function update(time: number, storm: number, turn: number): void {
    material.uniforms.uTime.value = reducedMotion ? 0 : time;
    material.uniforms.uStorm.value = storm;
    material.uniforms.uTurn.value = turn;
  }

  function dispose(): void {
    stopMotionListen();
    scene.remove(mesh);
    geometry.dispose();
    material.dispose();
  }

  return { place, update, dispose };
}
