import * as THREE from "three";
import { toWorld } from "./camera";

interface MomentsLike {
  fuse: number;
  splash: { x: number; y: number; age: number } | null;
  shot: { x: number; y: number; dx: number; dy: number; age: number } | null;
}

interface Tracked {
  trackGeometry: <T extends THREE.BufferGeometry>(geometry: T) => T;
  trackMaterial: <T extends THREE.Material>(material: T) => T;
}

export interface Effects {
  update(moments: MomentsLike, reducedMotion: boolean): void;
  dispose(): void;
}

const DROP_TABLE: ReadonlyArray<{
  ox: number;
  oz: number;
  vx: number;
  vz: number;
  vy: number;
  s: number;
  blue: boolean;
}> = [
  { ox: -0.22, oz: -0.1, vx: -0.55, vz: -0.25, vy: 2.2, s: 0.055, blue: false },
  { ox: 0.18, oz: -0.14, vx: 0.5, vz: -0.32, vy: 2.0, s: 0.05, blue: true },
  { ox: -0.08, oz: 0.2, vx: -0.2, vz: 0.45, vy: 2.45, s: 0.06, blue: false },
  { ox: 0.24, oz: 0.16, vx: 0.6, vz: 0.35, vy: 1.85, s: 0.048, blue: true },
  { ox: -0.3, oz: 0.04, vx: -0.75, vz: 0.1, vy: 1.7, s: 0.052, blue: false },
  { ox: 0.06, oz: -0.24, vx: 0.15, vz: -0.55, vy: 2.3, s: 0.046, blue: true },
  { ox: 0.32, oz: -0.02, vx: 0.8, vz: -0.05, vy: 1.6, s: 0.05, blue: false },
  { ox: -0.14, oz: -0.26, vx: -0.35, vz: -0.6, vy: 1.95, s: 0.044, blue: true },
  { ox: 0.1, oz: 0.28, vx: 0.25, vz: 0.65, vy: 2.1, s: 0.054, blue: false },
  { ox: -0.26, oz: 0.22, vx: -0.6, vz: 0.5, vy: 1.75, s: 0.047, blue: true },
  { ox: 0.0, oz: 0.0, vx: 0.05, vz: -0.05, vy: 2.7, s: 0.065, blue: false },
  { ox: 0.14, oz: 0.06, vx: 0.35, vz: 0.15, vy: 2.35, s: 0.042, blue: true },
  {
    ox: -0.04,
    oz: -0.18,
    vx: -0.1,
    vz: -0.45,
    vy: 2.15,
    s: 0.058,
    blue: false,
  },
  { ox: -0.34, oz: -0.16, vx: -0.7, vz: -0.35, vy: 1.55, s: 0.045, blue: true },
  { ox: 0.28, oz: 0.24, vx: 0.65, vz: 0.55, vy: 1.65, s: 0.05, blue: false },
  { ox: -0.12, oz: 0.1, vx: -0.3, vz: 0.25, vy: 2.55, s: 0.04, blue: true },
];

const SMOKE_TABLE: ReadonlyArray<{
  ox: number;
  oy: number;
  oz: number;
  along: number;
  side: number;
  up: number;
  s: number;
}> = [
  { ox: 0.0, oy: 0.0, oz: 0.0, along: 0.12, side: 0.0, up: 0.18, s: 0.22 },
  { ox: 0.04, oy: 0.02, oz: -0.03, along: 0.28, side: 0.12, up: 0.28, s: 0.26 },
  { ox: -0.03, oy: 0.01, oz: 0.04, along: 0.2, side: -0.14, up: 0.22, s: 0.24 },
  { ox: 0.02, oy: -0.01, oz: 0.01, along: 0.38, side: 0.06, up: 0.34, s: 0.3 },
  {
    ox: -0.05,
    oy: 0.03,
    oz: -0.02,
    along: 0.34,
    side: -0.18,
    up: 0.16,
    s: 0.28,
  },
  { ox: 0.06, oy: 0.0, oz: 0.05, along: 0.46, side: 0.2, up: 0.26, s: 0.32 },
  {
    ox: -0.02,
    oy: 0.02,
    oz: -0.05,
    along: 0.5,
    side: -0.08,
    up: 0.38,
    s: 0.34,
  },
  { ox: 0.01, oy: -0.02, oz: 0.02, along: 0.58, side: -0.22, up: 0.2, s: 0.3 },
];

function clamp(value: number, min: number, max: number): number {
  if (value < min) {
    return min;
  }
  if (value > max) {
    return max;
  }
  return value;
}

function easeOut(t: number): number {
  const u = clamp(t, 0, 1);
  return 1 - (1 - u) * (1 - u);
}

function splashCenter(x: number, y: number): { x: number; y: number } {
  // Keep the effect near the field: centered on splash x/y but no more than
  // 40 rule units further off the deck than the field edge.
  const cx = clamp(x, -40, 1640);
  const cy = clamp(y, -40, 940);
  return { x: cx, y: cy };
}

