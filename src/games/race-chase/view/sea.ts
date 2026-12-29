import * as THREE from "three";
import type { RaceState } from "../core/race";
import { NOISE_GLSL } from "./noise";
import { WAVES_GLSL } from "./waves";

export interface Sea {
  update(state: RaceState, time: number, storm: number): void;
  dispose(): void;
}

const COLS = 90;
const ROWS = 150;

const VERTEX_SHADER = /* glsl */ `
uniform float uTime;
uniform float uMeS;

out vec3 vWorld;
out float vH;

${WAVES_GLSL}

void main() {
  vec3 world = (modelMatrix * vec4(position, 1.0)).xyz;
  float s = uMeS - world.z;
  float h = waveAt(vec2(world.x, s), uTime);
  float dist = distance(world.xz, cameraPosition.xz);
  float fade = 1.0 - smoothstep(60.0, 260.0, dist);
  world.y += h * fade;
  vWorld = world;
  vH = h * fade;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const FRAGMENT_SHADER = /* glsl */ `
precision highp float;
precision highp int;

uniform float uTime;
uniform float uMeS;
uniform float uStorm;

in vec3 vWorld;
in float vH;
out vec4 outColor;

${NOISE_GLSL}
${WAVES_GLSL}

void main() {
  float s = uMeS - vWorld.z;
  vec2 p = vec2(vWorld.x, s);
  float e = 0.08;
  float dist = distance(vWorld.xz, cameraPosition.xz);

  // Fine ripples fade out between 30 and 170 m.
  float rippleFade = 1.0 - smoothstep(30.0, 170.0, dist);
  vec2 drift = vec2(uTime * 0.22, uTime * 0.55);
  float ripC = fbm(p * 1.6 + drift) * 0.55 * rippleFade;
  float ripXp = fbm((p + vec2(e, 0.0)) * 1.6 + drift) * 0.55 * rippleFade;
  float ripXn = fbm((p - vec2(e, 0.0)) * 1.6 + drift) * 0.55 * rippleFade;
  float ripSp = fbm((p + vec2(0.0, e)) * 1.6 + drift) * 0.55 * rippleFade;
  float ripSn = fbm((p - vec2(0.0, e)) * 1.6 + drift) * 0.55 * rippleFade;

  float hx1 = waveAt(p + vec2(e, 0.0), uTime) + ripXp;
  float hx2 = waveAt(p - vec2(e, 0.0), uTime) + ripXn;
  float hs1 = waveAt(p + vec2(0.0, e), uTime) + ripSp;
  float hs2 = waveAt(p - vec2(0.0, e), uTime) + ripSn;
  float dhdx = (hx1 - hx2) / (2.0 * e);
  float dhds = (hs1 - hs2) / (2.0 * e);
  // dh/dz = -dh/ds, so normal = normalize(-dh/dx, 1, dh/ds)
  vec3 n = normalize(vec3(-dhdx, 1.0, dhds));

  float storm = clamp(uStorm, 0.0, 1.0);

  float surface = fbm(p * 0.35 + vec2(uTime * 0.04, uTime * 0.08));
  float crestMix = 0.7 * smoothstep(-0.5, 0.7, vH) + 0.3 * surface;
  vec3 troughColor = mix(vec3(0.115, 0.185, 0.235), vec3(0.07, 0.115, 0.155), storm);
  vec3 crestColor = mix(vec3(0.33, 0.44, 0.50), vec3(0.22, 0.31, 0.37), storm);
  vec3 water = mix(troughColor, crestColor, crestMix);

  // Slopes that lean toward the light over the horizon.
  vec3 lightDir = normalize(vec3(0.25, 0.42, -1.0));
  float lightLean = max(dot(n, lightDir), 0.0);
  float lightAmount = pow(lightLean, 6.0);
  vec3 dawnGlow = vec3(0.30, 0.21, 0.11);
  vec3 squallGlow = vec3(0.10, 0.10, 0.10);
  water += mix(dawnGlow, squallGlow, storm) * lightAmount;

  // Foam like lace on the crests, more in the squall.
  float laceNoise = fbm(p * 2.4 + vec2(-uTime * 0.35, uTime * 0.18));
  float lace = smoothstep(0.50, 0.70, laceNoise);
  float foamGate = mix(0.42, 0.22, storm);
  float foam = smoothstep(foamGate, foamGate + 0.12, vH) * lace;
  float foamAmount = clamp(foam * mix(0.55, 0.9, storm), 0.0, 1.0);
  water = mix(water, vec3(0.86, 0.89, 0.89), foamAmount);

  // Haze distance blend.
  float haze = smoothstep(120.0, 720.0, dist) * 0.96;
  vec3 hazeColor = mix(vec3(0.70, 0.69, 0.66), vec3(0.36, 0.40, 0.43), storm);
  water = mix(water, hazeColor, haze);

  outColor = vec4(clamp(water, 0.0, 1.0), 1.0);
}
`;

function buildGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array(COLS * ROWS * 3);
  for (let row = 0; row < ROWS; row += 1) {
    const t = ROWS <= 1 ? 0 : row / (ROWS - 1);
    const dist = 860 * Math.pow(t, 2.6);
    const z = 24 - dist;
    const halfWidth = 40 + 0.9 * dist;
    for (let col = 0; col < COLS; col += 1) {
      const u = COLS <= 1 ? 0 : col / (COLS - 1);
      const x = -halfWidth + 2 * halfWidth * u;
      const i = (row * COLS + col) * 3;
      positions[i] = x;
      positions[i + 1] = 0;
      positions[i + 2] = z;
    }
  }

  const indexCount = (COLS - 1) * (ROWS - 1) * 6;
  const indices =
    COLS * ROWS > 65535
      ? new Uint32Array(indexCount)
      : new Uint16Array(indexCount);
  let idx = 0;
  for (let row = 0; row < ROWS - 1; row += 1) {
    for (let col = 0; col < COLS - 1; col += 1) {
      const a = row * COLS + col;
      const b = a + 1;
      const c = a + COLS;
      const d = c + 1;
      indices[idx] = a;
      indices[idx + 1] = b;
      indices[idx + 2] = c;
      indices[idx + 3] = b;
      indices[idx + 4] = d;
      indices[idx + 5] = c;
      idx += 6;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  return geometry;
}

export function createSea(scene: THREE.Scene): Sea {
  const geometry = buildGeometry();
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uMeS: { value: 0 },
      uStorm: { value: 0 },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    toneMapped: false,
    fog: false,
    glslVersion: THREE.GLSL3,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  scene.add(mesh);

  function update(state: RaceState, time: number, storm: number): void {
    material.uniforms.uTime.value = time;
    material.uniforms.uMeS.value = state.me.s;
    material.uniforms.uStorm.value = storm;
    mesh.position.x = state.me.x;
  }

  function dispose(): void {
    scene.remove(mesh);
    geometry.dispose();
    material.dispose();
  }

  return { update, dispose };
}
