import * as THREE from "three";
import type { Field } from "./camera";

export interface Sky {
  update(time: number, field: Field, evening?: number): void;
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
varying vec2 vUv;

void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 1.0, 1.0);
}
`;

const FRAGMENT_SHADER = /* glsl */ `
uniform float uHz;
uniform float uK;
uniform float uTime;
uniform float uEvening;

varying vec2 vUv;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float n1(float x) {
  return vnoise(vec2(x, 0.0));
}

void main() {
  float u = vUv.x;
  float v = vUv.y;

  float skyTop = max(1.0 - uHz, 0.0001);
  float y = clamp((v - uHz) / skyTop, 0.0, 1.0);
  float x = (u - 0.5) / max(skyTop * uK, 0.2);

  // Sky gradient from horizon up.
  vec3 col = mix(vec3(1.0, 0.82, 0.52), vec3(0.93, 0.46, 0.27), uEvening);
  col = mix(
    col,
    mix(vec3(0.98, 0.66, 0.42), vec3(0.66, 0.34, 0.36), uEvening),
    smoothstep(0.0, 0.26, y)
  );
  col = mix(
    col,
    mix(vec3(0.78, 0.66, 0.62), vec3(0.33, 0.29, 0.46), uEvening),
    smoothstep(0.2, 0.46, y)
  );
  col = mix(
    col,
    mix(vec3(0.36, 0.47, 0.64), vec3(0.13, 0.18, 0.36), uEvening),
    smoothstep(0.38, 0.72, y)
  );
  col = mix(
    col,
    mix(vec3(0.12, 0.2, 0.38), vec3(0.04, 0.07, 0.17), uEvening),
    smoothstep(0.62, 1.0, y)
  );

  // Long flat clouds.
  float t = uTime;
  float cn = vnoise(vec2(x * 1.6 + t * 0.02, y * 9.0)) * 0.6
    + vnoise(vec2(x * 4.0 + t * 0.03, y * 20.0)) * 0.4;
  float cloudBand = smoothstep(0.56, 0.72, cn);
  float cloudFade = smoothstep(0.1, 0.35, y) * (1.0 - smoothstep(0.55, 0.95, y));
  col = mix(
    col,
    mix(vec3(1.0, 0.76, 0.55), vec3(0.72, 0.36, 0.30), uEvening),
    cloudBand * cloudFade * 0.75
  );

  // Small round stars in the top third.
  if (y > mix(0.55, 0.38, uEvening)) {
    vec2 grid = vec2(26.0, 22.0);
    vec2 gp = vec2(x, y) * grid;
    vec2 cell = floor(gp);
    float rnd = hash(cell);
    if (rnd < 0.05) {
      vec2 starPos = (cell + vec2(0.15 + hash(cell + 1.3) * 0.7, 0.15 + hash(cell + 2.7) * 0.7)) / grid;
      float sd = distance(vec2(x, y), starPos);
      float star = smoothstep(0.012, 0.0, sd);
      float twinkle = 0.7 + 0.3 * sin(t * (1.5 + rnd * 3.0) + rnd * 6.2831);
      col +=
        vec3(1.0, 0.95, 0.85) * star * twinkle * mix(0.8, 1.3, uEvening);
    }
  }

  // Sun disc before the hills, so it sinks behind them.
  float sunY = mix(0.16, -0.2, uEvening);
  float d = distance(vec2(x, y), vec2(0.62, sunY));
  vec3 sunDisc = mix(vec3(1.0, 0.93, 0.74), vec3(1.0, 0.52, 0.26), uEvening);
  col = mix(col, sunDisc, smoothstep(0.215, 0.2, d));

  // Hills on the horizon.
  float farHill = 0.17 * n1(x * 1.7) + 0.1 * n1(x * 6.0) - 0.06;
  if (y < farHill) {
    col = mix(vec3(0.62, 0.56, 0.6), vec3(0.27, 0.25, 0.36), uEvening);
  }

  float headland = 0.42 * smoothstep(1.9, 0.9, abs(x + 2.0)) * (0.55 + 0.45 * n1(x * 5.0));
  if (y < headland) {
    col = mix(vec3(0.33, 0.4, 0.52), vec3(0.12, 0.16, 0.26), uEvening);
  }

  // Sun glow after the hills, as today.
  col += vec3(1.0, 0.55, 0.25) * exp(-d * 2.6) * mix(0.55, 0.75, uEvening);

  gl_FragColor = vec4(col, 1.0);
}
`;

export function createSky(scene: THREE.Scene): Sky {
  const geometry = new THREE.PlaneGeometry(2, 2);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uHz: { value: 0.33 },
      uK: { value: 1 },
      uTime: { value: 0 },
      uEvening: { value: 0 },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = -100;
  mesh.frustumCulled = false;
  scene.add(mesh);

  const proj = new THREE.Vector3();
  let reducedMotion =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false;
  const stopMotionListen = listenReducedMotion((value) => {
    reducedMotion = value;
  });

  let fieldZ = 7.5;

  mesh.onBeforeRender = (_renderer, _scene, camera): void => {
    const cam = camera as THREE.PerspectiveCamera;
    material.uniforms.uK.value = 1 / Math.max(cam.aspect, 0.01);
    proj.set(0, -0.12, -fieldZ - 1.55);
    proj.project(cam);
    const hz = proj.y / 2 + 0.5;
    material.uniforms.uHz.value = Number.isFinite(hz) ? hz : 0.33;
  };

  function update(time: number, field: Field, evening = 0): void {
    fieldZ = field.height / 200;
    material.uniforms.uTime.value = reducedMotion ? 0 : time;
    material.uniforms.uEvening.value = evening;
  }

  function dispose(): void {
    stopMotionListen();
    mesh.onBeforeRender = (): void => {};
    scene.remove(mesh);
    geometry.dispose();
    material.dispose();
  }

  return { update, dispose };
}
