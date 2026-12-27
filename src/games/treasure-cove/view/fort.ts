import * as THREE from "three";
import { shapeFor, type Field } from "./camera";
import { hash, joined, painted } from "./paint";

export interface Fort {
  update(field: Field): void;
  dispose(): void;
}

function wallGeo(
  x: number,
  z: number,
  width: number,
  depth: number,
  foot: number,
  height: number,
  slope: number,
): THREE.BufferGeometry {
  const sx = Math.max(1, Math.round(width / 0.42));
  const sy = Math.max(1, Math.round(height / 0.17));
  const sz = Math.max(1, Math.round(depth / 0.42));
  const geo = new THREE.BoxGeometry(width, height, depth, sx, sy, sz);
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const halfH = height / 2;
  for (let i = 0; i < pos.count; i += 1) {
    const ly = pos.getY(i);
    const t = (ly + halfH) / height;
    const extra = slope * (1 - t);
    const lx = pos.getX(i);
    const lz = pos.getZ(i);
    pos.setX(i, lx + Math.sign(lx) * extra + x);
    pos.setY(i, ly + foot + halfH);
    pos.setZ(i, lz + Math.sign(lz) * extra + z);
  }
  pos.needsUpdate = true;
  return geo;
}

function addWall(
  parts: THREE.BufferGeometry[],
  x: number,
  z: number,
  width: number,
  depth: number,
  foot: number,
  height: number,
  slope: number,
  color: number,
  seed: number,
): void {
  const geo = wallGeo(x, z, width, depth, foot, height, slope);
  parts.push(
    painted(
      geo,
      (y, tri) => {
        if (y < 0.02) return 0x46524f;
        const h = hash(tri * 3.7 + seed * 17.1);
        if (h < 0.2) return 0x7d7a6c;
        if (h < 0.3) return 0x8d8468;
        if (h < 0.44) return 0xcbb78f;
        return color;
      },
      0.13,
      seed,
    ),
  );

  const ledge = wallGeo(
    x,
    z,
    width + 0.07,
    depth + 0.07,
    foot + height,
    0.05,
    0,
  );
  parts.push(painted(ledge, 0xd6c8a6, 0.13, seed + 1000));
}

function addMerlon(
  parts: THREE.BufferGeometry[],
  cx: number,
  bottomY: number,
  cz: number,
  w: number,
  h: number,
  d: number,
  seed: number,
): void {
  const geo = new THREE.BoxGeometry(w, h, d);
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const top = h / 2;
  const front = d / 2;
  for (let i = 0; i < pos.count; i += 1) {
    const y0 = pos.getY(i);
    const z0 = pos.getZ(i);
    let ny = y0;
    if (y0 > top - 0.001 && z0 > front - 0.001) {
      ny = -h / 2 + h * 0.7;
    }
    pos.setX(i, pos.getX(i) + cx);
    pos.setY(i, ny + bottomY + h / 2);
    pos.setZ(i, z0 + cz);
  }
  pos.needsUpdate = true;
  parts.push(painted(geo, 0xb9aa8a, 0.1, seed));
}

function addGun(
  parts: THREE.BufferGeometry[],
  gx: number,
  bottomY: number,
  cz: number,
  seed: number,
): void {
  const length = 0.42;
  const tilt = 0.08;
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);
  const barrelY = bottomY + 0.12;
  const barrelZ = cz + 0.04;

  const geo = new THREE.CylinderGeometry(0.042, 0.058, length, 8);
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const lx = pos.getX(i);
    const ly = pos.getY(i);
    const lz = pos.getZ(i);
    // rotate -90deg around X to point along +Z: (x,y,z) -> (x,-z,y)
    const rx = lx;
    const ry = -lz;
    const rz = ly;
    const ry2 = ry * cosT - rz * sinT;
    const rz2 = ry * sinT + rz * cosT;
    pos.setX(i, rx + gx);
    pos.setY(i, ry2 + barrelY);
    pos.setZ(i, rz2 + barrelZ);
  }
  pos.needsUpdate = true;
  parts.push(painted(geo, 0x20262c, 0.08, seed));

  const ring = new THREE.TorusGeometry(0.048, 0.008, 6, 10);
  const rpos = ring.getAttribute("position") as THREE.BufferAttribute;
  const muzzleOffset = length / 2;
  const my = muzzleOffset * sinT;
  const mz = muzzleOffset * cosT;
  for (let i = 0; i < rpos.count; i += 1) {
    const lx = rpos.getX(i);
    const ly = rpos.getY(i);
    const lz = rpos.getZ(i);
    const ry2 = ly * cosT - lz * sinT;
    const rz2 = ly * sinT + lz * cosT;
    rpos.setX(i, lx + gx);
    rpos.setY(i, ry2 + barrelY + my);
    rpos.setZ(i, rz2 + barrelZ + mz);
  }
  rpos.needsUpdate = true;
  parts.push(painted(ring, 0x323a42, 0.08, seed + 1));
}

