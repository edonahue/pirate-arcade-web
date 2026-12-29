import * as THREE from "three";
import { bend, type Course } from "../core/course";
import type { RaceState } from "../core/race";
import { TUNING } from "../core/tuning";
import { NOISE_GLSL } from "./noise";
import { WAVES_GLSL } from "./waves";

export interface Sea {
  setCourse(course: Course): void;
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
uniform vec4 uGusts[2];
uniform float uRivalX;
uniform float uRivalStern;
uniform float uDrafting;
uniform float uMeX;
uniform float uMeStern;
uniform float uBoosting;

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

  // Gusts: pale ragged lanes with fast ruffle and forward white streaks.
  vec3 gustPale = vec3(0.62, 0.74, 0.80) * mix(1.0, 0.8, storm);
  for (int i = 0; i < 2; i++) {
    vec4 gust = uGusts[i];
    if (gust.w > 0.0) {
      float halfW = gust.w * 0.5;
      float edgeNoise =
        (noise(vec2(s * 0.18 + uTime * 0.8, (p.x - gust.x) * 0.35)) - 0.5) * 0.18;
      float side = abs(p.x - gust.x) / halfW + edgeNoise;
      float inside = 1.0 - smoothstep(0.80, 1.0, side);
      float along =
        smoothstep(gust.y, gust.y + 8.0, s) *
        (1.0 - smoothstep(gust.z - 8.0, gust.z, s));
      float gustMask = inside * along;
      if (gustMask > 0.0) {
        float rough = fbm(vec2(
          (p.x - gust.x) * 0.55 + uTime * 1.6,
          (s - uTime * 9.0) * 0.40
        ));
        float amount = mix(0.45, 0.60, rough) * gustMask;
        float ruffle = noise(vec2(
          (p.x - gust.x) * 1.9 - uTime * 2.2,
          (s - uTime * 11.0) * 0.85
        ));
        vec3 pale = gustPale * (0.92 + 0.14 * ruffle);
        water = mix(water, pale, amount);

        float streakNoise = noise(vec2(
          (p.x - gust.x) * 1.35,
          (s - uTime * 46.0) * 0.12
        ));
        float streakFine = noise(vec2(
          (p.x - gust.x) * 2.9 + 5.2,
          (s - uTime * 46.0) * 0.20
        ));
        float streak = smoothstep(
          0.62,
          0.80,
          streakNoise * 0.68 + streakFine * 0.32
        );
        water = mix(water, vec3(0.93, 0.96, 0.96), streak * gustMask * 0.85);
      }
    }
  }

  // Long John's wake: two bright foam lines, a smooth lane between them,
  // and forward arrows that brighten gold while drafting.
  float rivalBack = uRivalStern - s;
  if (rivalBack >= 0.0 && rivalBack <= 34.0) {
    float fade = 1.0 - smoothstep(16.0, 34.0, rivalBack);
    float sep = 1.1 + 0.085 * rivalBack;
    float dx = p.x - uRivalX;
    float edge = abs(dx);
    float ragged =
      (noise(vec2(s * 0.65 - uTime * 0.4, dx * 0.8 + 2.3)) - 0.5) * 0.20;
    float lineDist = abs(edge - sep - ragged);
    float line = 1.0 - smoothstep(0.10, 0.34, lineDist);
    line *= 0.72 + 0.28 * noise(vec2(
      s * 1.35 - uTime * 2.1,
      dx * 0.9 + 7.1
    ));
    float lane = (1.0 - smoothstep(sep - 0.12, sep + 0.06, edge)) * fade;
    water = mix(water, vec3(0.50, 0.62, 0.66), lane * 0.55);
    water = mix(water, vec3(0.86, 0.89, 0.89), clamp(line * fade, 0.0, 1.0));

    float ay = mod(s - uTime * 10.0, 5.0) - 2.5;
    float aw = min(0.65, sep * 0.5);
    float nax = abs(dx) / aw;
    float shaft =
      (1.0 - smoothstep(0.18, 0.32, nax)) *
      smoothstep(-1.55, -1.35, ay) *
      (1.0 - smoothstep(0.05, 0.18, ay));
    float headW = clamp(1.0 - (ay + 0.1) / 1.3, 0.0, 1.0);
    float head =
      (1.0 - smoothstep(headW - 0.12, headW + 0.07, nax)) *
      smoothstep(-0.20, -0.05, ay) *
      (1.0 - smoothstep(0.95, 1.15, ay));
    float arrow = max(shaft, head);
    float draft = clamp(uDrafting, 0.0, 1.0);
    float arrowAmount = arrow * lane * mix(0.25, 1.0, draft);
    water = mix(water, vec3(0.90, 0.76, 0.42), clamp(arrowAmount, 0.0, 1.0));
  }

