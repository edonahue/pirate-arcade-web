import * as THREE from "three";
import type { Sea as GameSea } from "../core/constants";
import { WAVES_GLSL } from "./waves";

export interface ShipWake {
  x: number;
  z: number;
  dirX: number;
  dirZ: number;
  speed: number;
}

export interface KrakenWake {
  x: number;
  z: number;
}

export interface Sea {
  resize(sea: GameSea, moon: THREE.Vector3): void;
  update(time: number, ship: ShipWake | null, kraken: KrakenWake | null): void;
  setFlash(value: number): void;
  dispose(): void;
}

const COLS = 130;
const ROWS = 190;

const VERTEX_SHADER = /* glsl */ `
uniform float uTime;

varying vec3 vWorld;
varying float vH;

${WAVES_GLSL}

void main() {
  vec3 world = (modelMatrix * vec4(position, 1.0)).xyz;
  float h = waveAt(world.xz, uTime);
  float dist = distance(world.xz, cameraPosition.xz);
  float fade = 1.0 - smoothstep(30.0, 80.0, dist);
  world.y += h * fade;
  vWorld = world;
  vH = h * fade;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
`;

const FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform float uTime;
uniform vec3 uMoonWorld;
uniform vec2 uShipPos;
uniform vec2 uShipDir;
uniform float uShipSpeed;
uniform float uShipOn;
uniform vec2 uKrakenPos;
uniform float uKrakenOn;
uniform float uFlash;

varying vec3 vWorld;
varying float vH;

