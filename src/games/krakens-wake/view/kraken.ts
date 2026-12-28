import * as THREE from "three";
import type { Sea } from "../core/constants";
import type { KrakenBoss } from "../core/kraken";
import { toWorld } from "./camera";
import { waveAt } from "./waves";

export interface KrakenView {
  update(boss: KrakenBoss | null, sea: Sea, time: number, dt: number): void;
  hit(): void;
  dispose(): void;
}

const ARM_COUNT = 8;
const RINGS = 28;
const RADIAL = 8;
const SUCKERS_PER_ROW = 10;
const SUCKERS_PER_ARM = SUCKERS_PER_ROW * 2;
const TOTAL_SUCKERS = ARM_COUNT * SUCKERS_PER_ARM;

const HEAD_COLOR = 0x74301c;
const HEAD_EMISSIVE = 0x1c0603;
const SUCKER_COLOR = 0xe0a07a;
const EYE_AMBER = new THREE.Color(1.5, 0.52, 0.03);
const EYE_AMBER_HOT = new THREE.Color(2.3, 0.66, 0.03);
const EYE_SCALE_BASE = 1;
const EYE_SCALE_TELEGRAPH = 1.7;

const ARM_LENGTHS = [3.0, 3.4, 3.2, 3.6, 3.1, 3.5, 3.3, 3.4];

