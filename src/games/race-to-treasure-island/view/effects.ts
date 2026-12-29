import * as THREE from "three";
import { bend } from "../core/course";
import type { RaceState } from "../core/race";

export interface Effects {
  readonly shake: THREE.Vector3;
  update(state: RaceState, rivalX: number, dt: number): void;
  reset(): void;
  dispose(): void;
}

const MAX_DROPS = 160;
const DROPS_PER_BURST = 40;
const LIFE = 1.1;
const GRAVITY = 16;
const SHAKE_TIME = 0.25;
const SHAKE_AMOUNT = 0.25;

const SPRAY_R = 0.92;
const SPRAY_G = 0.95;
const SPRAY_B = 0.96;
const WOOD_R = 0.55;
const WOOD_G = 0.36;
const WOOD_B = 0.18;

type Drop = {
  active: boolean;
  order: number;
  age: number;
  life: number;
  s: number;
  x: number;
  y: number;
  vx: number;
  vs: number;
  vy: number;
  r: number;
  g: number;
  b: number;
};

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

function makeDropTexture(): THREE.DataTexture {
  const size = 32;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = ((x + 0.5) / size) * 2 - 1;
      const dy = ((y + 0.5) / size) * 2 - 1;
      const dist = Math.hypot(dx, dy);
      const alpha = Math.max(0, Math.min(1, (1 - dist) / 0.55));
      const soft = alpha * alpha * (3 - 2 * alpha);
      const i = (y * size + x) * 4;
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = Math.round(soft * 255);
    }
  }
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function makeDrop(): Drop {
  return {
    active: false,
    order: 0,
    age: 0,
    life: LIFE,
    s: 0,
    x: 0,
    y: 0,
    vx: 0,
    vs: 0,
    vy: 0,
    r: SPRAY_R,
    g: SPRAY_G,
    b: SPRAY_B,
  };
}

