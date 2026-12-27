import * as THREE from "three";
import { shapeFor, type Field } from "./camera";
import { hash, joined, painted } from "./paint";

export interface Shore {
  update(field: Field): void;
  dispose(): void;
}

const ROCK_COLORS = [0x3d4746, 0x4c5450, 0x5a5c50] as const;
const LAWN_COLORS = [0x5f8f45, 0x6a9a4c, 0x568240] as const;

function cyl(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  radialSegments: number,
  x: number,
  yBottom: number,
  z: number,
): THREE.CylinderGeometry {
  const geo = new THREE.CylinderGeometry(
    radiusTop,
    radiusBottom,
    height,
    radialSegments,
  );
  geo.translate(x, yBottom + height / 2, z);
  return geo;
}

function addGarita(
  parts: THREE.BufferGeometry[],
  cx: number,
  footY: number,
  cz: number,
  r: number,
  seed: number,
): void {
  const cone = cyl(1.12 * r, 0.25 * r, 1.5 * r, 10, cx, footY - 1.5 * r, cz);
  parts.push(painted(cone, 0xb9aa8a, 0.12, seed + 1));

  const ringFoot = cyl(1.22 * r, 1.22 * r, 0.05, 10, cx, footY, cz);
  parts.push(painted(ringFoot, 0xd6c8a6, 0.12, seed + 2));

  const roomBottom = footY + 0.05;
  const room = cyl(0.95 * r, r, 1.9 * r, 10, cx, roomBottom, cz);
  parts.push(painted(room, 0xb9aa8a, 0.12, seed + 3));

  const roomTop = roomBottom + 1.9 * r;
  const ringTop = cyl(1.16 * r, 1.16 * r, 0.05, 10, cx, roomTop, cz);
  parts.push(painted(ringTop, 0xd6c8a6, 0.12, seed + 4));

  const dome = new THREE.SphereGeometry(
    1.02 * r,
    10,
    8,
    0,
    Math.PI * 2,
    0,
    Math.PI / 2,
  );
  dome.translate(cx, roomTop + 0.05, cz);
  parts.push(painted(dome, 0xe2d6b8, 0.12, seed + 5));

  const ball = new THREE.SphereGeometry(0.2 * r, 8, 6);
  ball.translate(cx, roomTop + 0.05 + 1.02 * r + 0.2 * r, cz);
  parts.push(painted(ball, 0xe2d6b8, 0.12, seed + 6));

  const windowW = 0.2 * r;
  const windowH = 0.75 * r;
  const windowY = roomBottom + 0.95 * r;
  const angles = [-0.7, 0.15, 1];
  for (let i = 0; i < angles.length; i += 1) {
    const a = angles[i];
    const wx = cx + Math.sin(a) * (r + 0.03);
    const wz = cz + Math.cos(a) * (r + 0.03);
    const geo = new THREE.PlaneGeometry(windowW, windowH);
    geo.rotateY(a);
    geo.translate(wx, windowY, wz);
    parts.push(painted(geo, 0xffb95a, 0.02, seed + 20 + i));
  }
}

function addBastionGun(
  parts: THREE.BufferGeometry[],
  angle: number,
  cx: number,
  cz: number,
  radius: number,
  bottomY: number,
  seed: number,
): void {
  const length = 0.42;
  const tilt = 0.08;
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);
  const barrelY = bottomY + 0.12;
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const gx = cx + Math.sin(angle) * radius;
  const gz = cz + Math.cos(angle) * radius;

  const geo = new THREE.CylinderGeometry(0.042, 0.058, length, 8);
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const lx = pos.getX(i);
    const ly = pos.getY(i);
    const lz = pos.getZ(i);
    const rx = lx;
    const ry = -lz;
    const rz = ly;
    const ry2 = ry * cosT - rz * sinT;
    const rz2 = ry * sinT + rz * cosT;
    const wx = rx * cosA + rz2 * sinA;
    const wz = -rx * sinA + rz2 * cosA;
    pos.setX(i, wx + gx);
    pos.setY(i, ry2 + barrelY);
    pos.setZ(i, wz + gz);
  }
  pos.needsUpdate = true;
  parts.push(painted(geo, 0x20262c, 0.08, seed));

  const ring = new THREE.TorusGeometry(0.048, 0.008, 6, 10);
  const rpos = ring.getAttribute("position") as THREE.BufferAttribute;
  const my = (length / 2) * sinT;
  const mz = (length / 2) * cosT;
  for (let i = 0; i < rpos.count; i += 1) {
    const lx = rpos.getX(i);
    const ly = rpos.getY(i);
    const lz = rpos.getZ(i);
    const ry2 = ly * cosT - lz * sinT + my;
    const rz2 = ly * sinT + lz * cosT + mz;
    const wx = lx * cosA + rz2 * sinA;
    const wz = -lx * sinA + rz2 * cosA;
    rpos.setX(i, wx + gx);
    rpos.setY(i, ry2 + barrelY);
    rpos.setZ(i, wz + gz);
  }
  rpos.needsUpdate = true;
  parts.push(painted(ring, 0x323a42, 0.08, seed + 1));
}

