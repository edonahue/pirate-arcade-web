import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { halfWidth, type Sea } from "../core/constants";
import type { MatchState } from "../core/match";
import { toWorld } from "./camera";
import { joined, painted } from "../../treasure-cove/view/paint";
import { createFoamMaterial } from "./foam";
import { waveAt } from "./waves";

export interface Flotsam {
  resize(sea: Sea): void;
  update(state: MatchState, time: number): void;
  dispose(): void;
}

const FIRST_BARREL_ROOM = 40;
const MAX_TREASURES = 8;

const BARREL_REFERENCE_RADIUS = 80;
const BARREL_MID_RADIUS = 0.66;
const ROCK_COLOR = 0x39424e;
const TREASURE_LIFE_MAX = 6.0;
const TREASURE_BLINK_WINDOW = 1.5;

type Tracked = {
  geometries: Set<THREE.BufferGeometry>;
  materials: Set<THREE.Material>;
};

function prefersReducedMotion(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function trackGeometry<T extends THREE.BufferGeometry>(
  geometry: T,
  tracked: Tracked,
): T {
  tracked.geometries.add(geometry);
  return geometry;
}

function trackMaterial<T extends THREE.Material>(
  material: T,
  tracked: Tracked,
): T {
  tracked.materials.add(material);
  return material;
}

function buildBarrelGeometry(): THREE.BufferGeometry {
  const points: THREE.Vector2[] = [];
  const push = (radius: number, y: number): void => {
    points.push(new THREE.Vector2(radius, y));
  };

  // Bottom lid, recessed 0.04 inside the rim, then a round belly with three hoops.
  push(0, -0.8);
  push(0.48, -0.8);
  push(0.5, -0.76);
  // Stave end (radius 0.52), widening evenly to the middle (0.66).
  push(0.52, -0.74);
  push(0.535, -0.66);
  // Bottom hoop (near end): 0.09 wide, 0.025 proud.
  push(0.544, -0.615);
  push(0.569, -0.615);
  push(0.586, -0.525);
  push(0.561, -0.525);
  // Belly.
  push(0.6, -0.32);
  push(0.638, -0.12);
  // Middle hoop: 0.09 wide, 0.025 proud.
  push(0.652, -0.045);
  push(0.677, -0.045);
  push(0.677, 0.045);
  push(0.652, 0.045);
  // Belly.
  push(0.638, 0.12);
  push(0.6, 0.32);
  // Top hoop (near end).
  push(0.561, 0.525);
  push(0.586, 0.525);
  push(0.569, 0.615);
  push(0.544, 0.615);
  // Stave end.
  push(0.535, 0.66);
  push(0.52, 0.74);
  // Top lid, recessed 0.04 inside the rim.
  push(0.5, 0.76);
  push(0.48, 0.8);
  push(0, 0.8);

  const segments = 28;
  const lathe = new THREE.LatheGeometry(points, segments);
  const geo = lathe.index ? lathe.toNonIndexed() : lathe;
  geo.deleteAttribute("uv");

  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const color = new THREE.Color();

  const profileCount = points.length;
  const totalQuads = Math.min(
    (profileCount - 1) * segments,
    Math.floor(pos.count / 6),
  );

  for (let quad = 0; quad < totalQuads; quad += 1) {
    const row = quad % (profileCount - 1);
    const seg = Math.floor(quad / (profileCount - 1));
    const stave = Math.floor(seg / 2) % 14;
    const pair = seg % 2;

    const y0 = points[row].y;
    const y1 = points[row + 1].y;
    const midY = (y0 + y1) / 2;
    const r0 = points[row].x;
    const r1 = points[row + 1].x;
    const midR = (r0 + r1) / 2;

    const isLid = Math.abs(midY) > 0.78;
    const isRim = !isLid && Math.abs(midY) > 0.72 && midR < 0.56;
    const isHoop =
      !isLid &&
      !isRim &&
      ((midY >= -0.62 && midY <= -0.52) ||
        (midY >= -0.05 && midY <= 0.05) ||
        (midY >= 0.52 && midY <= 0.62));

    let hex = 0xa8652c;
    let factor = 1;

    if (isHoop) {
      hex = 0x565c66;
      factor = 1 + ((stave % 3) - 1) * 0.02;
    } else if (isLid) {
      hex = 0xc98d4e;
      // A few plank lines across the lid.
      factor = stave % 5 === 0 && pair === 0 ? 0.84 : 1;
    } else if (isRim) {
      hex = 0x8a5a32;
      factor = 1 + ((stave % 3) - 1) * 0.02;
    } else {
      hex = stave % 2 === 0 ? 0xa8652c : 0x8f5222;
      // Small difference from stave to stave, and a thin darker line between staves.
      const staveVar = (((stave * 3) % 5) - 2) * 0.012;
      const seam = pair === 0 ? 0.8 : 1;
      factor = (1 + staveVar) * seam;
    }

    color.setHex(hex);
    const r = color.r * factor;
    const g = color.g * factor;
    const b = color.b * factor;

    const base = quad * 6;
    for (let v = 0; v < 6; v += 1) {
      const vi = base + v;
      colors[vi * 3] = r;
      colors[vi * 3 + 1] = g;
      colors[vi * 3 + 2] = b;
    }
  }

  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

function buildRingGeometry(
  inner: number,
  outer: number,
  segments: number,
  outward: number,
): THREE.BufferGeometry {
  const geo = new THREE.RingGeometry(inner, outer, segments, outward);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const ring = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i += 1) {
    const r = Math.hypot(pos.getX(i), pos.getZ(i));
    ring[i] = Math.min(1, Math.max(0, (r - inner) / (outer - inner)));
  }
  geo.setAttribute("ring", new THREE.Float32BufferAttribute(ring, 1));
  return geo;
}

function joinFoam(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const merged = mergeGeometries(parts, false);
  for (const part of parts) {
    part.dispose();
  }
  if (merged === null) {
    throw new Error("joinFoam: mergeGeometries returned null");
  }
  return merged;
}

function buildChestGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const wood = 0x7a4a24;
  const darkWood = 0x5a3218;
  const gold = 0xffcc44;
  const gold2 = 0xd4a21a;

  const base = new THREE.BoxGeometry(0.34, 0.18, 0.24);
  base.translate(0, 0.09, 0);
  parts.push(painted(base, (y) => (y > 0.14 ? darkWood : wood), 0.08, 1));

  const goldBlock = new THREE.BoxGeometry(0.26, 0.1, 0.17);
  goldBlock.translate(0, 0.16, 0);
  parts.push(
    painted(goldBlock, (_y, tri) => (tri % 2 === 0 ? gold : gold2), 0.1, 2),
  );

  const lid = new THREE.BoxGeometry(0.34, 0.06, 0.24);
  lid.translate(0, 0.03, 0.12);
  lid.rotateX(-Math.PI * 0.55);
  lid.translate(0, 0.18, -0.12);
  parts.push(painted(lid, wood, 0.08, 3));

  const latch = new THREE.BoxGeometry(0.04, 0.05, 0.02);
  latch.translate(0, 0.1, 0.125);
  parts.push(painted(latch, 0xc8a040, 0.05, 4));

  return joined(parts);
}

