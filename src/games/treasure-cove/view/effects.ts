import * as THREE from "three";
import type { MatchEvent, MatchState } from "../core/match";
import { toWorld, type Field } from "./camera";
import { hash, painted } from "./paint";

type V3 = { x: number; y: number; z: number };

export interface Effects {
  on(events: readonly MatchEvent[], state: MatchState, field: Field): void;
  update(dt: number): void;
  shake(): V3;
  dispose(): void;
}

type Particle = {
  active: boolean;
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
  age: number;
  life: number;
  size: number;
  gravity: number;
  shrink: boolean;
  ground: number;
  // for color
  r: number;
  g: number;
  b: number;
};

type Pool = {
  mesh: THREE.InstancedMesh;
  particles: Particle[];
  max: number;
};

type FireBall = {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  light: THREE.PointLight;
  age: number;
  life: number;
  x: number;
  z: number;
};

type RingFx = {
  mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  age: number;
  life: number;
};

type FlashFx = {
  mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  age: number;
  life: number;
};

const BOX_POOL = 140;
const DROP_POOL = 36;
const COIN_POOL = 24;
const TOTAL_POOL = BOX_POOL + DROP_POOL + COIN_POOL;

const GRAVITY = 5.2;
const WATER_Y = -0.12;

function clamp(v: number, min: number, max: number): number {
  if (v < min) return min;
  if (v > max) return max;
  return v;
}