function addRocks(
  parts: THREE.BufferGeometry[],
  X: number,
  zc: number,
  bx: number,
  kx: number,
): void {
  const count = Math.max(1, Math.round(18 * X));
  const bz = zc + 0.02;
  for (let i = 0; i < count; i += 1) {
    const t = (i + hash(i * 11.7 + 3.1)) / count;
    const x = -X + 2 * X * Math.min(0.999, t);
    if (Math.abs(x - kx) < 0.3) {
      continue;
    }

    let z = zc + 0.36 + hash(i * 17.3 + 5.7) * 0.08;
    const dx = x - bx;
    if (Math.abs(dx) < 0.95) {
      const around = bz + Math.sqrt(0.95 * 0.95 - dx * dx);
      if (around > z) {
        z = around;
      }
    }

    const radius = 0.12 + hash(i * 23.1 + 7.9) * 0.1;
    const geo = new THREE.DodecahedronGeometry(radius, 0);
    const q = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(
        (hash(i * 29.3 + 1.7) - 0.5) * 0.8,
        hash(i * 31.9 + 4.3) * Math.PI * 2,
        (hash(i * 37.1 + 2.9) - 0.5) * 0.8,
      ),
    );
    const m = new THREE.Matrix4();
    m.compose(new THREE.Vector3(x, -0.1, z), q, new THREE.Vector3(1, 0.75, 1));
    geo.applyMatrix4(m);
    const colour = ROCK_COLORS[i % ROCK_COLORS.length];
    parts.push(painted(geo, colour, 0.25, i * 13 + 400));
  }
}

export function createShore(scene: THREE.Scene): Shore {
  let mesh: THREE.Mesh | null = null;
  let material: THREE.MeshStandardMaterial | null = null;
  let lastFieldW = -1;

  function disposeMesh(): void {
    if (mesh) {
      scene.remove(mesh);
      mesh.geometry.dispose();
      mesh = null;
    }
    if (material) {
      material.dispose();
      material = null;
    }
  }

  function rebuild(field: Field): void {
    disposeMesh();

    const X = field.width / 200;
    const Z = field.height / 200;
    const zc = -Z - 0.78;
    const tall = shapeFor(field.width, field.height) === "tall";
    const kx = tall ? -1 : -2.6;
    const bx = tall ? 1.55 : 3.4;
    const bz = zc + 0.02;

    const parts: THREE.BufferGeometry[] = [];

    // Round bastion wall.
    const wall = new THREE.CylinderGeometry(0.62, 0.82, 0.86, 18, 5, true);
    wall.translate(bx, 0.23, bz);
    parts.push(
      painted(
        wall,
        (y, tri) => {
          if (y < 0.02) return 0x46524f;
          const h = hash(tri * 3.7 + 8 * 17.1);
          if (h < 0.2) return 0x7d7a6c;
          if (h < 0.3) return 0x8d8468;
          if (h < 0.44) return 0xcbb78f;
          return 0xa89a7e;
        },
        0.13,
        8,
      ),
    );

    // Ring and floor on top.
    const ring = cyl(0.67, 0.67, 0.05, 18, bx, 0.62, bz);
    parts.push(painted(ring, 0xd6c8a6, 0.13, 810));
    const floor = cyl(0.62, 0.62, 0.02, 18, bx, 0.65, bz);
    parts.push(painted(floor, 0x8d8672, 0.12, 820));

    // Blocks on the front half circle and guns in every third opening.
    const blockCount = 11;
    for (let i = 0; i < blockCount; i += 1) {
      const angle = -Math.PI / 2 + (i * Math.PI) / (blockCount - 1);
      const block = new THREE.BoxGeometry(0.15, 0.16, 0.14);
      block.rotateY(angle);
      block.translate(
        bx + Math.sin(angle) * 0.6,
        0.67 + 0.08,
        bz + Math.cos(angle) * 0.6,
      );
      parts.push(painted(block, 0xb9aa8a, 0.1, 830 + i * 5));
    }
    for (let i = 0; i < blockCount - 1; i += 3) {
      const angle = -Math.PI / 2 + ((i + 0.5) * Math.PI) / (blockCount - 1);
      addBastionGun(parts, angle, bx, bz, 0.58, 0.67, 900 + i * 17);
    }

    // Small garita at the back.
    addGarita(parts, bx, 0.67, bz - 0.55, 0.16, 700);

    // Dark rocks at the foot of the long wall.
    addRocks(parts, X, zc, bx, kx);

    // Lawn behind the fort.
    const lawn = new THREE.SphereGeometry(
      1,
      20,
      8,
      0,
      Math.PI * 2,
      0,
      Math.PI / 2,
    );
    lawn.scale(X * 0.62, 0.36, 0.6);
    lawn.translate(X * 0.5, 0.2, zc - 0.75);
    parts.push(
      painted(
        lawn,
        (_y, tri) => LAWN_COLORS[tri % LAWN_COLORS.length],
        0.12,
        950,
      ),
    );

    const geometry = joined(parts);
    material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.92,
    });
    mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    lastFieldW = field.width;
  }

  function update(field: Field): void {
    if (field.width !== lastFieldW) {
      rebuild(field);
    }
  }

  function dispose(): void {
    disposeMesh();
  }

  return { update, dispose };
}
