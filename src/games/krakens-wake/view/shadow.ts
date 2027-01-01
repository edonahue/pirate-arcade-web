import * as THREE from "three";
import type { Sea } from "../core/constants";
import { WAVES_GLSL } from "./waves";

export interface ShadowView {
  update(
    wave: number,
    bossHere: boolean,
    sea: Sea,
    waveTime: number,
    dt: number,
  ): void;
  dispose(): void;
  readonly mesh: THREE.Mesh;
}

const FIRST_PASS_AT = 5;
const PASS_DURATION = 8;
const PASS_PERIOD = 16;
const FADE_PORTION = 0.15;

const PLANE_WIDTH = 11;
const PLANE_HEIGHT = 8;

const VERTEX_SHADER = /* glsl */ `
uniform float uTime;

varying vec2 vUv;

${WAVES_GLSL}

void main() {
  vec4 local = vec4(position, 1.0);
  vec3 world = (modelMatrix * local).xyz;
  world.y = waveAt(world.xz, uTime) + 0.05;
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const FRAGMENT_SHADER = /* glsl */ `
precision highp float;

const float PLANE_W = ${PLANE_WIDTH}.0;
const float PLANE_D = ${PLANE_HEIGHT}.0;

uniform float uTime;
uniform float uFade;
uniform float uFacing;

varying vec2 vUv;

float smoothStep(float edge0, float edge1, float x) {
  float t = clamp((x - edge0) / (edge1 - edge0), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

void main() {
  vec2 q = vec2((vUv.x - 0.5) * PLANE_W, (vUv.y - 0.5) * PLANE_D);
  q.x *= uFacing;

  vec3 dark = vec3(0.008, 0.016, 0.035);
  vec3 amber = vec3(0.95, 0.5, 0.08);

  // Body: soft ellipse, head at the front (+x), centre 72% of the length.
  vec2 bodyCenter = vec2(-PLANE_W * 0.5 + 0.72 * PLANE_W, 0.0);
  vec2 dBody = q - bodyCenter;
  float back = smoothStep(0.0, -1.65, dBody.x);
  float bodyWidth = 1.45 * mix(1.0, 0.8, back);
  float bodyDist = length(vec2(dBody.x / 1.65, dBody.y / bodyWidth));
  float bodyAlpha = (1.0 - smoothStep(0.72, 1.0, bodyDist)) * 0.8;

  // Six arms trail behind the body and fan out to both sides.
  float bodyBack = bodyCenter.x - 1.65;
  float along = bodyBack - q.x;
  float armEnd = bodyBack + PLANE_W * 0.5 - 0.5;
  float t = clamp(along / armEnd, 0.0, 1.0);
  float armMask = 0.0;

  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float side = i < 3 ? -1.0 : 1.0;
    float rank = mod(fi, 3.0);
    float root = side * (0.4 + rank * 0.35);
    float fan = side * (1.2 + rank * 1.0);
    float phase = fi * 1.7;
    float spread = mix(root, fan, t);
    float wind = sin(along * 2.8 - uTime * 2.2 + phase) * 0.32;
    float lateral = abs(q.y - (spread + wind));
    float coreWidth = mix(0.38, 0.08, t);
    float band = 1.0 - smoothStep(coreWidth, coreWidth + 0.2, lateral);
    band *= smoothStep(0.0, 0.25, along);
    band *= 1.0 - smoothStep(armEnd - 0.3, armEnd, along);
    armMask = max(armMask, band);
  }
  float armAlpha = armMask * 0.68;

  // Two glowing amber eyes near the front.
  vec2 eyeOffset = q - (bodyCenter + vec2(0.75, 0.0));
  float eyeDist = min(
    length(eyeOffset - vec2(0.0, 0.55)),
    length(eyeOffset - vec2(0.0, -0.55))
  );
  float eyeCore = (1.0 - smoothStep(0.015, 0.17, eyeDist)) * 0.85;
  float eyeGlow = (1.0 - smoothStep(0.17, 0.42, eyeDist)) * 0.3;
  float eyeAlpha = max(eyeCore, eyeGlow);

  float darkAlpha = max(bodyAlpha, armAlpha);
  float alpha = max(darkAlpha, eyeAlpha);
  vec3 color = mix(dark, amber, clamp(eyeAlpha / max(alpha, 0.0001), 0.0, 1.0));

  // Clear of the plane's borders, with a soft edge.
  float edgeDist = min(
    min(q.x + PLANE_W * 0.5, PLANE_W * 0.5 - q.x),
    min(q.y + PLANE_D * 0.5, PLANE_D * 0.5 - q.y)
  );
  float border = smoothStep(0.0, 0.4, edgeDist);

  gl_FragColor = vec4(color, alpha * border * uFade);
}
`;

function prefersReducedMotion(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

export function createShadow(scene: THREE.Scene): ShadowView {
  const geometry = new THREE.PlaneGeometry(6.4, 3.4, 32, 18);
  geometry.rotateX(-Math.PI / 2);

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uFade: { value: 0 },
      uFacing: { value: 1 },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  mesh.visible = false;
  scene.add(mesh);

  let clock = 0;

  function update(
    wave: number,
    bossHere: boolean,
    sea: Sea,
    waveTime: number,
    dt: number,
  ): void {
    const step = Number.isFinite(dt) ? Math.max(0, Math.min(0.1, dt)) : 0;

    if (prefersReducedMotion() || wave !== 0 || bossHere) {
      clock = 0;
      material.uniforms.uTime.value = Number.isFinite(waveTime) ? waveTime : 0;
      material.uniforms.uFade.value = 0;
      mesh.visible = false;
      return;
    }

    clock += step;
    material.uniforms.uTime.value = Number.isFinite(waveTime) ? waveTime : 0;

    const since = clock - FIRST_PASS_AT;
    if (since < 0) {
      material.uniforms.uFade.value = 0;
      mesh.visible = false;
      return;
    }

    const pass = Math.floor(since / PASS_PERIOD);
    const inPass = since - pass * PASS_PERIOD;
    if (inPass >= PASS_DURATION) {
      material.uniforms.uFade.value = 0;
      mesh.visible = false;
      return;
    }

    const p = clamp01(inPass / PASS_DURATION);
    const half = sea.width / 200;
    const span = half + 3;
    const facing = pass % 2 === 0 ? 1 : -1;
    const x = facing > 0 ? -span + 2 * span * p : span - 2 * span * p;
    const z = -1.5 + 1.2 * Math.sin(p * Math.PI * 2);
    const fade =
      smoothstep(0, FADE_PORTION, p) * (1 - smoothstep(1 - FADE_PORTION, 1, p));

    mesh.position.set(x, 0, z);
    material.uniforms.uFacing.value = facing;
    material.uniforms.uFade.value = fade;
    mesh.visible = true;
  }

  function dispose(): void {
    scene.remove(mesh);
    geometry.dispose();
    material.dispose();
  }

  return { update, dispose, mesh };
}