function addBattlements(
  parts: THREE.BufferGeometry[],
  cx: number,
  cz: number,
  bottomY: number,
  totalWidth: number,
  count: number,
  gunEvery: number,
  seed: number,
): void {
  const step = totalWidth / count;
  const blockW = step * 0.66;
  const left = cx - totalWidth / 2;
  for (let i = 0; i < count; i += 1) {
    const bx = left + step * i + step / 2;
    addMerlon(parts, bx, bottomY, cz, blockW, 0.17, 0.2, seed + i * 7);
  }
  if (gunEvery > 0) {
    for (let i = 0; i < count - 1; i += 1) {
      if (i % gunEvery === 0) {
        const gx = left + step * (i + 1);
        addGun(parts, gx, bottomY, cz, seed + 500 + i * 13);
      }
    }
  }
}

function addGateArchStone(
  parts: THREE.BufferGeometry[],
  kx: number,
  zFront: number,
  seed: number,
): void {
  // Stone arch around the gate: a flat frame on the front face
  const archDepth = 0.06;
  const archW = 0.46;
  const archY = -0.02;
  const pillarW = (archW - 0.32) / 2;
  const pillarH = 0.32;
  const left = wallGeo(
    kx - 0.16 - pillarW / 2,
    zFront,
    pillarW,
    archDepth,
    archY,
    pillarH,
    0,
  );
  parts.push(painted(left, 0xd6c8a6, 0.1, seed));
  const right = wallGeo(
    kx + 0.16 + pillarW / 2,
    zFront,
    pillarW,
    archDepth,
    archY,
    pillarH,
    0,
  );
  parts.push(painted(right, 0xd6c8a6, 0.1, seed + 1));
  const cap = wallGeo(kx, zFront, archW, archDepth, archY + pillarH, 0.1, 0);
  parts.push(painted(cap, 0xd6c8a6, 0.1, seed + 2));
  const key = wallGeo(kx, zFront + 0.005, 0.1, archDepth, 0.4, 0.06, 0);
  parts.push(painted(key, 0xd6c8a6, 0.1, seed + 3));
}

function addGateGlow(
  glowParts: THREE.BufferGeometry[],
  kx: number,
  zFront: number,
): void {
  const w = 0.32;
  const bottom = -0.02;
  const archBase = 0.24;
  const rectH = archBase - bottom;
  const rect = new THREE.PlaneGeometry(w, rectH);
  rect.translate(kx, bottom + rectH / 2, zFront);
  glowParts.push(painted(rect, 0xffb250, 0.02, 1));

  const arch = new THREE.CircleGeometry(w / 2, 12, 0, Math.PI);
  arch.translate(kx, archBase, zFront);
  glowParts.push(painted(arch, 0xffb250, 0.02, 2));
}

function addWindows(
  glowParts: THREE.BufferGeometry[],
  kx: number,
  zFront: number,
): void {
  // Four narrow lit windows .07 x .14, 0xffc064, in the front of the second step at y .62
  const offsets = [-0.45, -0.15, 0.15, 0.45];
  for (let i = 0; i < offsets.length; i += 1) {
    const geo = new THREE.PlaneGeometry(0.07, 0.14);
    geo.translate(kx + offsets[i], 0.62, zFront);
    glowParts.push(painted(geo, 0xffc064, 0.02, 10 + i));
  }
}

