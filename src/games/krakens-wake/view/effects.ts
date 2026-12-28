import * as THREE from "three";
import type { Sea } from "../core/constants";
import type { MatchEvent } from "../core/match";
import { toWorld } from "./camera";
import { waveAt } from "./waves";

export interface Effects {
  show(events: readonly MatchEvent[], sea: Sea, time: number): void;
  update(time: number, dt: number): void;
  dispose(): void;
}

type Mode = "splinter" | "drop" | "puff" | "glint" | "flash" | "ring";

type Particle = {
  active: boolean;
  order: number;
  age: number;
  life: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  sx: number;
  sy: number;
  sz: number;
  gravity: number;
  floor: number;
};

type Pool = {
  mesh: THREE.InstancedMesh;
  parts: Particle[];
  max: number;
  mode: Mode;
};

const SPLINTER_MAX = 160;
const DROP_MAX = 200;
const PUFF_MAX = 40;
const GLINT_MAX = 32;
const FLASH_MAX = 16;
const RING_MAX = 12;

const FLOOR = -0.16;
const WATER_FADE = new THREE.Color(0x17314a);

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

function makeParticle(): Particle {
  return {
    active: false,
    order: 0,
    age: 0,
    life: 1,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    vrx: 0,
    vry: 0,
    vrz: 0,
    sx: 0,
    sy: 0,
    sz: 0,
    gravity: 0,
    floor: FLOOR,
  };
}

function easeOut(t: number): number {
  const u = Math.max(0, Math.min(1, t));
  return 1 - (1 - u) * (1 - u);
}