function buildTreasureRingGeometry(): THREE.BufferGeometry {
  const geo = new THREE.RingGeometry(0.28, 0.36, 28);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function buildRocks(sea: Sea): {
  rocks: THREE.BufferGeometry;
  foam: THREE.BufferGeometry;
} {
  const parts: THREE.BufferGeometry[] = [];
  const foamParts: THREE.BufferGeometry[] = [];

  const groups: Array<{
    rulesY: number;
    side: -1 | 1;
    count: number;
    zBias: number;
  }> = [
    { rulesY: 0, side: -1, count: 3, zBias: 0.15 },
    { rulesY: 0, side: 1, count: 3, zBias: 0.15 },
    { rulesY: -90, side: -1, count: 2, zBias: -0.9 },
    { rulesY: -90, side: 1, count: 2, zBias: -0.9 },
  ];

  let rockIndex = 0;
  for (const g of groups) {
    for (let i = 0; i < g.count; i += 1) {
      const heightTarget = 1.2 + ((rockIndex * 17) % 18) * 0.1;
      const sx = 0.95 + ((rockIndex * 13) % 10) * 0.06;
      const sy = heightTarget / 1.44;
      const sz = 0.9 + ((rockIndex * 19) % 10) * 0.06;
      const baseScale = 0.95 + ((rockIndex * 37) % 10) * 0.06;

      const geo = new THREE.DodecahedronGeometry(baseScale * 0.72, 0);
      geo.scale(sx, sy, sz);
      geo.rotateX(((rockIndex * 29) % 10) * 0.12);
      geo.rotateY(((rockIndex * 31) % 10) * 0.63);
      geo.rotateZ(((rockIndex * 11) % 10) * 0.08);
      geo.computeBoundingBox();
      const box = geo.boundingBox;
      const minY = box ? box.min.y : -1;
      geo.translate(0, -minY - 0.05, 0);

      geo.computeBoundingBox();
      const sized = geo.boundingBox;
      const radius = sized
        ? Math.max(
            (sized.max.x - sized.min.x) / 2,
            (sized.max.z - sized.min.z) / 2,
          )
        : baseScale;

      const rulesY = g.rulesY + (i - (g.count - 1) / 2) * 80;
      const clampedY = Math.max(0, rulesY);
      const hw = halfWidth(sea, clampedY) / 100;
      const minX = hw + radius + 0.5;
      const extra = 0.35 + ((rockIndex * 23) % 10) * 0.1;
      const wx = g.side * (minX + extra);
      const [, wz0] = toWorld(sea, sea.width / 2, rulesY);
      const wz = wz0 + g.zBias + (i === 1 ? 0.3 : -0.12);

      geo.translate(wx, 0, wz);
      parts.push(painted(geo, ROCK_COLOR, 0.18, rockIndex * 7 + 3));

      const foam = buildRingGeometry(radius * 0.5, radius * 1.5, 40, 5);
      foam.translate(wx, 0, wz);
      foamParts.push(foam);

      rockIndex += 1;
    }
  }

  return { rocks: joined(parts), foam: joinFoam(foamParts) };
}

export function createFlotsam(scene: THREE.Scene): Flotsam {
  const tracked: Tracked = {
    geometries: new Set<THREE.BufferGeometry>(),
    materials: new Set<THREE.Material>(),
  };

  const barrelGeometry = trackGeometry(buildBarrelGeometry(), tracked);
  const barrelMaterial = trackMaterial(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.82,
      metalness: 0.08,
      emissive: 0x2a1608,
      emissiveIntensity: 0.35,
    }),
    tracked,
  );
  let barrelRoom = FIRST_BARREL_ROOM;
  let barrels = new THREE.InstancedMesh(
    barrelGeometry,
    barrelMaterial,
    barrelRoom,
  );
  barrels.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  barrels.count = 0;
  barrels.frustumCulled = false;
  scene.add(barrels);

  const foamMaterial = trackMaterial(createFoamMaterial(), tracked);
  const barrelFoamGeometry = trackGeometry(
    buildRingGeometry(0.45, 1.35, 32, 4),
    tracked,
  );
  let barrelFoam = new THREE.InstancedMesh(
    barrelFoamGeometry,
    foamMaterial,
    barrelRoom,
  );
  barrelFoam.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  barrelFoam.count = 0;
  barrelFoam.frustumCulled = false;
  scene.add(barrelFoam);

  const chestGeometry = trackGeometry(buildChestGeometry(), tracked);
  const treasureRingGeometry = trackGeometry(
    buildTreasureRingGeometry(),
    tracked,
  );
  const treasureRingMaterial = trackMaterial(
    new THREE.MeshBasicMaterial({
      color: 0xd4a21a,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
    tracked,
  );

  type TreasureSlot = {
    group: THREE.Group;
    chest: THREE.Mesh;
    ring: THREE.Mesh;
    material: THREE.MeshStandardMaterial;
  };
  const treasureSlots: TreasureSlot[] = [];
  for (let i = 0; i < MAX_TREASURES; i += 1) {
    const group = new THREE.Group();
    group.visible = false;
    const material = trackMaterial(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.6,
        metalness: 0.3,
        emissive: 0x6a4a10,
        emissiveIntensity: 0.5,
      }),
      tracked,
    );
    const chest = new THREE.Mesh(chestGeometry, material);
    chest.castShadow = false;
    chest.receiveShadow = false;
    group.add(chest);
    const ring = new THREE.Mesh(treasureRingGeometry, treasureRingMaterial);
    ring.position.y = 0.02;
    group.add(ring);
    scene.add(group);
    treasureSlots.push({ group, chest, ring, material });
  }

  let rockMesh: THREE.Mesh | null = null;
  let rockFoamMesh: THREE.Mesh | null = null;
  let rockMaterial: THREE.MeshStandardMaterial | null = null;
  let rockGeometry: THREE.BufferGeometry | null = null;
  let rockFoamGeometry: THREE.BufferGeometry | null = null;
  let rockSeaName: string | null = null;

  const dummy = new THREE.Object3D();
  const qLay = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 0, 1),
    Math.PI / 2,
  );
  const qRoll = new THREE.Quaternion();
  const qTilt = new THREE.Quaternion();
  const rollAxis = new THREE.Vector3(1, 0, 0);
  const tiltAxis = new THREE.Vector3(0, 0, 1);

  let motionReduced = prefersReducedMotion();
  const motionQuery =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
  const onMotionChange = (event: MediaQueryListEvent): void => {
    motionReduced = event.matches;
  };
  if (motionQuery) {
    if (typeof motionQuery.addEventListener === "function") {
      motionQuery.addEventListener("change", onMotionChange);
    } else if (typeof motionQuery.addListener === "function") {
      motionQuery.addListener(onMotionChange);
    }
  }

  function disposeRocks(): void {
    if (rockMesh) {
      scene.remove(rockMesh);
      rockMesh = null;
    }
    if (rockFoamMesh) {
      scene.remove(rockFoamMesh);
      rockFoamMesh = null;
    }
    if (rockGeometry) {
      rockGeometry.dispose();
      rockGeometry = null;
    }
    if (rockFoamGeometry) {
      rockFoamGeometry.dispose();
      rockFoamGeometry = null;
    }
    if (rockMaterial) {
      rockMaterial.dispose();
      rockMaterial = null;
    }
  }

  function resize(sea: Sea): void {
    if (rockSeaName === sea.name && rockMesh) {
      return;
    }
    disposeRocks();
    const built = buildRocks(sea);
    rockGeometry = built.rocks;
    rockFoamGeometry = built.foam;
    rockMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.95,
      metalness: 0.02,
      flatShading: true,
    });
    rockMesh = new THREE.Mesh(rockGeometry, rockMaterial);
    rockMesh.castShadow = false;
    rockMesh.receiveShadow = false;
    scene.add(rockMesh);
    rockFoamMesh = new THREE.Mesh(rockFoamGeometry, foamMaterial);
    rockFoamMesh.castShadow = false;
    rockFoamMesh.receiveShadow = false;
    scene.add(rockFoamMesh);
    rockSeaName = sea.name;
  }

  function update(state: MatchState, time: number): void {
    const sea = state.sea;
    resize(sea);

    const t = motionReduced ? 3 : time;
    foamMaterial.uniforms.uTime.value = t;

    // Barrels
    const barrelCount = state.barrels.length;
    if (barrelCount > barrelRoom) {
      const nextRoom = barrelCount * 2;
      scene.remove(barrels);
      barrels.dispose();
      barrels = new THREE.InstancedMesh(
        barrelGeometry,
        barrelMaterial,
        nextRoom,
      );
      barrels.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      barrels.count = 0;
      barrels.frustumCulled = false;
      scene.add(barrels);

      scene.remove(barrelFoam);
      barrelFoam.dispose();
      barrelFoam = new THREE.InstancedMesh(
        barrelFoamGeometry,
        foamMaterial,
        nextRoom,
      );
      barrelFoam.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      barrelFoam.count = 0;
      barrelFoam.frustumCulled = false;
      scene.add(barrelFoam);
      barrelRoom = nextRoom;
    }
    barrels.count = barrelCount;
    barrelFoam.count = barrelCount;
    for (let i = 0; i < barrelCount; i += 1) {
      const b = state.barrels[i];
      const [wx, wz] = toWorld(sea, b.x, b.y);
      const scale = b.radius / BARREL_REFERENCE_RADIUS;
      const waterY = waveAt(wx, wz, t);
      const sink = BARREL_MID_RADIUS * scale * (1 / 3);
      const y = waterY + BARREL_MID_RADIUS * scale - sink;

      const roll = THREE.MathUtils.degToRad(b.rotation);
      qRoll.setFromAxisAngle(rollAxis, roll);
      const nod = motionReduced ? 0 : Math.sin(t * 1.4 + i * 0.7) * 0.06;
      qTilt.setFromAxisAngle(tiltAxis, nod);
      dummy.position.set(wx, y, wz);
      dummy.quaternion.copy(qTilt).multiply(qRoll).multiply(qLay);
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      barrels.setMatrixAt(i, dummy.matrix);

      // Foam ring round each barrel.
      const foamScale =
        scale * (1 + (motionReduced ? 0 : 0.06 * Math.sin(t * 1.2 + i * 1.3)));
      dummy.position.set(wx, waterY + 0.015, wz);
      dummy.quaternion.identity();
      dummy.scale.set(foamScale, 1, foamScale);
      dummy.updateMatrix();
      barrelFoam.setMatrixAt(i, dummy.matrix);
    }
    barrels.instanceMatrix.needsUpdate = true;
    barrelFoam.instanceMatrix.needsUpdate = true;

    // Treasures
    for (let i = 0; i < treasureSlots.length; i += 1) {
      const slot = treasureSlots[i];
      const tr = i < state.treasures.length ? state.treasures[i] : null;
      if (!tr || tr.collected) {
        slot.group.visible = false;
        continue;
      }
      const [wx, wz] = toWorld(sea, tr.x, tr.y);
      const bob = motionReduced ? 0 : Math.sin(tr.bobOffset) * 0.08;
      const waterY = waveAt(wx, wz, t);
      const y = waterY + 0.1 + bob;
      slot.group.position.set(wx, y, wz);
      slot.group.rotation.y = motionReduced ? 0 : t * 0.8 + i * 0.4;
      slot.group.visible = true;

      const blink =
        tr.life <= TREASURE_BLINK_WINDOW && Math.floor(time * 8) % 2 === 0;
      const show = tr.life > TREASURE_BLINK_WINDOW ? true : blink;
      slot.chest.visible = show;
      slot.ring.visible = true;
      slot.ring.position.y = -y + 0.02 + waterY;
    }
  }

  function dispose(): void {
    if (motionQuery) {
      if (typeof motionQuery.removeEventListener === "function") {
        motionQuery.removeEventListener("change", onMotionChange);
      } else if (typeof motionQuery.removeListener === "function") {
        motionQuery.removeListener(onMotionChange);
      }
    }
    disposeRocks();
    scene.remove(barrels);
    barrels.dispose();
    scene.remove(barrelFoam);
    barrelFoam.dispose();
    for (const slot of treasureSlots) {
      scene.remove(slot.group);
    }
    for (const geometry of tracked.geometries) {
      geometry.dispose();
    }
    for (const material of tracked.materials) {
      material.dispose();
    }
  }

  return { resize, update, dispose };
}
