import * as THREE from "three";
import { WAVES_GLSL } from "./waves";

const VERTEX_SHADER = /* glsl */ `
uniform float uTime;

attribute float ring;

varying vec2 vXZ;
varying float vRing;

${WAVES_GLSL}

void main() {
  vec4 local = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    local = instanceMatrix * local;
  #endif
  vec3 world = (modelMatrix * local).xyz;
  world.y = waveAt(world.xz, uTime) + 0.03;
  vXZ = world.xz;
  vRing = ring;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform float uTime;

varying vec2 vXZ;
varying float vRing;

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

void main() {
  vec2 p = vXZ;

  // The lace of view/sea.ts: bend the place with a second noise, then layer three octaves.
  vec2 warp = vec2(
    noise(p * 1.7 + vec2(uTime * 0.10, -uTime * 0.06)),
    noise(p * 1.7 + vec2(-uTime * 0.08, uTime * 0.11) + 4.2)
  );
  vec2 lp = p + (warp - 0.5) * 0.65;
  float laceN = 0.50 * noise(lp * 2.3 + vec2(-uTime * 0.24, uTime * 0.12));
  laceN += 0.30 * noise(lp * 5.5 + vec2(uTime * 0.16, -uTime * 0.20));
  laceN += 0.20 * noise(lp * 11.0 + vec2(-uTime * 0.12, uTime * 0.26));

  // Threshold rises outward so the ring ends in thin threads.
  float threshold = mix(0.28, 0.68, vRing);
  float lace = smoothstep(threshold, threshold + 0.18, laceN);
  float edge = 1.0 - smoothstep(0.15, 1.0, vRing);
  float alpha = min(lace * edge, 0.75);
  gl_FragColor = vec4(0.62, 0.70, 0.77, alpha);
}
`;

export function createFoamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    fog: false,
    toneMapped: false,
  });
}