function rand01(seed: number): number {
  // deterministic-ish small hash for variation; seed is just an index/counter
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function pickColor(kind: string | undefined): [number, number, number] {
  switch (kind) {
    case "reinforced":
      return [0x59 / 255, 0x62 / 255, 0x6f / 255];
    case "keg":
      return [0x9a / 255, 0x3e / 255, 0x2d / 255];
    case "treasure":
      return [0xf2 / 255, 0xc1 / 255, 0x4e / 255];
    case "stone":
    default:
      return [0xc9 / 255, 0xbf / 255, 0xae / 255];
  }
}

function makeParticle(): Particle {
  return {
    active: false,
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
    age: 0,
    life: 1,
    size: 0.1,
    gravity: GRAVITY,
    shrink: true,
    ground: WATER_Y,
    r: 1,
    g: 1,
    b: 1,
  };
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

export function createEffects(scene: THREE.Scene): Effects {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  // --- pools ---
  function makePool(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    max: number,
  ): Pool {
    const mesh = new THREE.InstancedMesh(geometry, material, max);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = max;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.visible = true;
    scene.add(mesh);
    const particles: Particle[] = [];
    for (let i = 0; i < max; i += 1) {
      particles.push(makeParticle());
      // hide initially
      dummy.position.set(0, -100, 0);
      dummy.scale.set(0, 0, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    return { mesh, particles, max };
  }

  const boxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const boxMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.75,
      metalness: 0.08,
      vertexColors: false,
    }),
  );
  const boxPool = makePool(boxGeo, boxMat, BOX_POOL);

  const dropGeo = trackGeo(new THREE.SphereGeometry(1, 7, 6));
  const dropMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.35,
      metalness: 0.05,
      transparent: true,
      opacity: 0.95,
    }),
  );
  const dropPool = makePool(dropGeo, dropMat, DROP_POOL);

  const coinGeo = trackGeo(new THREE.CylinderGeometry(1, 1, 0.3, 10));
  const coinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.35,
      metalness: 0.55,
      emissive: 0xffc84a,
      emissiveIntensity: 0.25,
    }),
  );
  const coinPool = makePool(coinGeo, coinMat, COIN_POOL);

  // --- fireball (keg) ---
  const fireGeo = trackGeo(
    painted(
      new THREE.IcosahedronGeometry(1, 1),
      (_y, i) => {
        const pick = Math.floor(hash(i * 3.1) * 4);
        const colours = [0xff8a1f, 0xffb43c, 0xf2641a, 0xffd060] as const;
        return colours[pick] ?? 0xff8a1f;
      },
      0.1,
    ),
  );
  const fireMat = trackMat(
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      toneMapped: false,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.NormalBlending,
    }),
  );
  const fireMesh = new THREE.Mesh(fireGeo, fireMat);
  fireMesh.visible = false;
  fireMesh.frustumCulled = false;
  scene.add(fireMesh);
  const fireLight = new THREE.PointLight(0xffa040, 0, 8, 2);
  scene.add(fireLight);
  const fire: FireBall = {
    mesh: fireMesh,
    light: fireLight,
    age: 999,
    life: 0.5,
    x: 0,
    z: 0,
  };

  // --- shock ring ---
  const ringGeo = trackGeo(new THREE.RingGeometry(0.7, 1, 40));
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffb050,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.NormalBlending,
    }),
  );
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  ringMesh.visible = false;
  ringMesh.frustumCulled = false;
  scene.add(ringMesh);
  const ringFx: RingFx = { mesh: ringMesh, age: 999, life: 0.6 };

  // --- crack flash ---
  const flashGeo = trackGeo(new THREE.SphereGeometry(1, 10, 8));
  const flashMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffd9a0,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.NormalBlending,
    }),
  );
  const flashMesh = new THREE.Mesh(flashGeo, flashMat);
  flashMesh.visible = false;
  flashMesh.frustumCulled = false;
  scene.add(flashMesh);
  const flashFx: FlashFx = { mesh: flashMesh, age: 999, life: 0.1 };

  // --- smoke (separate small fixed instanced mesh, not part of 200 "pieces" pool?) ---
  // Spec says "fixed pool of 200 pieces: nothing is created while playing" for "All..." (effects).
  // Smoke is part of keg effect. To be safe include it as its own fixed InstancedMesh (counted separately is fine as long as fixed).
  // But keep it fixed.
  const SMOKE_N = 10;
  const smokeGeo = trackGeo(new THREE.SphereGeometry(1, 7, 6));
  const smokeMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0x9a9490,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );
  const smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, SMOKE_N);
  smokeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  smokeMesh.count = SMOKE_N;
  smokeMesh.frustumCulled = false;
  smokeMesh.visible = false;
  scene.add(smokeMesh);
  const smokeParticles: Particle[] = [];
  for (let i = 0; i < SMOKE_N; i += 1) {
    smokeParticles.push(makeParticle());
    dummy.position.set(0, -100, 0);
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    smokeMesh.setMatrixAt(i, dummy.matrix);
  }
  smokeMesh.instanceMatrix.needsUpdate = true;

  let reducedMotion =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false;
  const stopMotionListen = listenReducedMotion((v) => {
    reducedMotion = v;
  });

  // --- shake state ---
  let shakeTimeLeft = 0;
  let shakeDuration = 0.3;
  let shakeMagnitude = 0.12;
  let shakeOffset: V3 = { x: 0, y: 0, z: 0 };
  let shakeSeed = 1;

  function triggerShake(mag: number, duration: number): void {
    if (reducedMotion) return;
    // when several kegs go off together the shaking doesn't add up
    if (shakeTimeLeft > 0 && shakeMagnitude >= mag) {
      // keep existing stronger/ongoing shake, just ensure it lasts at least? No - don't add up.
      // Refresh duration to the max remaining so it doesn't cut short oddly, but don't increase magnitude.
      shakeTimeLeft = Math.max(shakeTimeLeft, duration);
      shakeDuration = Math.max(shakeDuration, duration);
      return;
    }
    if (shakeTimeLeft > 0) {
      // existing is weaker - replace (but this would be "adding up" in effect; spec says doesn't add up)
      // interpret as: do not stack. Keep the max magnitude, don't sum.
      shakeMagnitude = Math.max(shakeMagnitude, mag);
      shakeTimeLeft = Math.max(shakeTimeLeft, duration);
      shakeDuration = Math.max(shakeDuration, duration);
      return;
    }
    shakeMagnitude = mag;
    shakeDuration = duration;
    shakeTimeLeft = duration;
  }

  function updateShake(dt: number): void {
    if (shakeTimeLeft <= 0 || reducedMotion) {
      shakeTimeLeft = 0;
      shakeOffset.x = 0;
      shakeOffset.y = 0;
      shakeOffset.z = 0;
      return;
    }
    shakeTimeLeft -= dt;
    if (shakeTimeLeft <= 0) {
      shakeTimeLeft = 0;
      shakeOffset.x = 0;
      shakeOffset.y = 0;
      shakeOffset.z = 0;
      return;
    }
    const t = shakeTimeLeft / shakeDuration;
    const mag = shakeMagnitude * t;
    shakeSeed += 1;
    // deterministic jitter
    const j1 = Math.sin(shakeSeed * 12.9898) * 43758.5453;
    const j2 = Math.sin(shakeSeed * 78.233) * 43758.5453;
    const j3 = Math.sin(shakeSeed * 45.164) * 43758.5453;
    shakeOffset.x = (j1 - Math.floor(j1)) * 2 * mag - mag;
    shakeOffset.y = (j2 - Math.floor(j2)) * 2 * mag - mag;
    shakeOffset.z = (j3 - Math.floor(j3)) * 2 * mag - mag;
  }

  // --- particle spawning ---
  function alloc(pool: Pool): Particle | null {
    // find inactive
    for (let i = 0; i < pool.max; i += 1) {
      const p = pool.particles[i];
      if (!p.active) return p;
    }
    // recycle oldest (largest age/life ratio)
    let best = pool.particles[0];
    let bestScore = -1;
    for (let i = 0; i < pool.max; i += 1) {
      const p = pool.particles[i];
      const score = p.age / Math.max(0.001, p.life);
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
    return best;
  }

  let spawnSeq = 0;
  function rnd(): number {
    spawnSeq += 1;
    return rand01(spawnSeq);
  }

  function spawnBox(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    life: number,
    r: number,
    g: number,
    b: number,
    gravity: number,
    shrink: boolean,
  ): void {
    const p = alloc(boxPool);
    if (!p) return;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.rx = rnd() * Math.PI * 2;
    p.ry = rnd() * Math.PI * 2;
    p.rz = rnd() * Math.PI * 2;
    p.vrx = (rnd() - 0.5) * 8;
    p.vry = (rnd() - 0.5) * 8;
    p.vrz = (rnd() - 0.5) * 8;
    p.age = 0;
    p.life = life;
    p.size = size;
    p.gravity = gravity;
    p.shrink = shrink;
    p.ground = -1.0; // can fall below water a bit
    p.r = r;
    p.g = g;
    p.b = b;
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
    r: number,
    g: number,
    b: number,
  ): void {
    const p = alloc(dropPool);
    if (!p) return;
    p.active = true;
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
    p.age = 0;
    p.life = life;
    p.size = size;
    p.gravity = GRAVITY;
    p.shrink = true;
    p.ground = -0.2;
    p.r = r;
    p.g = g;
    p.b = b;
  }

  function spawnCoin(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    life: number,
  ): void {
    const p = alloc(coinPool);
    if (!p) return;
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.rx = Math.random() * Math.PI;
    p.ry = Math.random() * Math.PI * 2;
    p.rz = 0;
    p.vrx = (rnd() - 0.5) * 6;
    p.vry = (rnd() - 0.5) * 10;
    p.vrz = (rnd() - 0.5) * 4;
    p.age = 0;
    p.life = life;
    p.size = size;
    p.gravity = GRAVITY * 0.8;
    p.shrink = true;
    p.ground = -0.3;
    p.r = 1.0;
    p.g = 0.84;
    p.b = 0.28;
  }

  function burstAtWorld(
    wx: number,
    wz: number,
    kind: string | undefined,
  ): void {
    const [br, bg, bb] = pickColor(kind);
    const n = reducedMotion ? 5 : 10;
    for (let i = 0; i < n; i += 1) {
      const a = rnd() * Math.PI * 2;
      const speed = 0.8 + rnd() * 1.6;
      const up = 1.8 + rnd() * 2.2;
      const size = 0.1 + rnd() * 0.1;
      spawnBox(
        wx + (rnd() - 0.5) * 0.2,
        0.35 + rnd() * 0.15,
        wz + (rnd() - 0.5) * 0.2,
        Math.cos(a) * speed,
        up,
        Math.sin(a) * speed,
        size,
        0.9,
        br,
        bg,
        bb,
        GRAVITY,
        true,
      );
    }
    // short puff of light dust
    const dustN = reducedMotion ? 2 : 5;
    for (let i = 0; i < dustN; i += 1) {
      const a = rnd() * Math.PI * 2;
      const speed = 0.2 + rnd() * 0.6;
      spawnBox(
        wx + (rnd() - 0.5) * 0.15,
        0.42 + rnd() * 0.1,
        wz + (rnd() - 0.5) * 0.15,
        Math.cos(a) * speed,
        0.6 + rnd() * 0.8,
        Math.sin(a) * speed,
        0.08 + rnd() * 0.06,
        0.35,
        0.95,
        0.92,
        0.82,
        GRAVITY * 0.3,
        true,
      );
    }
  }

  function crackAtWorld(wx: number, wz: number): void {
    const n = reducedMotion ? 2 : 4;
    for (let i = 0; i < n; i += 1) {
      const a = rnd() * Math.PI * 2;
      const speed = 0.4 + rnd() * 0.9;
      spawnBox(
        wx + (rnd() - 0.5) * 0.2,
        0.45,
        wz + (rnd() - 0.5) * 0.2,
        Math.cos(a) * speed,
        1.2 + rnd() * 1.2,
        Math.sin(a) * speed,
        0.1 + rnd() * 0.06,
        0.7,
        0.2,
        0.2,
        0.22,
        GRAVITY,
        true,
      );
    }
    // white flash 0.1s
    flashFx.age = 0;
    flashFx.life = 0.1;
    flashMesh.position.set(wx, 0.5, wz);
    flashMesh.visible = true;
    flashMat.opacity = 0.9;
    flashMesh.scale.setScalar(0.35);
  }

  function kegAtWorld(wx: number, wz: number): void {
    // fire ball
    fire.age = 0;
    fire.life = 0.5;
    fire.x = wx;
    fire.z = wz;
    fireMesh.position.set(wx, 0.45, wz);
    fireMesh.visible = true;
    fireMat.opacity = 0.95;
    fireMat.color.setRGB(1, 1, 1);
    fireMesh.scale.setScalar(reducedMotion ? 1 : 0.2);
    fireMesh.rotation.set(0, 0, 0);
    fireLight.position.set(wx, 0.8, wz);
    fireLight.intensity = 3.5;

    // ring of light over the water 3 wide
    ringFx.age = 0;
    ringFx.life = 0.6;
    ringMesh.position.set(wx, 0.02, wz);
    ringMesh.visible = true;
    ringMat.opacity = 0.9;
    ringMesh.scale.set(0.2, 0.2, 0.2);

    // 24 glowing chunks
    const n = reducedMotion ? 12 : 24;
    for (let i = 0; i < n; i += 1) {
      const a = rnd() * Math.PI * 2;
      const speed = 0.8 + rnd() * 2.8;
      const up = 1.5 + rnd() * 3.0;
      const size = 0.1 + rnd() * 0.1;
      // glowing orange/yellow/red
      const hot = rnd();
      const r = 1.0;
      const g = 0.35 + hot * 0.45;
      const b = 0.1 + hot * 0.1;
      spawnBox(
        wx + (rnd() - 0.5) * 0.2,
        0.4 + rnd() * 0.2,
        wz + (rnd() - 0.5) * 0.2,
        Math.cos(a) * speed,
        up,
        Math.sin(a) * speed,
        size,
        0.8 + rnd() * 0.4,
        r,
        g,
        b,
        GRAVITY,
        true,
      );
    }

    // grey smoke for 1.2 s
    const smokeN = reducedMotion ? 5 : SMOKE_N;
    for (let i = 0; i < SMOKE_N; i += 1) {
      const p = smokeParticles[i];
      if (i < smokeN) {
        p.active = true;
        const a = rnd() * Math.PI * 2;
        const sp = 0.2 + rnd() * 0.6;
        p.x = wx + (rnd() - 0.5) * 0.3;
        p.y = 0.35 + rnd() * 0.3;
        p.z = wz + (rnd() - 0.5) * 0.3;
        p.vx = Math.cos(a) * sp;
        p.vy = 0.8 + rnd() * 1.2;
        p.vz = Math.sin(a) * sp;
        p.age = 0;
        p.life = 1.2;
        p.size = 0.18 + rnd() * 0.16;
        p.gravity = -0.4; // rises slowly
        p.shrink = false;
        p.ground = -10;
        p.r = 0.6;
        p.g = 0.58;
        p.b = 0.56;
        p.rx = 0;
        p.ry = 0;
        p.rz = 0;
        p.vrx = 0;
        p.vry = 0;
        p.vrz = 0;
      } else {
        p.active = false;
      }
    }
    smokeMesh.visible = true;
    smokeMat.opacity = 0.45;

    // camera shake at most 0.12 for 0.3s
    triggerShake(0.12, 0.3);
  }

  function treasureAtWorld(wx: number, wz: number): void {
    const n = reducedMotion ? 7 : 14;
    for (let i = 0; i < n; i += 1) {
      const a = rnd() * Math.PI * 2;
      const speed = 0.4 + rnd() * 1.2;
      const up = 2.0 + rnd() * 2.2;
      spawnCoin(
        wx + (rnd() - 0.5) * 0.25,
        0.35 + rnd() * 0.2,
        wz + (rnd() - 0.5) * 0.25,
        Math.cos(a) * speed,
        up,
        Math.sin(a) * speed,
        0.07 + rnd() * 0.03,
        1.1 + rnd() * 0.4,
      );
    }
  }

  function splashAtWorld(
    wx: number,
    wz: number,
    count: number,
    high: boolean,
    sand: boolean,
  ): void {
    const n = reducedMotion ? Math.max(1, Math.floor(count / 2)) : count;
    for (let i = 0; i < n; i += 1) {
      const a = rnd() * Math.PI * 2;
      const speed = (sand ? 0.3 : 0.5) + rnd() * (high ? 1.4 : 0.9);
      const up = (high ? 2.4 : 1.4) + rnd() * (high ? 2.0 : 1.2);
      if (sand) {
        // sand-coloured bits (boxes look fine small; but spec says "bits" not "drops")
        spawnBox(
          wx + (rnd() - 0.5) * 0.1,
          0.05,
          wz + (rnd() - 0.5) * 0.1,
          Math.cos(a) * speed * 0.6,
          up * 0.6,
          Math.sin(a) * speed * 0.6,
          0.06 + rnd() * 0.04,
          0.6,
          0.82,
          0.72,
          0.52,
          GRAVITY,
          true,
        );
      } else {
        const blue = rnd() > 0.5;
        const r = blue ? 0.78 : 0.92;
        const g = blue ? 0.9 : 0.96;
        const b = blue ? 1.0 : 1.0;
        spawnDrop(
          wx + (rnd() - 0.5) * 0.12,
          0.05 + rnd() * 0.05,
          wz + (rnd() - 0.5) * 0.12,
          Math.cos(a) * speed,
          up,
          Math.sin(a) * speed,
          0.04 + rnd() * 0.025,
          high ? 1.1 : 0.8,
          r,
          g,
          b,
        );
      }
    }
  }

  function breachedFx(field: Field): void {
    // gold and orange sparks over the whole fortress for 1.5 s
    const n = reducedMotion ? 20 : 40;
    for (let i = 0; i < n; i += 1) {
      const fx = rnd() * field.width;
      const fy = rnd() * (field.height * 0.45);
      const [wx, wz] = toWorld(field, fx, fy);
      const a = rnd() * Math.PI * 2;
      const speed = 0.2 + rnd() * 1.2;
      const up = 1.0 + rnd() * 2.4;
      const gold = rnd() > 0.4;
      const r = 1.0;
      const g = gold ? 0.78 + rnd() * 0.18 : 0.45 + rnd() * 0.2;
      const b = gold ? 0.2 + rnd() * 0.1 : 0.1;
      spawnBox(
        wx + (rnd() - 0.5) * 0.3,
        0.3 + rnd() * 0.5,
        wz + (rnd() - 0.5) * 0.3,
        Math.cos(a) * speed,
        up,
        Math.sin(a) * speed,
        0.06 + rnd() * 0.06,
        1.5,
        r,
        g,
        b,
        GRAVITY * 0.45,
        true,
      );
    }
  }

  function on(
    events: readonly MatchEvent[],
    state: MatchState,
    field: Field,
  ): void {
    for (let i = 0; i < events.length; i += 1) {
      const e = events[i];
      switch (e.type) {
        case "break": {
          const [wx, wz] = toWorld(field, e.x, e.y);
          if (e.kind === "treasure") {
            treasureAtWorld(wx, wz);
            // also a small sparkle burst of chunks so it reads as "broken"
            burstAtWorld(wx, wz, "treasure");
          } else {
            burstAtWorld(wx, wz, e.kind);
          }
          break;
        }
        case "crack": {
          const [wx, wz] = toWorld(field, e.x, e.y);
          crackAtWorld(wx, wz);
          break;
        }
        case "burst": {
          const [wx, wz] = toWorld(field, e.x, e.y);
          kegAtWorld(wx, wz);
          break;
        }
        case "boat": {
          const [wx, wz] = toWorld(field, e.x, e.y);
          splashAtWorld(wx, wz, 5, false, false);
          break;
        }
        case "wall": {
          const [wx, wz] = toWorld(field, e.x, e.y);
          splashAtWorld(wx, wz, 3, false, true);
          break;
        }
        case "lost": {
          // find where it went under
          let lx = field.width / 2;
          let ly = field.height;
          let found = false;
          for (let b = 0; b < state.balls.length; b += 1) {
            const ball = state.balls[b];
            if (!found || ball.y > ly) {
              ly = ball.y;
              lx = ball.x;
              found = true;
            }
          }
          const [wx, wz] = toWorld(field, lx, Math.min(ly, field.height + 20));
          splashAtWorld(wx, wz, 16, true, false);
          break;
        }
        case "breached": {
          breachedFx(field);
          break;
        }
        default:
          break;
      }
    }
  }

  function updatePool(pool: Pool, dt: number): void {
    let anyActive = false;
    for (let i = 0; i < pool.max; i += 1) {
      const p = pool.particles[i];
      if (!p.active) {
        dummy.position.set(0, -100, 0);
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        pool.mesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        dummy.position.set(0, -100, 0);
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        pool.mesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      anyActive = true;
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;
      p.rz += p.vrz * dt;
      if (p.y < p.ground) {
        p.y = p.ground;
        p.vy *= -0.2;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }
      const t = p.age / p.life;
      let s = p.size;
      if (p.shrink) {
        s = p.size * (1 - t * 0.85);
      } else {
        // smoke grows slightly then fades
        s = p.size * (0.8 + t * 0.8);
      }
      if (s < 0.001) s = 0.001;
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(p.rx, p.ry, p.rz);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      pool.mesh.setMatrixAt(i, dummy.matrix);
      color.setRGB(p.r, p.g, p.b);
      pool.mesh.setColorAt(i, color);
    }
    pool.mesh.instanceMatrix.needsUpdate = true;
    if (pool.mesh.instanceColor) {
      pool.mesh.instanceColor.needsUpdate = true;
    }
    // keep visible (we hide per-instance)
    pool.mesh.visible = true;
    void anyActive;
  }

  function updateSmoke(dt: number): void {
    let any = false;
    for (let i = 0; i < SMOKE_N; i += 1) {
      const p = smokeParticles[i];
      if (!p.active) {
        dummy.position.set(0, -100, 0);
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        smokeMesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        dummy.position.set(0, -100, 0);
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        smokeMesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      any = true;
      p.vy -= p.gravity * dt; // gravity is negative so it rises
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vx *= 0.98;
      p.vz *= 0.98;
      const t = p.age / p.life;
      const s = p.size * (0.7 + t * 1.1);
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      smokeMesh.setMatrixAt(i, dummy.matrix);
    }
    smokeMesh.instanceMatrix.needsUpdate = true;
    smokeMesh.visible = any;
    if (any) {
      // fade overall
      // find max age ratio to set opacity roughly
      let maxT = 0;
      for (let i = 0; i < SMOKE_N; i += 1) {
        const p = smokeParticles[i];
        if (p.active) {
          const t = p.age / p.life;
          if (t > maxT) maxT = t;
        }
      }
      smokeMat.opacity = 0.45 * (1 - maxT * 0.8);
    } else {
      smokeMat.opacity = 0;
    }
  }

  function updateFire(dt: number): void {
    if (fire.age >= fire.life) {
      fireMesh.visible = false;
      fireLight.intensity = 0;
      return;
    }
    fire.age += dt;
    const t = clamp(fire.age / fire.life, 0, 1);
    fireMesh.visible = true;
    fireMesh.position.set(fire.x, 0.45 + t * 0.2, fire.z);
    if (reducedMotion) {
      fireMesh.scale.setScalar(1);
    } else {
      const growT = clamp(fire.age / 0.15, 0, 1);
      const s = (0.2 + 0.7 * growT) * (1 - 0.45 * t);
      fireMesh.scale.setScalar(s);
      fireMesh.rotation.set(t * 1.2, t * 2, 0);
    }
    const late = clamp((t - 0.35) / 0.65, 0, 1);
    fireMat.color.setRGB(1 - late * 0.35, 1 - late * 0.6, 1 - late * 0.7);
    fireMat.opacity = 0.95 * (1 - late * late);
    fireLight.intensity = (1 - t) * 4.0;
    fireLight.position.set(fire.x, 0.8, fire.z);
    if (fire.age >= fire.life) {
      fireMesh.visible = false;
      fireLight.intensity = 0;
    }
  }

  function updateRing(dt: number): void {
    if (ringFx.age >= ringFx.life) {
      ringMesh.visible = false;
      return;
    }
    ringFx.age += dt;
    const t = clamp(ringFx.age / ringFx.life, 0, 1);
    ringMesh.visible = true;
    const s = 0.2 + t * 1.6; // reaches ~1.8 scale => diameter ~3.6, "3 wide"
    ringMesh.scale.set(s, s, s);
    ringMat.opacity = 0.85 * (1 - t);
    if (ringFx.age >= ringFx.life) {
      ringMesh.visible = false;
    }
  }

  function updateFlash(dt: number): void {
    if (flashFx.age >= flashFx.life) {
      flashMesh.visible = false;
      return;
    }
    flashFx.age += dt;
    const t = clamp(flashFx.age / flashFx.life, 0, 1);
    flashMesh.visible = true;
    flashMat.opacity = 0.9 * (1 - t);
    flashMesh.scale.setScalar(0.35 + t * 0.15);
    if (flashFx.age >= flashFx.life) {
      flashMesh.visible = false;
    }
  }

  function update(dt: number): void {
    const step = Math.min(Math.max(dt, 0), 0.05);
    if (step <= 0) {
      return;
    }
    updatePool(boxPool, step);
    updatePool(dropPool, step);
    updatePool(coinPool, step);
    updateSmoke(step);
    updateFire(step);
    updateRing(step);
    updateFlash(step);
    updateShake(step);
  }

  function shake(): V3 {
    return { x: shakeOffset.x, y: shakeOffset.y, z: shakeOffset.z };
  }

  function dispose(): void {
    stopMotionListen();
    scene.remove(fireMesh);
    scene.remove(fireLight);
    scene.remove(ringMesh);
    scene.remove(flashMesh);
    scene.remove(smokeMesh);
    scene.remove(boxPool.mesh);
    scene.remove(dropPool.mesh);
    scene.remove(coinPool.mesh);
    for (const g of geometries) {
      g.dispose();
    }
    for (const m of materials) {
      m.dispose();
    }
    fireLight.dispose();
  }

  return { on, update, shake, dispose };
}