  // Our own wake: two softer foam lines, wider and stronger while boosting.
  float meBack = uMeStern - s;
  if (meBack >= 0.0 && meBack <= 26.0) {
    float boost = clamp(uBoosting, 0.0, 1.0);
    float fade = 1.0 - smoothstep(22.0, 26.0, meBack);
    float sep = (1.0 + 0.10 * meBack) * mix(1.0, 1.6, boost);
    float dx = p.x - uMeX;
    float ragged =
      (noise(vec2(s * 0.55 + uTime * 0.3, dx * 0.75 + 4.7)) - 0.5) * 0.24;
    float lineDist = abs(abs(dx) - sep - ragged);
    float line = 1.0 - smoothstep(0.14, 0.52, lineDist);
    line *= 0.70 + 0.30 * noise(vec2(
      s * 1.1 + uTime * 1.4,
      dx * 0.8 + 1.9
    ));
    float amount = mix(0.55, 1.0, boost) * fade;
    water = mix(water, vec3(0.86, 0.89, 0.89), clamp(line * amount, 0.0, 1.0));
  }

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
  const gusts = [new THREE.Vector4(), new THREE.Vector4()];
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uMeS: { value: 0 },
      uStorm: { value: 0 },
      uGusts: { value: gusts },
      uRivalX: { value: 0 },
      uRivalStern: { value: 0 },
      uDrafting: { value: 0 },
      uMeX: { value: 0 },
      uMeStern: { value: 0 },
      uBoosting: { value: 0 },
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

  let course: Course | null = null;

  function setCourse(nextCourse: Course): void {
    course = nextCourse;
  }

  function update(state: RaceState, time: number, storm: number): void {
    const me = state.me;
    const rival = state.rival;
    const slope = (bend(me.s + 1) - bend(me.s - 1)) / 2;
    const off = (s: number): number =>
      bend(s) - bend(me.s) - slope * (s - me.s);

    material.uniforms.uTime.value = time;
    material.uniforms.uMeS.value = me.s;
    material.uniforms.uStorm.value = storm;
    mesh.position.x = me.x;

    for (let i = 0; i < gusts.length; i += 1) {
      gusts[i].set(0, 0, 0, 0);
    }
    if (course) {
      let slot = 0;
      for (const gust of course.gusts) {
        if (slot >= gusts.length) {
          break;
        }
        if (gust.to >= me.s - 30) {
          gusts[slot].set(
            gust.x + off(gust.from),
            gust.from,
            gust.to,
            gust.width,
          );
          slot += 1;
        }
      }
    }

    material.uniforms.uRivalX.value = rival.x + off(rival.s);
    material.uniforms.uRivalStern.value = rival.s - TUNING.hullLength / 2;
    material.uniforms.uDrafting.value = me.drafting ? 1 : 0;
    material.uniforms.uMeX.value = me.x;
    material.uniforms.uMeStern.value = me.s - TUNING.hullLength / 2;
    material.uniforms.uBoosting.value = me.boosting ? 1 : 0;
  }

  function dispose(): void {
    scene.remove(mesh);
    geometry.dispose();
    material.dispose();
  }

  return { setCourse, update, dispose };
}