${WAVES_GLSL}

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
  vec2 p = vWorld.xz;
  float h = vH;
  float d = distance(vWorld, cameraPosition);
  float nearFactor = 1.0 - smoothstep(12.0, 60.0, d);

  // Slope normal from waveAt +/- .06 in both directions, plus small ripples.
  float e = 0.06;
  vec2 drift = vec2(uTime * 0.18, -uTime * 0.12);
  float ripC = fbm(p * 1.7 + drift) * 0.7;
  float ripX1 = fbm((p + vec2(e, 0.0)) * 1.7 + drift) * 0.7;
  float ripX2 = fbm((p - vec2(e, 0.0)) * 1.7 + drift) * 0.7;
  float ripZ1 = fbm((p + vec2(0.0, e)) * 1.7 + drift) * 0.7;
  float ripZ2 = fbm((p - vec2(0.0, e)) * 1.7 + drift) * 0.7;
  float hx1 = waveAt(p + vec2(e, 0.0), uTime) + ripX1;
  float hx2 = waveAt(p - vec2(e, 0.0), uTime) + ripX2;
  float hz1 = waveAt(p + vec2(0.0, e), uTime) + ripZ1;
  float hz2 = waveAt(p - vec2(0.0, e), uTime) + ripZ2;
  float sx = (hx1 - hx2) / (2.0 * e);
  float sz = (hz1 - hz2) / (2.0 * e);
  vec3 n = normalize(vec3(-sx, 1.0, -sz));

  // Water colour: troughs to crests.
  float crest = smoothstep(-0.32, 0.42, h);
  vec3 water = mix(vec3(0.03, 0.08, 0.16), vec3(0.10, 0.24, 0.39), crest);

  // Slopes that lean toward the sky's light part get more light.
  vec3 moonDir = normalize(uMoonWorld - vWorld);
  float lightLean = max(dot(n, moonDir), 0.0);
  water += vec3(0.04, 0.07, 0.10) * lightLean;

  // Moon road: band between player and point below the moon.
  vec2 camXZ = cameraPosition.xz;
  vec2 moonXZ = uMoonWorld.xz;
  vec2 toMoon = moonXZ - camXZ;
  float toMoonLen = length(toMoon);
  vec2 moonDir2 = toMoonLen > 0.001 ? toMoon / toMoonLen : vec2(0.0, -1.0);
  vec2 perp = vec2(-moonDir2.y, moonDir2.x);
  vec2 rel = p - camXZ;
  float along = dot(rel, moonDir2);
  float across = abs(dot(rel, perp));
  float roadWidth = 1.1 + 0.085 * d;
  float inRoad = (1.0 - smoothstep(roadWidth * 0.35, roadWidth, across)) * step(0.0, along);

  float bars = noise(vec2(p.x * 0.9, p.y * 3.2 + uTime * 0.55));
  float barMask = smoothstep(0.50, 0.62, bars);
  float glit = 0.7 * noise(vec2(p.x * 2.6, p.y * 11.0 + uTime * 0.55)) + 0.3 * noise(vec2(p.x * 6.0, p.y * 23.0 - uTime * 0.4));
  barMask = mix(smoothstep(0.62, 0.72, glit), barMask, smoothstep(10.0, 30.0, d));
  float roadStrength = mix(0.45, 0.85, smoothstep(12.0, 80.0, d));
  float upperGate = mix(smoothstep(-0.05, 0.25, h), 1.0, smoothstep(12.0, 60.0, d));
  float roadAmount = inRoad * barMask * roadStrength * upperGate;
  vec3 roadColor = vec3(1.0, 0.92, 0.74);

  // Foam caps.
  float capNoise = noise(p * 3.5 + vec2(uTime * 0.2, -uTime * 0.1));
  float cap = smoothstep(0.27, 0.46, h + (capNoise - 0.5) * 0.28);

  // Lace near the player: bend the place with a second noise, then layer three octaves.
  vec2 warp = vec2(
    noise(p * 1.7 + vec2(uTime * 0.10, -uTime * 0.06)),
    noise(p * 1.7 + vec2(-uTime * 0.08, uTime * 0.11) + 4.2)
  );
  vec2 lp = p + (warp - 0.5) * 0.65;
  float laceN = 0.50 * noise(lp * 2.3 + vec2(-uTime * 0.24, uTime * 0.12));
  laceN += 0.30 * noise(lp * 5.5 + vec2(uTime * 0.16, -uTime * 0.20));
  laceN += 0.20 * noise(lp * 11.0 + vec2(-uTime * 0.12, uTime * 0.26));

  // Thin out toward the lee side of a crest so it ends in fine threads.
  float lee = smoothstep(-0.18, 0.18, sx * 0.25 + sz * 0.55);
  float laceWide = smoothstep(0.30, 0.62, laceN);
  float laceFine = smoothstep(0.48, 0.72, laceN);
  float laceNear = mix(laceFine, laceWide, lee);

  float laceFar = smoothstep(0.25, 0.55, noise(p * 8.0 + vec2(-uTime * 0.3, uTime * 0.15)));
  cap *= mix(laceFar, laceNear, nearFactor);
  cap = min(cap, 0.75);

  // Long thin streaks blown by the wind.
  float streakN = noise(vec2(p.x * 0.7 + uTime * 0.8, p.y * 5.5));
  float streakFar = smoothstep(0.72, 0.82, streakN) * 0.2;
  float streakNNear = noise(vec2(p.x * 0.7 + uTime * 0.8, p.y * 16.0));
  float streakNear = smoothstep(0.76, 0.82, streakNNear) * 0.07;
  float streak = mix(streakFar, streakNear, nearFactor);
  float streakBreak = noise(vec2(p.x * 2.5 - uTime * 0.2, p.y * 0.8));
  streak *= smoothstep(0.3, 0.6, streakBreak);

  float foamAmount = (cap + streak) * step(0.001, nearFactor);
  foamAmount = clamp(foamAmount, 0.0, 0.95);
  vec3 foamColor = vec3(0.62, 0.70, 0.77);
  // Foam in the moon's road is a little warmer.
  foamColor = mix(foamColor, vec3(0.84, 0.78, 0.64), clamp(inRoad * 0.6, 0.0, 1.0));

  // Wake behind the ship.
  float wakeFoam = 0.0;
  float wakeWash = 0.0;
  if (uShipOn > 0.5) {
    vec2 toP = p - uShipPos;
    float behind = -dot(toP, uShipDir);
    float side = dot(toP, vec2(-uShipDir.y, uShipDir.x));
    float speedFactor = clamp(uShipSpeed / 1.4, 0.0, 1.0);
    if (behind > 0.0 && behind < 3.6) {
      float fadeBack = 1.0 - behind / 3.6;
      float halfWidth = 0.16 + behind * 0.24;
      float lineDist = abs(abs(side) - halfWidth);
      float line = 1.0 - smoothstep(0.0, 0.12, lineDist);
      wakeFoam = line * fadeBack * speedFactor;
      float inside = 1.0 - smoothstep(halfWidth - 0.1, halfWidth, abs(side));
      wakeWash = inside * fadeBack * 0.35 * speedFactor;
    }
  }

  // Kraken churn.
  float krakenDark = 0.0;
  float krakenFoam = 0.0;
  if (uKrakenOn > 0.5) {
    vec2 dk = p - uKrakenPos;
    float krakenDist = length(dk);
    if (krakenDist < 3.2) {
      float k = 1.0 - krakenDist / 3.2;
      k = k * k;
      krakenDark = k * 0.55;
      float band = smoothstep(1.0, 1.4, krakenDist) * (1.0 - smoothstep(2.4, 3.1, krakenDist));
      float ang = atan(dk.y, dk.x);
      float swirl = noise(vec2(ang * 2.5 + uTime * 1.8, krakenDist * 3.0 - uTime * 0.6));
      float ring = smoothstep(0.45, 0.75, swirl) * band;
      float churn = noise(vec2(krakenDist * 4.0 - uTime * 1.2, ang * 1.5 + uTime * 0.7));
      ring = max(ring, smoothstep(0.55, 0.78, churn) * band * 0.8);
      float threads = smoothstep(0.34, 0.62, laceN);
      krakenFoam = ring * threads * 0.9;
    }
  }

  // Compose water.
  vec3 col = water;
  col = mix(col, vec3(0.01, 0.03, 0.06), krakenDark);
  col = mix(col, vec3(0.18, 0.30, 0.42), wakeWash);

  float totalFoam = clamp(foamAmount + wakeFoam * 0.85, 0.0, 1.0);
  col = mix(col, foamColor, totalFoam);
  col = mix(col, vec3(0.52, 0.58, 0.62), clamp(krakenFoam, 0.0, 1.0) * (1.0 - totalFoam));

  // Water stays clearly blue: green always at least 6/255 below blue.
  col.g = min(col.g, col.b - 6.0 / 255.0);

  // Haze: from 16 to 90 away to sky's lowest band, at most 92%.
  float haze = smoothstep(16.0, 90.0, d) * 0.92;
  vec3 hazeColor = vec3(0.15, 0.21, 0.30);
  col = mix(col, hazeColor, haze);

  // Moon road stays visible in haze.
  col += roadColor * roadAmount * (1.0 - haze * 0.35);

  // Lightning on water: everywhere, crests and foam most.
  col += vec3(0.12, 0.14, 0.18) * uFlash * max(0.45 + crest * 0.55, totalFoam);

  // Final blue guard outside strong road highlights.
  float roadDom = clamp(roadAmount * 1.5, 0.0, 1.0);
  float safeG = col.b - 6.0 / 255.0;
  col.g = mix(min(col.g, safeG), col.g, roadDom);

  col = clamp(col, 0.0, 1.0);
  gl_FragColor = vec4(col, 1.0);
}
`;

function buildGeometry(): THREE.BufferGeometry {
  const positions = new Float32Array(COLS * ROWS * 3);
  for (let row = 0; row < ROWS; row += 1) {
    const v = ROWS <= 1 ? 0 : row / (ROWS - 1);
    const z = 14 - 434 * Math.pow(1 - v, 2.4);
    const half = 14 + (14 - z) * 1.3;
    for (let col = 0; col < COLS; col += 1) {
      const u = COLS <= 1 ? 0 : col / (COLS - 1);
      const x = -half + 2 * half * u;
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
      indices[idx + 1] = c;
      indices[idx + 2] = b;
      indices[idx + 3] = b;
      indices[idx + 4] = c;
      indices[idx + 5] = d;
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
      uMoonWorld: { value: new THREE.Vector3(0, 10, -100) },
      uShipPos: { value: new THREE.Vector2(0, 0) },
      uShipDir: { value: new THREE.Vector2(0, -1) },
      uShipSpeed: { value: 0 },
      uShipOn: { value: 0 },
      uKrakenPos: { value: new THREE.Vector2(0, 0) },
      uKrakenOn: { value: 0 },
      uFlash: { value: 0 },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    toneMapped: false,
    fog: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  scene.add(mesh);

  function resize(_sea: GameSea, moon: THREE.Vector3): void {
    material.uniforms.uMoonWorld.value.copy(moon);
  }

  function update(
    time: number,
    ship: ShipWake | null,
    kraken: KrakenWake | null,
  ): void {
    material.uniforms.uTime.value = time;
    if (ship) {
      material.uniforms.uShipPos.value.set(ship.x, ship.z);
      material.uniforms.uShipDir.value.set(ship.dirX, ship.dirZ);
      material.uniforms.uShipSpeed.value = ship.speed;
      material.uniforms.uShipOn.value = 1;
    } else {
      material.uniforms.uShipOn.value = 0;
      material.uniforms.uShipSpeed.value = 0;
    }
    if (kraken) {
      material.uniforms.uKrakenPos.value.set(kraken.x, kraken.z);
      material.uniforms.uKrakenOn.value = 1;
    } else {
      material.uniforms.uKrakenOn.value = 0;
    }
  }

  function setFlash(value: number): void {
    material.uniforms.uFlash.value = value;
  }

  function dispose(): void {
    scene.remove(mesh);
    geometry.dispose();
    material.dispose();
  }

  return { resize, update, setFlash, dispose };
}