export function createEffects(scene: THREE.Scene, tracked: Tracked): Effects {
  const { trackGeometry, trackMaterial } = tracked;
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  // ── Splash drops (InstancedMesh) ─────────────────────────────
  const dropCount = DROP_TABLE.length;
  const dropGeo = trackGeometry(new THREE.SphereGeometry(1, 7, 6));
  const dropMat = trackMaterial(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
    }),
  );
  const drops = new THREE.InstancedMesh(dropGeo, dropMat, dropCount);
  drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  drops.frustumCulled = false;
  drops.visible = false;
  drops.count = dropCount;
  for (let i = 0; i < dropCount; i += 1) {
    tint.setHex(DROP_TABLE[i].blue ? 0xd7ecff : 0xffffff);
    drops.setColorAt(i, tint);
  }
  if (drops.instanceColor) {
    drops.instanceColor.needsUpdate = true;
  }
  scene.add(drops);

  // ── Splash rings (InstancedMesh, 2 instances) ────────────────
  const ringGeo = trackGeometry(new THREE.RingGeometry(0.7, 1, 40));
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = trackMaterial(
    new THREE.MeshBasicMaterial({
      color: 0xe8f4ff,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const rings = new THREE.InstancedMesh(ringGeo, ringMat, 2);
  rings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  rings.frustumCulled = false;
  rings.visible = false;
  rings.count = 2;
  scene.add(rings);

  // ── Fuse spark ───────────────────────────────────────────────
  const fuseGeo = trackGeometry(new THREE.SphereGeometry(1, 12, 10));
  const fuseMat = trackMaterial(
    new THREE.MeshBasicMaterial({
      color: 0xfff0a8,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const fuseMesh = new THREE.Mesh(fuseGeo, fuseMat);
  fuseMesh.visible = false;
  fuseMesh.frustumCulled = false;
  scene.add(fuseMesh);

  // ── Shot flash ───────────────────────────────────────────────
  const flashGeo = trackGeometry(new THREE.SphereGeometry(1, 10, 8));
  const flashMat = trackMaterial(
    new THREE.MeshBasicMaterial({
      color: 0xffd37a,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const flash = new THREE.Mesh(flashGeo, flashMat);
  flash.visible = false;
  flash.frustumCulled = false;
  scene.add(flash);

  // ── Shot smoke (InstancedMesh) ───────────────────────────────
  const smokeCount = SMOKE_TABLE.length;
  const smokeGeo = trackGeometry(new THREE.SphereGeometry(1, 7, 6));
  const smokeMat = trackMaterial(
    new THREE.MeshBasicMaterial({
      color: 0xe8dcc8,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    }),
  );
  const smoke = new THREE.InstancedMesh(smokeGeo, smokeMat, smokeCount);
  smoke.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  smoke.frustumCulled = false;
  smoke.visible = false;
  smoke.count = smokeCount;
  scene.add(smoke);

  function hideSplash(): void {
    drops.visible = false;
    rings.visible = false;
  }

  function hideShot(): void {
    flash.visible = false;
    smoke.visible = false;
  }

  function hideFuse(): void {
    fuseMesh.visible = false;
  }

  function updateSplash(
    splash: { x: number; y: number; age: number },
    reducedMotion: boolean,
  ): void {
    const age = splash.age;
    if (age < 0 || age > 1.1) {
      hideSplash();
      return;
    }

    const c = splashCenter(splash.x, splash.y);
    const [wx, wz] = toWorld(c.x, c.y);

    if (reducedMotion) {
      // One ring and one soft glow that only fade.
      drops.visible = false;
      rings.visible = true;
      rings.count = 1;
      const fade = 1 - age / 1.1;
      ringMat.opacity = 0.75 * fade;
      dummy.position.set(wx, 0.03, wz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(0.75, 0.75, 0.75);
      dummy.updateMatrix();
      rings.setMatrixAt(0, dummy.matrix);
      rings.instanceMatrix.needsUpdate = true;
      return;
    }

    rings.visible = true;
    rings.count = 2;
    const ringFade = 1 - age / 1.1;
    ringMat.opacity = 0.85 * ringFade;
    for (let i = 0; i < 2; i += 1) {
      const delay = i * 0.12;
      const t = clamp((age - delay) / 0.95, 0, 1);
      const scale = 0.15 + easeOut(t) * (0.85 + i * 0.25);
      const y = 0.03 + i * 0.002;
      dummy.position.set(wx, y, wz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      rings.setMatrixAt(i, dummy.matrix);
    }
    rings.instanceMatrix.needsUpdate = true;

    drops.visible = true;
    dropMat.opacity = age < 0.85 ? 0.95 : 0.95 * (1 - (age - 0.85) / 0.25);
    const gravity = 5.2;
    for (let i = 0; i < dropCount; i += 1) {
      const d = DROP_TABLE[i];
      const t = age;
      const x = wx + d.ox + d.vx * t;
      const z = wz + d.oz + d.vz * t;
      const y = 0.04 + d.vy * t - 0.5 * gravity * t * t;
      const visibleY = Math.max(0.02, y);
      const life = clamp(1 - age / 1.1, 0, 1);
      const size = d.s * (0.7 + 0.3 * life);
      dummy.position.set(x, visibleY, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(size);
      dummy.updateMatrix();
      drops.setMatrixAt(i, dummy.matrix);
    }
    drops.instanceMatrix.needsUpdate = true;
  }

  function updateFuse(fuse: number, reducedMotion: boolean): void {
    if (fuse <= 0 || fuse > 1) {
      hideFuse();
      return;
    }
    const [wx, wz] = toWorld(800, 450);
    // About 20 to 30 rule units wide at the end => 0.2 to 0.3 world units diameter.
    const base = 0.1;
    const size = base + fuse * 0.2;
    const pulse = reducedMotion ? 1 : 1 + Math.sin(fuse * Math.PI * 6) * 0.08;
    const s = size * pulse;

    fuseMesh.visible = true;
    fuseMesh.position.set(wx, 0.3 + fuse * 0.1, wz);
    fuseMesh.scale.setScalar(s);
    fuseMat.opacity = 0.6 + fuse * 0.4;
  }

  function updateShot(
    shot: { x: number; y: number; dx: number; dy: number; age: number },
    reducedMotion: boolean,
  ): void {
    const age = shot.age;
    if (age < 0 || age > 0.5) {
      hideShot();
      return;
    }

    const [wx, wz] = toWorld(shot.x, shot.y);
    const [dxw, dzw] = [shot.dx, shot.dy];
    const len = Math.hypot(dxw, dzw) || 1;
    const ndx = dxw / len;
    const ndz = dzw / len;
    const px = -ndz;
    const pz = ndx;

    const isMiddle = Math.abs(shot.x - 800) < 200;
    // Middle shot: ~70-90 rule units wide (0.7-0.9 world). Boat shot a little smaller.
    const scaleMul = isMiddle ? 1 : 0.72;

    // Flash: 0.08s warm flash.
    if (age <= 0.08) {
      flash.visible = true;
      const t = age / 0.08;
      const flashSize = (0.22 + (1 - t) * 0.18) * scaleMul;
      flash.position.set(wx, 0.22, wz);
      flash.scale.setScalar(flashSize);
      flashMat.opacity = 0.95 * (1 - t * 0.6);
    } else {
      flash.visible = false;
    }

    if (reducedMotion) {
      // Soft glow that only fades.
      smoke.visible = false;
      if (age > 0.08) {
        flash.visible = true;
        const t = (age - 0.08) / 0.42;
        const s = 0.4 * scaleMul;
        flash.position.set(wx, 0.2, wz);
        flash.scale.setScalar(s);
        flashMat.opacity = 0.35 * (1 - t);
      }
      return;
    }

    // Smoke: drifts along dx,dy, spreads and fades within 0.5s.
    // Stays behind the ball so it does not hide it.
    smoke.visible = true;
    const t = clamp(age / 0.5, 0, 1);
    smokeMat.opacity = 0.42 * (1 - t) * (1 - t * 0.35);
    const behind = 0.18 * scaleMul;
    const baseX = wx - ndx * behind;
    const baseZ = wz - ndz * behind;

    for (let i = 0; i < smokeCount; i += 1) {
      const s = SMOKE_TABLE[i];
      const spread = 0.6 + t * 0.9;
      const along = s.along * (0.5 + t * 0.8) * scaleMul;
      const side = (s.side * spread + s.ox * 0.2) * scaleMul;
      const up = s.up * (0.4 + t * 0.7) * scaleMul;
      const x = baseX + ndx * along + px * side;
      const z = baseZ + ndz * along + pz * side;
      const y = 0.18 + up + s.oy * 0.1;
      const size = s.s * scaleMul * (0.7 + t * 0.9);
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(size);
      dummy.updateMatrix();
      smoke.setMatrixAt(i, dummy.matrix);
    }
    smoke.instanceMatrix.needsUpdate = true;
  }

  function update(moments: MomentsLike, reducedMotion: boolean): void {
    if (moments.splash) {
      updateSplash(moments.splash, reducedMotion);
    } else {
      hideSplash();
    }

    if (moments.shot) {
      updateShot(moments.shot, reducedMotion);
    } else {
      hideShot();
    }

    updateFuse(moments.fuse, reducedMotion);
  }

  function dispose(): void {
    // Geometries/materials are tracked by stage and disposed there.
  }

  hideSplash();
  hideShot();
  hideFuse();

  return { update, dispose };
}