export function createEffects(scene: THREE.Scene): Effects {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const meshes: THREE.InstancedMesh[] = [];
  const pools: Record<Mode, Pool> = {
    splinter: null as unknown as Pool,
    drop: null as unknown as Pool,
    puff: null as unknown as Pool,
    glint: null as unknown as Pool,
    flash: null as unknown as Pool,
    ring: null as unknown as Pool,
  };

  const colors = {
    woodA: new THREE.Color(0xb87436),
    woodB: new THREE.Color(0x8f5222),
    spray: new THREE.Color(0xcfe0ec),
    darkRed: new THREE.Color(0x701a1a),
    smoke: new THREE.Color(0xb9c0c8),
    gold: new THREE.Color(0xffd24a),
    flashBarrel: new THREE.Color(0xff8c28),
    flashFire: new THREE.Color(0xffb040),
    foam: new THREE.Color(0xa9bccb),
    white: new THREE.Color(0xffffff),
  };

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  let reducedMotion =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false;
  const stopMotionListen = listenReducedMotion((value) => {
    reducedMotion = value;
  });

  let orderCounter = 0;
  let seed = 0x9e3779b9;
  function rnd(): number {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function makePool(
    mode: Mode,
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    max: number,
    initialColor: THREE.Color,
  ): Pool {
    geometries.push(geometry);
    materials.push(material);
    const mesh = new THREE.InstancedMesh(geometry, material, max);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.visible = true;
    mesh.count = max;
    scene.add(mesh);
    meshes.push(mesh);
    const parts: Particle[] = [];
    for (let i = 0; i < max; i += 1) {
      parts.push(makeParticle());
      dummy.position.set(0, -100, 0);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0, 0, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      if (mode === "splinter") {
        tint.copy(i % 2 === 0 ? colors.woodA : colors.woodB);
      } else {
        tint.copy(initialColor);
      }
      mesh.setColorAt(i, tint);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
    return { mesh, parts, max, mode };
  }

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  pools.splinter = makePool(
    "splinter",
    boxGeo,
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
      vertexColors: false,
    }),
    SPLINTER_MAX,
    colors.woodA,
  );

  const dropGeo = new THREE.SphereGeometry(1, 6, 5);
  pools.drop = makePool(
    "drop",
    dropGeo,
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      vertexColors: false,
    }),
    DROP_MAX,
    colors.spray,
  );

  const puffGeo = new THREE.SphereGeometry(1, 7, 6);
  pools.puff = makePool(
    "puff",
    puffGeo,
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      vertexColors: false,
    }),
    PUFF_MAX,
    colors.smoke,
  );

  const glintGeo = new THREE.OctahedronGeometry(1, 0);
  pools.glint = makePool(
    "glint",
    glintGeo,
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
      vertexColors: false,
    }),
    GLINT_MAX,
    colors.gold,
  );

  const flashGeo = new THREE.SphereGeometry(1, 10, 8);
  pools.flash = makePool(
    "flash",
    flashGeo,
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      vertexColors: false,
    }),
    FLASH_MAX,
    colors.flashBarrel,
  );

  const ringGeo = new THREE.RingGeometry(0.62, 1, 28);
  ringGeo.rotateX(-Math.PI / 2);
  pools.ring = makePool(
    "ring",
    ringGeo,
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
      vertexColors: false,
    }),
    RING_MAX,
    colors.foam,
  );

  function alloc(pool: Pool): Particle {
    for (let i = 0; i < pool.max; i += 1) {
      if (!pool.parts[i].active) {
        return pool.parts[i];
      }
    }
    let oldest = pool.parts[0];
    for (let i = 1; i < pool.max; i += 1) {
      if (pool.parts[i].order < oldest.order) {
        oldest = pool.parts[i];
      }
    }
    return oldest;
  }

  function zeroSlot(pool: Pool, index: number): void {
    dummy.position.set(0, -100, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    pool.mesh.setMatrixAt(index, dummy.matrix);
  }

  function activate(pool: Pool, slot: Particle): number {
    slot.active = true;
    slot.order = orderCounter;
    orderCounter += 1;
    slot.age = 0;
    return pool.parts.indexOf(slot);
  }

  function spawnSplinter(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    life: number,
    colour: THREE.Color,
  ): void {
    const pool = pools.splinter;
    const p = alloc(pool);
    const index = activate(pool, p);
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.rx = rnd() * Math.PI * 2;
    p.ry = rnd() * Math.PI * 2;
    p.rz = rnd() * Math.PI * 2;
    const spin = reducedMotion ? 0 : 5 + rnd() * 8;
    p.vrx = (rnd() - 0.5) * spin;
    p.vry = (rnd() - 0.5) * spin;
    p.vrz = (rnd() - 0.5) * spin;
    p.sx = size;
    p.sy = size * 0.28;
    p.sz = size * 0.28;
    p.gravity = 7.5;
    p.floor = FLOOR;
    p.life = life;
    pool.mesh.setColorAt(index, colour);
    if (pool.mesh.instanceColor) {
      pool.mesh.instanceColor.needsUpdate = true;
    }
  }

  function spawnDrop(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    life: number,
    colour: THREE.Color,
  ): void {
    const pool = pools.drop;
    const p = alloc(pool);
    const index = activate(pool, p);
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.rx = 0;
    p.ry = 0;
    p.rz = 0;
    p.vrx = 0;
    p.vry = 0;
    p.vrz = 0;
    p.sx = size;
    p.sy = size;
    p.sz = size;
    p.gravity = 8.0;
    p.floor = FLOOR;
    p.life = life;
    pool.mesh.setColorAt(index, colour);
    if (pool.mesh.instanceColor) {
      pool.mesh.instanceColor.needsUpdate = true;
    }
  }

  function spawnPuff(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    life: number,
  ): void {
    const pool = pools.puff;
    const p = alloc(pool);
    const index = activate(pool, p);
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.rx = 0;
    p.ry = 0;
    p.rz = 0;
    p.vrx = 0;
    p.vry = 0;
    p.vrz = 0;
    p.sx = size;
    p.sy = size;
    p.sz = size;
    p.gravity = 0;
    p.floor = -100;
    p.life = life;
  }

  function spawnGlint(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    life: number,
  ): void {
    const pool = pools.glint;
    const p = alloc(pool);
    const index = activate(pool, p);
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.rx = rnd() * Math.PI;
    p.ry = rnd() * Math.PI * 2;
    p.rz = 0;
    const spin = reducedMotion ? 0 : 2 + rnd() * 3;
    p.vrx = (rnd() - 0.5) * spin;
    p.vry = (rnd() - 0.5) * spin;
    p.vrz = 0;
    p.sx = size;
    p.sy = size * 1.4;
    p.sz = size;
    p.gravity = 0;
    p.floor = -100;
    p.life = life;
    pool.mesh.setColorAt(index, colors.gold);
    if (pool.mesh.instanceColor) {
      pool.mesh.instanceColor.needsUpdate = true;
    }
  }

  function spawnFlash(
    x: number,
    y: number,
    z: number,
    size: number,
    colour: THREE.Color,
    life: number,
  ): void {
    const pool = pools.flash;
    const p = alloc(pool);
    const index = activate(pool, p);
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.rx = 0;
    p.ry = 0;
    p.rz = 0;
    p.vrx = 0;
    p.vry = 0;
    p.vrz = 0;
    p.sx = size;
    p.sy = size;
    p.sz = size;
    p.gravity = 0;
    p.floor = -100;
    p.life = life;
    pool.mesh.setColorAt(index, colour);
    if (pool.mesh.instanceColor) {
      pool.mesh.instanceColor.needsUpdate = true;
    }
  }

  function spawnRing(
    x: number,
    y: number,
    z: number,
    radius: number,
    life: number,
  ): void {
    const pool = pools.ring;
    const p = alloc(pool);
    const index = activate(pool, p);
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.rx = 0;
    p.ry = 0;
    p.rz = 0;
    p.vrx = 0;
    p.vry = 0;
    p.vrz = 0;
    p.sx = radius;
    p.sy = radius;
    p.sz = radius;
    p.gravity = 0;
    p.floor = -100;
    p.life = life;
    pool.mesh.setColorAt(index, colors.foam);
    if (pool.mesh.instanceColor) {
      pool.mesh.instanceColor.needsUpdate = true;
    }
  }

  function eventPosition(
    sea: Sea,
    x: number,
    y: number,
    time: number,
  ): { wx: number; wz: number; wy: number } {
    const [wx, wz] = toWorld(sea, x, y);
    const safeTime = Number.isFinite(time) ? time : 0;
    return { wx, wz, wy: waveAt(wx, wz, safeTime) };
  }

  function barrelBurst(
    x: number,
    y: number,
    radius: number,
    sea: Sea,
    time: number,
  ): void {
    const pos = eventPosition(sea, x, y, time);
    const large = sea.barrels[0];
    const medium = sea.barrels[1];
    let splinterCount = 6;
    let dropCount = 4;
    if (radius >= large) {
      splinterCount = 14;
      dropCount = 10;
    } else if (radius >= medium) {
      splinterCount = 10;
      dropCount = 7;
    }

    const power = splinterCount / 14;
    for (let i = 0; i < splinterCount; i += 1) {
      const angle = (i / splinterCount) * Math.PI * 2 + rnd() * 0.55;
      const speed = (reducedMotion ? 0.35 : 0.9) + rnd() * 1.9 * power;
      spawnSplinter(
        pos.wx + (rnd() - 0.5) * 0.16,
        pos.wy + 0.16 + rnd() * 0.12,
        pos.wz + (rnd() - 0.5) * 0.16,
        Math.cos(angle) * speed,
        1.8 + rnd() * 2.4 * power,
        Math.sin(angle) * speed,
        0.26 + rnd() * 0.18,
        1.0 + rnd() * 0.6,
        i % 2 === 0 ? colors.woodA : colors.woodB,
      );
    }

    for (let i = 0; i < dropCount; i += 1) {
      const angle = rnd() * Math.PI * 2;
      const speed = (reducedMotion ? 0.2 : 0.4) + rnd() * 1.4 * power;
      spawnDrop(
        pos.wx + (rnd() - 0.5) * 0.14,
        pos.wy + 0.1 + rnd() * 0.1,
        pos.wz + (rnd() - 0.5) * 0.14,
        Math.cos(angle) * speed,
        1.5 + rnd() * 2.1 * power,
        Math.sin(angle) * speed,
        0.035 + rnd() * 0.025,
        0.7 + rnd() * 0.35,
        colors.spray,
      );
    }

    spawnFlash(
      pos.wx,
      pos.wy + 0.24,
      pos.wz,
      0.22 + 0.28 * power,
      colors.flashBarrel,
      0.1,
    );
  }

  function splash(x: number, y: number, sea: Sea, time: number): void {
    const pos = eventPosition(sea, x, y, time);
    for (let i = 0; i < 8; i += 1) {
      const jitter = (rnd() - 0.5) * 0.12;
      spawnDrop(
        pos.wx + jitter,
        pos.wy + 0.06,
        pos.wz + (rnd() - 0.5) * 0.12,
        reducedMotion ? 0 : (rnd() - 0.5) * 0.16,
        2.4 + rnd() * 1.9,
        reducedMotion ? 0 : (rnd() - 0.5) * 0.16,
        0.032 + rnd() * 0.022,
        0.55 + rnd() * 0.2,
        colors.spray,
      );
    }
    spawnRing(pos.wx, pos.wy + 0.025, pos.wz, 0.62, 0.6);
  }

  function fire(
    x: number,
    y: number,
    angle: number,
    sea: Sea,
    time: number,
  ): void {
    const pos = eventPosition(sea, x, y, time);
    const radians = ((angle - 90) * Math.PI) / 180;
    const dx = Math.cos(radians);
    const dz = Math.sin(radians);
    spawnPuff(
      pos.wx,
      pos.wy + 0.26,
      pos.wz,
      dx * (reducedMotion ? 0.15 : 0.55),
      0.34,
      dz * (reducedMotion ? 0.15 : 0.55),
      0.18,
      0.5,
    );
    spawnFlash(pos.wx, pos.wy + 0.22, pos.wz, 0.24, colors.flashFire, 0.08);
  }

  function treasure(x: number, y: number, sea: Sea, time: number): void {
    const pos = eventPosition(sea, x, y, time);
    for (let i = 0; i < 12; i += 1) {
      const angle = rnd() * Math.PI * 2;
      const radius = rnd() * 0.22;
      spawnGlint(
        pos.wx + Math.cos(angle) * radius,
        pos.wy + 0.12 + rnd() * 0.16,
        pos.wz + Math.sin(angle) * radius,
        reducedMotion ? 0 : Math.cos(angle) * (0.15 + rnd() * 0.35),
        0.9 + rnd() * 0.9,
        reducedMotion ? 0 : Math.sin(angle) * (0.15 + rnd() * 0.35),
        0.035 + rnd() * 0.03,
        0.75 + rnd() * 0.3,
      );
    }
  }

  function krakenHit(x: number, y: number, sea: Sea, time: number): void {
    const pos = eventPosition(sea, x, y, time);
    for (let i = 0; i < 8; i += 1) {
      const angle = rnd() * Math.PI * 2;
      const speed = (reducedMotion ? 0.2 : 0.5) + rnd() * 1.4;
      spawnDrop(
        pos.wx + (rnd() - 0.5) * 0.2,
        pos.wy + 0.12 + rnd() * 0.1,
        pos.wz + (rnd() - 0.5) * 0.2,
        Math.cos(angle) * speed,
        1.8 + rnd() * 2.0,
        Math.sin(angle) * speed,
        0.035 + rnd() * 0.025,
        0.7 + rnd() * 0.3,
        colors.spray,
      );
    }
    for (let i = 0; i < 5; i += 1) {
      const angle = rnd() * Math.PI * 2;
      const speed = (reducedMotion ? 0.2 : 0.45) + rnd() * 1.2;
      spawnDrop(
        pos.wx + (rnd() - 0.5) * 0.18,
        pos.wy + 0.1 + rnd() * 0.1,
        pos.wz + (rnd() - 0.5) * 0.18,
        Math.cos(angle) * speed,
        1.6 + rnd() * 1.8,
        Math.sin(angle) * speed,
        0.04 + rnd() * 0.028,
        0.7 + rnd() * 0.35,
        colors.darkRed,
      );
    }
  }

  function krakenSunk(x: number, y: number, sea: Sea, time: number): void {
    const pos = eventPosition(sea, x, y, time);
    for (let i = 0; i < 60; i += 1) {
      const angle = (i / 60) * Math.PI * 2 + rnd() * 0.3;
      const radial = 0.2 + rnd() * 1.8;
      spawnDrop(
        pos.wx + Math.cos(angle) * rnd() * 0.22,
        pos.wy + 0.1 + rnd() * 0.15,
        pos.wz + Math.sin(angle) * rnd() * 0.22,
        Math.cos(angle) * radial * (reducedMotion ? 0.35 : 1),
        2.4 + rnd() * 3.1,
        Math.sin(angle) * radial * (reducedMotion ? 0.35 : 1),
        0.045 + rnd() * 0.04,
        1.05 + rnd() * 0.15,
        colors.spray,
      );
    }
    spawnRing(pos.wx, pos.wy + 0.03, pos.wz, 0.95, 1.1);
    spawnRing(pos.wx, pos.wy + 0.025, pos.wz, 1.35, 1.0);
    spawnRing(pos.wx, pos.wy + 0.02, pos.wz, 1.8, 0.9);
  }

  function shipHit(x: number, y: number, sea: Sea, time: number): void {
    const pos = eventPosition(sea, x, y, time);
    for (let i = 0; i < 16; i += 1) {
      const angle = (i / 16) * Math.PI * 2 + rnd() * 0.4;
      const speed = (reducedMotion ? 0.3 : 0.8) + rnd() * 2.2;
      spawnSplinter(
        pos.wx + (rnd() - 0.5) * 0.2,
        pos.wy + 0.2 + rnd() * 0.15,
        pos.wz + (rnd() - 0.5) * 0.2,
        Math.cos(angle) * speed,
        2.0 + rnd() * 2.8,
        Math.sin(angle) * speed,
        0.28 + rnd() * 0.18,
        1.1 + rnd() * 0.5,
        i % 2 === 0 ? colors.woodA : colors.woodB,
      );
    }
    for (let i = 0; i < 10; i += 1) {
      const angle = rnd() * Math.PI * 2;
      const speed = (reducedMotion ? 0.2 : 0.45) + rnd() * 1.5;
      spawnDrop(
        pos.wx + (rnd() - 0.5) * 0.18,
        pos.wy + 0.12 + rnd() * 0.12,
        pos.wz + (rnd() - 0.5) * 0.18,
        Math.cos(angle) * speed,
        1.7 + rnd() * 2.2,
        Math.sin(angle) * speed,
        0.035 + rnd() * 0.028,
        0.7 + rnd() * 0.35,
        colors.spray,
      );
    }
  }

  function show(events: readonly MatchEvent[], sea: Sea, time: number): void {
    for (let i = 0; i < events.length; i += 1) {
      const event = events[i];
      switch (event.type) {
        case "barrel":
          barrelBurst(event.x, event.y, event.radius, sea, time);
          break;
        case "splash":
          splash(event.x, event.y, sea, time);
          break;
        case "fire":
          fire(event.x, event.y, event.angle, sea, time);
          break;
        case "treasure":
          treasure(event.x, event.y, sea, time);
          break;
        case "kraken-hit":
          krakenHit(event.x, event.y, sea, time);
          break;
        case "kraken-sunk":
          krakenSunk(event.x, event.y, sea, time);
          break;
        case "ship-hit":
          shipHit(event.x, event.y, sea, time);
          break;
        default:
          break;
      }
    }
  }

  function updatePool(pool: Pool, dt: number): void {
    const { mesh, parts, max, mode } = pool;
    for (let i = 0; i < max; i += 1) {
      const p = parts[i];
      if (!p.active) {
        continue;
      }
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        zeroSlot(pool, i);
        continue;
      }

      if (mode === "splinter" || mode === "drop") {
        p.vy -= p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        if (mode === "splinter") {
          p.rx += p.vrx * dt;
          p.ry += p.vry * dt;
          p.rz += p.vrz * dt;
        }
        if (p.y < p.floor && p.age > 0.05) {
          p.active = false;
          zeroSlot(pool, i);
          continue;
        }
      } else if (mode === "glint") {
        p.vy -= p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        p.rx += p.vrx * dt;
        p.ry += p.vry * dt;
      } else if (mode === "puff") {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        const damp = Math.exp(-2.2 * dt);
        p.vx *= damp;
        p.vz *= damp;
      }

      const t = p.age / p.life;
      let k = 1;
      if (mode === "splinter") {
        k = 1 - Math.max(0, (t - 0.78) / 0.22) * 0.75;
      } else if (mode === "drop") {
        k = 1 - t * 0.45;
      } else if (mode === "puff") {
        k = (0.5 + t * 1.1) * (1 - t * t);
      } else if (mode === "glint") {
        k = 1 - t * 0.7;
      } else if (mode === "flash") {
        k = (0.8 + 0.4 * t) * (1 - t);
      } else if (mode === "ring") {
        k = 0.15 + 0.85 * easeOut(t);
      }
      const s = Math.max(0.0001, k);
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.rx, p.ry, p.rz);
      dummy.scale.set(p.sx * s, p.sy * s, p.sz * s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);

      if (mode === "ring") {
        tint.copy(colors.foam).lerp(WATER_FADE, t);
        mesh.setColorAt(i, tint);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) {
      mesh.instanceColor.needsUpdate = true;
    }
  }

  function update(time: number, dt: number): void {
    const step = Number.isFinite(dt) ? Math.max(0, Math.min(0.1, dt)) : 0;
    void time;
    updatePool(pools.splinter, step);
    updatePool(pools.drop, step);
    updatePool(pools.puff, step);
    updatePool(pools.glint, step);
    updatePool(pools.flash, step);
    updatePool(pools.ring, step);
  }

  function dispose(): void {
    stopMotionListen();
    for (const mesh of meshes) {
      scene.remove(mesh);
    }
    for (const geometry of geometries) {
      geometry.dispose();
    }
    for (const material of materials) {
      material.dispose();
    }
  }

  return { show, update, dispose };
}