function prefersReducedMotion(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

type ArmState = {
  geometry: THREE.BufferGeometry;
  mesh: THREE.Mesh;
  phaseOffset: number;
  length: number;
  baseAngle: number;
  side: THREE.Vector3;
  out: THREE.Vector3;
};

function buildHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1.05, 28, 20);
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const base = new THREE.Color(HEAD_COLOR);
  const light = new THREE.Color(0xa45a3a);
  const belly = new THREE.Color(0xb86a4a);

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    // Stretch to 1.5 in height, and reach deeper under water.
    let ny = y < 0 ? y * 2.2 : y * 1.5;

    // Taper toward top: narrower there.
    const topT = smoothstep(0.2, 1.6, ny);
    const taper = 1 - topT * 0.28;
    let nx = x * taper;
    let nz = z * taper;

    // Lean back at the top (away from player, -z).
    const lean = topT * topT * 0.55;
    nz -= lean;

    // Small bumps by moving the points (deterministic).
    const bump =
      Math.sin(x * 5.3 + y * 3.7) * 0.03 +
      Math.cos(z * 6.1 - y * 4.2) * 0.025 +
      Math.sin((x + z) * 4.4 + y * 2.1) * 0.02;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx += (nx / len) * bump;
    ny += (ny / len) * bump * 0.5;
    nz += (nz / len) * bump;

    // Cut the lower edge straight and keep it deep under water.
    if (ny < -2.3) {
      ny = -2.3;
      nx = x * taper;
      nz = z * taper - lean;
    }

    pos.setXYZ(i, nx, ny, nz);

    // Lighter, spotted skin toward the bottom by vertex colours.
    const bottomT = 1 - smoothstep(-1.6, 0.6, ny);
    const spot =
      0.5 +
      0.5 *
        Math.sin(x * 7.0 + z * 5.0 + y * 2.0) *
        Math.cos(z * 6.0 - x * 3.0 + 0.7);
    const spotMask = smoothstep(0.62, 0.82, spot) * bottomT;
    const c = base.clone().lerp(belly, bottomT * 0.55);
    c.lerp(light, spotMask * 0.55);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }

  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function makeArmGeometry(): THREE.BufferGeometry {
  const vertexCount = RINGS * RADIAL + 1;
  const positions = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices: number[] = [];

  for (let ring = 0; ring < RINGS; ring += 1) {
    const v = ring / (RINGS - 1);
    for (let r = 0; r < RADIAL; r += 1) {
      const idx = (ring * RADIAL + r) * 2;
      uvs[idx] = r / RADIAL;
      uvs[idx + 1] = v;
    }
  }
  // Cap center uv.
  const capUv = RINGS * RADIAL * 2;
  uvs[capUv] = 0.5;
  uvs[capUv + 1] = 0;

  for (let ring = 0; ring < RINGS - 1; ring += 1) {
    for (let r = 0; r < RADIAL; r += 1) {
      const a = ring * RADIAL + r;
      const b = ring * RADIAL + ((r + 1) % RADIAL);
      const c = (ring + 1) * RADIAL + r;
      const d = (ring + 1) * RADIAL + ((r + 1) % RADIAL);
      indices.push(a, b, c, b, d, c);
    }
  }

  // Close the thick root end with a cap.
  const capCenter = RINGS * RADIAL;
  for (let r = 0; r < RADIAL; r += 1) {
    const cur = r;
    const next = (r + 1) % RADIAL;
    indices.push(capCenter, next, cur);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function ringRadius(t: number): number {
  // .26 thick at the root and pointed at the end.
  const base = 0.26;
  const tip = 0.02;
  return lerp(base, tip, Math.pow(t, 1.15));
}

function computeArmPoints(
  arm: ArmState,
  time: number,
  reducedMotion: boolean,
  phase: string,
  telegraphT: number,
  lungeT: number,
  recoveryT: number,
  sinkT: number,
  gone: boolean,
): { centers: THREE.Vector3[]; tangents: THREE.Vector3[] } {
  const centers: THREE.Vector3[] = [];
  const tangents: THREE.Vector3[] = [];
  const a = arm.baseAngle;
  const out = arm.out;
  const side = arm.side;

  // Base: 1.4 from middle under water.
  let px = out.x * 1.4;
  let py = -1.1;
  let pz = out.z * 1.4;

  // Initial direction: outward and upward.
  let dx = out.x * 0.45;
  let dy = 0.85;
  let dz = out.z * 0.45;
  let inv = 1 / Math.hypot(dx, dy, dz);
  dx *= inv;
  dy *= inv;
  dz *= inv;

  const stepLen = arm.length / (RINGS - 1);
  const swayBase = reducedMotion ? 0 : 1;

  for (let i = 0; i < RINGS; i += 1) {
    const t = i / (RINGS - 1);

    // Pose targets.
    let lift = 0;
    let outward = 0;
    let curl = 0;
    let forward = 0;

    // Rise out of water, bend outward and curl at the tip.
    lift += smoothstep(0.0, 0.25, t) * 0.9 - smoothstep(0.55, 1.0, t) * 0.35;
    outward += smoothstep(0.1, 0.7, t) * 0.9;
    curl += smoothstep(0.65, 1.0, t) * 1.4;

    // Swaying slowly, each in its own time.
    const sway =
      swayBase *
      (Math.sin(time * 1.2 + arm.phaseOffset + t * 2.2) * 0.18 +
        Math.sin(time * 0.8 + arm.phaseOffset * 1.7 + t * 1.3) * 0.1);

    if (phase === "entering") {
      // still rising, keep them gathered a bit
      lift -= 0.15 * (1 - t);
      outward -= 0.1;
    } else if (phase === "positioning") {
      // only arms look out (lower body) - arms reach up/out a bit
      lift += 0.15;
      outward += 0.1;
    } else if (phase === "telegraph") {
      // arms draw back and rise
      const p = smoothstep(0, 0.08, telegraphT);
      lift += 0.35 * p;
      outward -= 0.25 * p;
      curl -= 0.35 * p;
    } else if (phase === "lunge") {
      // arms thrown forward
      forward += 0.9 * smoothstep(0.0, 0.35, t);
      lift -= 0.1;
      curl -= 0.25;
    } else if (phase === "recovery") {
      // slack
      lift -= 0.25 * (1 - t * 0.5);
      outward -= 0.15;
      curl += 0.1;
    }

    if (gone) {
      // sinks with the arms up
      lift += 0.8 * (1 - t * 0.4);
      outward -= 0.2;
      curl -= 0.3;
    }

    // Build a desired local direction from base pose.
    // Forward in world is +z (toward player), outward is arm.out.
    const wantX = out.x * (0.35 + outward * 0.8) + side.x * sway * 0.4;
    const wantY = 0.35 + lift * 0.9 - curl * 0.45;
    const wantZ =
      out.z * (0.35 + outward * 0.8) + side.z * sway * 0.4 + forward * 0.9;

    // Blend current direction with desired direction for smooth curve.
    const blend = 0.18 + t * 0.08;
    dx = dx + (wantX - dx) * blend;
    dy = dy + (wantY - dy) * blend;
    dz = dz + (wantZ - dz) * blend;
    inv = 1 / (Math.hypot(dx, dy, dz) || 1);
    dx *= inv;
    dy *= inv;
    dz *= inv;

    centers.push(new THREE.Vector3(px, py, pz));
    tangents.push(new THREE.Vector3(dx, dy, dz));

    px += dx * stepLen;
    py += dy * stepLen;
    pz += dz * stepLen;
  }

  return { centers, tangents };
}

function fillArmGeometry(
  arm: ArmState,
  time: number,
  reducedMotion: boolean,
  phase: string,
  telegraphT: number,
  lungeT: number,
  recoveryT: number,
  sinkT: number,
  gone: boolean,
): { centers: THREE.Vector3[]; tangents: THREE.Vector3[] } {
  const { centers, tangents } = computeArmPoints(
    arm,
    time,
    reducedMotion,
    phase,
    telegraphT,
    lungeT,
    recoveryT,
    sinkT,
    gone,
  );
  const pos = arm.geometry.getAttribute("position") as THREE.BufferAttribute;
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < RINGS; i += 1) {
    const t = i / (RINGS - 1);
    const center = centers[i];
    const tan = tangents[i];

    // Build frame.
    let normal = new THREE.Vector3().crossVectors(tan, up);
    if (normal.lengthSq() < 0.0001) {
      normal = new THREE.Vector3(1, 0, 0);
    } else {
      normal.normalize();
    }
    const binormal = new THREE.Vector3().crossVectors(tan, normal).normalize();

    const radius = ringRadius(t);
    for (let r = 0; r < RADIAL; r += 1) {
      const ang = (r / RADIAL) * Math.PI * 2;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      const x = center.x + (normal.x * cos + binormal.x * sin) * radius;
      const y = center.y + (normal.y * cos + binormal.y * sin) * radius;
      const z = center.z + (normal.z * cos + binormal.z * sin) * radius;
      pos.setXYZ(i * RADIAL + r, x, y, z);
    }
  }

  // Cap center at the thick root end.
  const root = centers[0];
  pos.setXYZ(RINGS * RADIAL, root.x, root.y, root.z);

  pos.needsUpdate = true;
  arm.geometry.computeVertexNormals();
  return { centers, tangents };
}

export function createKraken(scene: THREE.Scene): KrakenView {
  const group = new THREE.Group();
  group.visible = false;
  scene.add(group);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    geometries.push(geo);
    return geo;
  };
  const trackMat = <T extends THREE.Material>(mat: T): T => {
    materials.push(mat);
    return mat;
  };

  // Body group moves up/down for dive/rise.
  const body = new THREE.Group();
  group.add(body);

  // Head
  const headGeo = trackGeo(buildHeadGeometry());
  const headMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.58,
      metalness: 0.05,
      emissive: new THREE.Color(HEAD_EMISSIVE),
      emissiveIntensity: 1.0,
    }),
  );
  // Apply base color tint via vertex colors already; set material color white
  // so vertex colors show through as-is.
  headMat.color.setRGB(1, 1, 1);
  const headMesh = new THREE.Mesh(headGeo, headMat);
  body.add(headMesh);

  // Eyes
  const eyeGeo = trackGeo(new THREE.SphereGeometry(0.2, 16, 12));
  const makeEyeMat = (): THREE.MeshBasicMaterial =>
    trackMat(
      new THREE.MeshBasicMaterial({
        color: EYE_AMBER.clone(),
        toneMapped: false,
      }),
    );
  const leftEyeMat = makeEyeMat();
  const rightEyeMat = makeEyeMat();
  const leftEye = new THREE.Mesh(eyeGeo, leftEyeMat);
  const rightEye = new THREE.Mesh(eyeGeo, rightEyeMat);
  // width 0.40 (x diameter 0.4) height 0.28 (y diameter 0.4*0.7)
  const eyeScaleBase = new THREE.Vector3(1.0, 0.7, 0.35);
  leftEye.scale.copy(eyeScaleBase);
  rightEye.scale.copy(eyeScaleBase);
  leftEye.position.set(-0.49, 0.7, 0.95);
  rightEye.position.set(0.49, 0.7, 0.95);
  body.add(leftEye);
  body.add(rightEye);

  // Slits
  const slitGeo = trackGeo(new THREE.BoxGeometry(0.035, 0.18, 0.06));
  const slitMat = trackMat(
    new THREE.MeshBasicMaterial({ color: 0x050302, toneMapped: false }),
  );
  const leftSlit = new THREE.Mesh(slitGeo, slitMat);
  const rightSlit = new THREE.Mesh(slitGeo, slitMat);
  leftSlit.position.set(-0.49, 0.7, 1.04);
  rightSlit.position.set(0.49, 0.7, 1.04);
  body.add(leftSlit);
  body.add(rightSlit);

  // Brows: heavy skin above eyes, sloping down toward middle (scowl).
  const browGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.14, 0.22));
  const browMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x5a2416,
      roughness: 0.7,
      metalness: 0.05,
      emissive: new THREE.Color(0x120402),
      emissiveIntensity: 1.0,
    }),
  );
  const leftBrow = new THREE.Mesh(browGeo, browMat);
  const rightBrow = new THREE.Mesh(browGeo, browMat);
  leftBrow.position.set(-0.46, 0.94, 0.94);
  rightBrow.position.set(0.46, 0.94, 0.94);
  // Sloping down toward the middle: inner end lower.
  leftBrow.rotation.z = -0.28;
  rightBrow.rotation.z = 0.28;
  leftBrow.rotation.x = 0.18;
  rightBrow.rotation.x = 0.18;
  body.add(leftBrow);
  body.add(rightBrow);

  // Arms
  const armMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: HEAD_COLOR,
      roughness: 0.65,
      metalness: 0.04,
      emissive: new THREE.Color(HEAD_EMISSIVE),
      emissiveIntensity: 0.8,
    }),
  );

  const arms: ArmState[] = [];
  for (let i = 0; i < ARM_COUNT; i += 1) {
    const baseAngle = (i / ARM_COUNT) * Math.PI * 2 + Math.PI / 8;
    // outward direction in xz
    const out = new THREE.Vector3(Math.cos(baseAngle), 0, Math.sin(baseAngle));
    // side direction (tangent around circle)
    const side = new THREE.Vector3(
      -Math.sin(baseAngle),
      0,
      Math.cos(baseAngle),
    );
    const geometry = trackGeo(makeArmGeometry());
    const mesh = new THREE.Mesh(geometry, armMat);
    mesh.frustumCulled = false;
    body.add(mesh);
    arms.push({
      geometry,
      mesh,
      phaseOffset: i * 1.37,
      length: ARM_LENGTHS[i % ARM_LENGTHS.length] * 1.15,
      baseAngle,
      side,
      out,
    });
  }

  // Suckers: one InstancedMesh for all.
  const suckerGeo = trackGeo(new THREE.SphereGeometry(0.055, 7, 6));
  const suckerMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: SUCKER_COLOR,
      roughness: 0.75,
      metalness: 0.02,
      emissive: new THREE.Color(0x2a1208),
      emissiveIntensity: 0.4,
    }),
  );
  const suckers = new THREE.InstancedMesh(suckerGeo, suckerMat, TOTAL_SUCKERS);
  suckers.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  suckers.frustumCulled = false;
  suckers.count = TOTAL_SUCKERS;
  body.add(suckers);

  const dummy = new THREE.Object3D();
  const up = new THREE.Vector3(0, 1, 0);
  const tmpNormal = new THREE.Vector3();
  const tmpBinormal = new THREE.Vector3();

  let hitFlash = 0;
  let sinkTime = 0;
  let lastSeenBoss: KrakenBoss | null = null;
  let lastSea: Sea | null = null;
  let gone = false;
  let wasPresent = false;

  function setEyeColor(color: THREE.Color): void {
    leftEyeMat.color.copy(color);
    rightEyeMat.color.copy(color);
  }

  function setEyeScale(s: number, yScale: number): void {
    leftEye.scale.set(
      eyeScaleBase.x * s,
      eyeScaleBase.y * s * yScale,
      eyeScaleBase.z * s,
    );
    rightEye.scale.set(
      eyeScaleBase.x * s,
      eyeScaleBase.y * s * yScale,
      eyeScaleBase.z * s,
    );
    // Slits follow.
    leftSlit.scale.set(s, s * yScale, 1);
    rightSlit.scale.set(s, s * yScale, 1);
  }

  function resetPose(): void {
    setEyeColor(EYE_AMBER);
    setEyeScale(EYE_SCALE_BASE, 1);
    leftEye.position.set(-0.49, 0.7, 0.95);
    rightEye.position.set(0.49, 0.7, 0.95);
    leftSlit.position.set(-0.49, 0.7, 1.04);
    rightSlit.position.set(0.49, 0.7, 1.04);
    leftBrow.position.set(-0.46, 0.94, 0.94);
    rightBrow.position.set(0.46, 0.94, 0.94);
    headMat.emissive.setHex(HEAD_EMISSIVE);
    headMat.emissiveIntensity = 1.0;
    body.position.y = 0;
    body.rotation.x = 0;
  }

  function placeSuckers(
    arm: ArmState,
    armIndex: number,
    centers: THREE.Vector3[],
    tangents: THREE.Vector3[],
  ): void {
    // First suckers begin where the arm leaves the water (local y ~ 0).
    let startT = 0.18;
    for (let i = 0; i < RINGS - 1; i += 1) {
      const y0 = centers[i].y;
      const y1 = centers[i + 1].y;
      if (y0 <= 0 && y1 >= 0) {
        const f = y1 === y0 ? 0 : clamp((0 - y0) / (y1 - y0), 0, 1);
        startT = clamp((i + f) / (RINGS - 1), 0.05, 0.82);
        break;
      }
    }

    for (let row = 0; row < 2; row += 1) {
      const rowSide = row === 0 ? -1 : 1;
      for (let j = 0; j < SUCKERS_PER_ROW; j += 1) {
        const p = j / (SUCKERS_PER_ROW - 1);
        const t = startT + p * (0.86 - startT);
        const ringF = t * (RINGS - 1);
        const i0 = Math.floor(ringF);
        const i1 = Math.min(RINGS - 1, i0 + 1);
        const f = ringF - i0;
        const c = centers[i0].clone().lerp(centers[i1], f);
        const tan = tangents[i0].clone().lerp(tangents[i1], f).normalize();

        tmpNormal.crossVectors(tan, up);
        if (tmpNormal.lengthSq() < 0.0001) {
          tmpNormal.set(1, 0, 0);
        } else {
          tmpNormal.normalize();
        }
        tmpBinormal.crossVectors(tan, tmpNormal).normalize();

        // "Inside" = toward center of kraken. Approximate by direction opposite to arm.out
        // but more accurately the inward radial at this point is -out projected flat.
        // Also mix a bit of -out for the two rows around the inner side.
        const inward = arm.out.clone().multiplyScalar(-1);
        // place around inner side: combine inward and a bit of side
        const sideOffset = rowSide * 0.35;
        const dir = inward
          .clone()
          .multiplyScalar(0.9)
          .add(arm.side.clone().multiplyScalar(sideOffset))
          .normalize();

        // Project dir onto the ring's normal/binormal plane for placement.
        const dn = dir.dot(tmpNormal);
        const db = dir.dot(tmpBinormal);
        const dLen = Math.hypot(dn, db) || 1;
        const rn = dn / dLen;
        const rb = db / dLen;

        const radius = ringRadius(t) + 0.03;
        const suckerScale = lerp(1.15, 0.5, p);
        dummy.position.set(
          c.x + (tmpNormal.x * rn + tmpBinormal.x * rb) * radius,
          c.y + (tmpNormal.y * rn + tmpBinormal.y * rb) * radius,
          c.z + (tmpNormal.z * rn + tmpBinormal.z * rb) * radius,
        );
        dummy.scale.set(suckerScale, suckerScale, suckerScale);
        dummy.lookAt(
          dummy.position.x + dir.x,
          dummy.position.y + dir.y,
          dummy.position.z + dir.z,
        );
        dummy.updateMatrix();
        const idx = armIndex * SUCKERS_PER_ARM + row * SUCKERS_PER_ROW + j;
        suckers.setMatrixAt(idx, dummy.matrix);
      }
    }
  }

  function update(
    boss: KrakenBoss | null,
    sea: Sea,
    time: number,
    dt: number,
  ): void {
    const reducedMotion = prefersReducedMotion();
    const step = Number.isFinite(dt) ? Math.max(0, Math.min(0.1, dt)) : 0;
    const t = Number.isFinite(time) ? time : 0;

    if (boss) {
      wasPresent = true;
      gone = false;
      sinkTime = 0;
      lastSeenBoss = boss;
      lastSea = sea;
      group.visible = true;
      hitFlash = Math.max(0, hitFlash - step);

      const [wx, wz] = toWorld(sea, boss.x, boss.y);
      const waterY = waveAt(wx, wz, reducedMotion ? 3 : t);
      group.position.set(wx, waterY, wz);
      group.rotation.y = 0; // faces +z (toward player)

      // Default pose
      resetPose();

      const phase = boss.phase;
      const phaseT = boss.phaseT;

      // Entering: rises from 2 below the water to its place in the phase's first 1.4 seconds
      if (phase === "entering") {
        const p = clamp(phaseT / 1.4, 0, 1);
        const ease = 1 - (1 - p) * (1 - p);
        body.position.y = lerp(-2.0, 0, ease);
      } else if (phase === "positioning") {
        // dives to half its height, and only eyes and arms look out
        body.position.y = -0.6;
      } else if (phase === "tracking") {
        // sways
        body.position.y = reducedMotion ? 0 : Math.sin(t * 1.1) * 0.05;
        body.rotation.x = reducedMotion ? 0 : Math.sin(t * 0.9 + 0.3) * 0.03;
      } else if (phase === "telegraph") {
        // warns. Within .25 s eyes grow to 1.7x and glow stronger, but stay amber
        // (2.3, .66, .03) and never turn white, the arms draw back and rise,
        // the head sinks a little.
        const p = smoothstep(0, 0.08, phaseT);
        const eyeS = lerp(EYE_SCALE_BASE, EYE_SCALE_TELEGRAPH, p);
        setEyeScale(eyeS, 1);
        const eyeColor = new THREE.Color()
          .copy(EYE_AMBER)
          .lerp(EYE_AMBER_HOT, p);
        setEyeColor(eyeColor);
        // Nudge eyes/brows forward and lift brows so the grown glow reads clearly.
        const pop = p * 0.06;
        leftEye.position.set(-0.49, 0.7, 0.95 + pop);
        rightEye.position.set(0.49, 0.7, 0.95 + pop);
        leftSlit.position.set(-0.49, 0.7, 1.04 + pop);
        rightSlit.position.set(0.49, 0.7, 1.04 + pop);
        leftBrow.position.set(-0.46, 0.94 + p * 0.06, 0.94 + pop);
        rightBrow.position.set(0.46, 0.94 + p * 0.06, 0.94 + pop);
        const sinkP = smoothstep(0.12, 0.4, phaseT);
        body.position.y = lerp(0, -0.18, sinkP);
      } else if (phase === "lunge") {
        // leans forward by .35, arms thrown forward
        body.rotation.x = 0.35;
        body.position.y = -0.05;
      } else if (phase === "recovery") {
        // slack, sunk by .3, eyes half closed: now it is easy to hit
        body.position.y = -0.3;
        body.rotation.x = -0.06;
        setEyeScale(EYE_SCALE_BASE, 0.45);
        setEyeColor(new THREE.Color(0.9, 0.34, 0.02));
      } else if (phase === "defeated") {
        body.position.y = -0.3;
      }

      // Hit flash: skin flashes lighter red for .15 s, never white.
      if (hitFlash > 0) {
        const f = clamp(hitFlash / 0.15, 0, 1);
        headMat.emissive.setHex(0x7a2a1a);
        headMat.emissiveIntensity = 1.0 + f * 1.5;
      } else {
        headMat.emissive.setHex(HEAD_EMISSIVE);
        headMat.emissiveIntensity = 1.0;
      }

      // Update arms.
      const telegraphT = phase === "telegraph" ? phaseT : 0;
      const lungeT = phase === "lunge" ? phaseT : 0;
      const recoveryT = phase === "recovery" ? phaseT : 0;
      for (let i = 0; i < arms.length; i += 1) {
        const points = fillArmGeometry(
          arms[i],
          t,
          reducedMotion,
          phase,
          telegraphT,
          lungeT,
          recoveryT,
          0,
          false,
        );
        placeSuckers(arms[i], i, points.centers, points.tangents);
      }
      suckers.instanceMatrix.needsUpdate = true;
    } else if (wasPresent && lastSea && lastSeenBoss) {
      // Gone (boss is null after it was there): sinks for 1.2 seconds with the
      // arms up, then it is hidden.
      gone = true;
      sinkTime += step;
      const p = clamp(sinkTime / 1.2, 0, 1);
      const ease = p * p;
      const [wx, wz] = toWorld(lastSea, lastSeenBoss.x, lastSeenBoss.y);
      const waterY = waveAt(wx, wz, reducedMotion ? 3 : t);
      group.position.set(wx, waterY, wz);
      group.visible = p < 1;
      resetPose();
      body.position.y = lerp(-0.2, -3.2, ease);
      body.rotation.x = lerp(0, -0.2, p);

      for (let i = 0; i < arms.length; i += 1) {
        const points = fillArmGeometry(
          arms[i],
          t,
          reducedMotion,
          "defeated",
          0,
          0,
          0,
          sinkTime,
          true,
        );
        placeSuckers(arms[i], i, points.centers, points.tangents);
      }
      suckers.instanceMatrix.needsUpdate = true;

      if (p >= 1) {
        wasPresent = false;
        gone = false;
        lastSeenBoss = null;
        group.visible = false;
      }
    } else {
      group.visible = false;
    }
  }

  function hit(): void {
    hitFlash = 0.15;
  }

  function dispose(): void {
    scene.remove(group);
    for (const geo of geometries) {
      geo.dispose();
    }
    for (const mat of materials) {
      mat.dispose();
    }
  }

  // Make sure it starts hidden but built once so nothing is built on first appearance.
  group.visible = false;
  for (let i = 0; i < arms.length; i += 1) {
    const points = fillArmGeometry(
      arms[i],
      0,
      true,
      "entering",
      0,
      0,
      0,
      0,
      false,
    );
    placeSuckers(arms[i], i, points.centers, points.tangents);
  }
  suckers.instanceMatrix.needsUpdate = true;

  return { update, hit, dispose };
}