export function createFort(scene: THREE.Scene): Fort {
  let stoneMesh: THREE.Mesh | null = null;
  let stoneMat: THREE.MeshStandardMaterial | null = null;
  let glowMesh: THREE.Mesh | null = null;
  let glowMat: THREE.MeshBasicMaterial | null = null;
  let lastFieldW = -1;

  function disposeBuilt(): void {
    if (stoneMesh) {
      scene.remove(stoneMesh);
      stoneMesh.geometry.dispose();
      stoneMesh = null;
    }
    if (stoneMat) {
      stoneMat.dispose();
      stoneMat = null;
    }
    if (glowMesh) {
      scene.remove(glowMesh);
      glowMesh.geometry.dispose();
      glowMesh = null;
    }
    if (glowMat) {
      glowMat.dispose();
      glowMat = null;
    }
  }

  function rebuild(field: Field): void {
    disposeBuilt();

    const X = field.width / 200;
    const Z = field.height / 200;
    const zc = -Z - 0.78;
    const tall = shapeFor(field.width, field.height) === "tall";
    const kx = tall ? -1 : -2.6;
    const w2 = tall ? 3.5 : 6;

    const parts: THREE.BufferGeometry[] = [];
    const glowParts: THREE.BufferGeometry[] = [];

    // Long wall
    addWall(parts, 0, zc, 2 * X + 1.1, 0.5, -0.2, 0.68, 0.1, 0xa89a7e, 1);
    // Second step
    addWall(parts, kx, zc - 0.55, w2, 0.7, 0.1, 0.82, 0.12, 0xb9aa8a, 2);
    // Third step
    addWall(
      parts,
      kx - 0.3,
      zc - 1.05,
      w2 / 2,
      0.5,
      0.6,
      0.66,
      0.08,
      0xa89a7e,
      3,
    );

    // Low wall on top - long wall
    addBattlements(
      parts,
      0,
      zc + 0.14,
      0.46,
      2 * X + 0.6,
      Math.max(4, Math.round((2 * X + 0.6) * 1.7)),
      3,
      10,
    );
    // Low wall on top - second step
    addBattlements(
      parts,
      kx,
      zc - 0.3,
      0.9,
      w2 - 0.2,
      Math.max(3, Math.round((w2 - 0.2) * 2)),
      2,
      20,
    );
    // Low wall on top - third step
    addBattlements(
      parts,
      kx - 0.3,
      zc - 0.86,
      1.24,
      w2 / 2 - 0.1,
      Math.max(2, Math.round(1.1 * w2)),
      0,
      30,
    );

    // Gate stone surround
    // Long wall front face at top is around zc + 0.25; at mid height slightly more due to slope.
    // Place arch stones slightly in front of the front face.
    const longWallFrontZ = zc + 0.25 + 0.06;
    addGateArchStone(parts, kx, longWallFrontZ, 40);

    // Gate glow (slightly in front of stone)
    addGateGlow(glowParts, kx, longWallFrontZ + 0.01);

    // Windows on second step front
    const secondFrontZ = zc - 0.55 + 0.35 + 0.06;
    addWindows(glowParts, kx, secondFrontZ);

    const stoneGeo = joined(parts);
    stoneMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.92,
    });
    stoneMesh = new THREE.Mesh(stoneGeo, stoneMat);
    stoneMesh.castShadow = true;
    stoneMesh.receiveShadow = true;
    scene.add(stoneMesh);

    if (glowParts.length > 0) {
      const glowGeo = joined(glowParts);
      glowMat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        toneMapped: false,
      });
      glowMesh = new THREE.Mesh(glowGeo, glowMat);
      glowMesh.castShadow = false;
      glowMesh.receiveShadow = false;
      scene.add(glowMesh);
    }

    lastFieldW = field.width;
  }

  function update(field: Field): void {
    if (field.width !== lastFieldW) {
      rebuild(field);
    }
  }

  function dispose(): void {
    disposeBuilt();
  }

  return { update, dispose };
}