export function createEffects(scene: THREE.Scene): Effects {
  const drops: Drop[] = [];
  for (let i = 0; i < MAX_DROPS; i += 1) {
    drops.push(makeDrop());
  }

  const positions = new Float32Array(MAX_DROPS * 3);
  const colors = new Float32Array(MAX_DROPS * 3);
  for (let i = 0; i < MAX_DROPS; i += 1) {
    positions[i * 3 + 1] = -1000;
  }

  const geometry = new THREE.BufferGeometry();
  const positionAttribute = new THREE.BufferAttribute(positions, 3);
  const colorAttribute = new THREE.BufferAttribute(colors, 3);
  positionAttribute.setUsage(THREE.DynamicDrawUsage);
  colorAttribute.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("position", positionAttribute);
  geometry.setAttribute("color", colorAttribute);

  const texture = makeDropTexture();
  const material = new THREE.PointsMaterial({
    size: 0.9,
    map: texture,
    transparent: true,
    depthWrite: false,
    vertexColors: true,
    alphaTest: 0.01,
    toneMapped: false,
    fog: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.visible = false;
  scene.add(points);

  let reducedMotion =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false;
  const stopMotionListen = listenReducedMotion((value) => {
    reducedMotion = value;
  });

  const shake = new THREE.Vector3();
  let shakeLeft = 0;
  let disposed = false;
  let orderCounter = 0;
  let seed = 0x9e3779b9;
  let prevRams = 0;
  let prevRammed = 0;
  let prevHits = 0;
  let prevBarrelHits = 0;

  function rnd(): number {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function alloc(): Drop {
    for (let i = 0; i < drops.length; i += 1) {
      if (!drops[i].active) {
        return drops[i];
      }
    }
    let oldest = drops[0];
    for (let i = 1; i < drops.length; i += 1) {
      if (drops[i].order < oldest.order) {
        oldest = drops[i];
      }
    }
    return oldest;
  }

  function burst(s: number, channelX: number, sprayShare: number): void {
    const sprayCount = Math.round(DROPS_PER_BURST * sprayShare);
    for (let i = 0; i < DROPS_PER_BURST; i += 1) {
      const drop = alloc();
      drop.active = true;
      drop.order = orderCounter;
      orderCounter += 1;
      drop.age = 0;
      drop.life = LIFE;
      drop.s = s;
      drop.x = channelX;
      drop.y = 2;
      const angle = (i / DROPS_PER_BURST) * Math.PI * 2 + rnd() * 0.4;
      const speed = 2 + rnd() * 6;
      drop.vx = Math.cos(angle) * speed;
      drop.vs = Math.sin(angle) * speed;
      drop.vy = 5 + rnd() * 9;
      if (i < sprayCount) {
        drop.r = SPRAY_R;
        drop.g = SPRAY_G;
        drop.b = SPRAY_B;
      } else {
        drop.r = WOOD_R;
        drop.g = WOOD_G;
        drop.b = WOOD_B;
      }
    }
    shakeLeft = SHAKE_TIME;
  }

  function writeDrop(
    index: number,
    drop: Drop,
    off: (s: number) => number,
    meS: number,
  ): void {
    const p = index * 3;
    if (!drop.active) {
      positions[p] = 0;
      positions[p + 1] = -1000;
      positions[p + 2] = 0;
      colors[p] = 0;
      colors[p + 1] = 0;
      colors[p + 2] = 0;
      return;
    }
    const sceneX = drop.x + off(drop.s);
    positions[p] = sceneX;
    positions[p + 1] = drop.y;
    positions[p + 2] = -(drop.s - meS);
    const fade = Math.max(0, 1 - drop.age / drop.life);
    colors[p] = drop.r * fade;
    colors[p + 1] = drop.g * fade;
    colors[p + 2] = drop.b * fade;
  }

  function update(state: RaceState, rivalX: number, dt: number): void {
    if (disposed) {
      return;
    }
    const step = Number.isFinite(dt) ? Math.max(0, Math.min(0.1, dt)) : 0;
    const me = state.me;
    const rival = state.rival;

    const slope = (bend(me.s + 1) - bend(me.s - 1)) / 2;
    const off = (s: number): number =>
      bend(s) - bend(me.s) - slope * (s - me.s);

    const ramsRose = state.rams > prevRams;
    const rammedRose = state.rammed > prevRammed;
    if (ramsRose || rammedRose) {
      const midS = (me.s + rival.s) / 2;
      const midSceneX = (me.x + rivalX) / 2;
      burst(midS, midSceneX - off(midS), 0.65);
    }
    if (state.me.hits > prevHits) {
      const s = me.s + 3;
      burst(s, me.x, 0.4);
    }
    if (state.barrelHits > prevBarrelHits) {
      const s = me.s + 2;
      burst(s, me.x, 0.4);
    }
    prevRams = state.rams;
    prevRammed = state.rammed;
    prevHits = state.me.hits;
    prevBarrelHits = state.barrelHits;

    let anyActive = false;
    for (let i = 0; i < drops.length; i += 1) {
      const drop = drops[i];
      if (drop.active) {
        drop.age += step;
        if (drop.age >= drop.life) {
          drop.active = false;
        } else {
          drop.vy -= GRAVITY * step;
          drop.x += drop.vx * step;
          drop.s += drop.vs * step;
          drop.y += drop.vy * step;
          anyActive = true;
        }
      }
      writeDrop(i, drop, off, me.s);
    }
    positionAttribute.needsUpdate = true;
    colorAttribute.needsUpdate = true;
    points.visible = anyActive;

    if (step > 0 && shakeLeft > 0 && !reducedMotion) {
      const amp = SHAKE_AMOUNT * (shakeLeft / SHAKE_TIME);
      const angle = rnd() * Math.PI * 2;
      const radius = amp * (0.65 + 0.35 * rnd());
      let x = Math.cos(angle) * radius;
      let y = (rnd() * 2 - 1) * amp * 0.35;
      let z = Math.sin(angle) * radius;
      const length = Math.hypot(x, y, z);
      if (length > SHAKE_AMOUNT) {
        const k = SHAKE_AMOUNT / length;
        x *= k;
        y *= k;
        z *= k;
      }
      shake.set(x, y, z);
    } else if (step > 0) {
      shake.set(0, 0, 0);
    }
    if (step > 0 && shakeLeft > 0) {
      shakeLeft = Math.max(0, shakeLeft - step);
    }
  }

  function reset(): void {
    if (disposed) {
      return;
    }
    for (let i = 0; i < drops.length; i += 1) {
      drops[i].active = false;
      const p = i * 3;
      positions[p] = 0;
      positions[p + 1] = -1000;
      positions[p + 2] = 0;
      colors[p] = 0;
      colors[p + 1] = 0;
      colors[p + 2] = 0;
    }
    positionAttribute.needsUpdate = true;
    colorAttribute.needsUpdate = true;
    points.visible = false;
    prevRams = 0;
    prevRammed = 0;
    prevHits = 0;
    prevBarrelHits = 0;
    shakeLeft = 0;
    shake.set(0, 0, 0);
  }

  function dispose(): void {
    if (disposed) {
      return;
    }
    disposed = true;
    stopMotionListen();
    scene.remove(points);
    geometry.dispose();
    material.dispose();
    texture.dispose();
  }

  return { shake, update, reset, dispose };
}
