import * as THREE from "three";
import type { Field } from "./camera";
import { hash, joined, painted } from "./paint";

export interface Cliffs {
  update(field: Field): void;
  dispose(): void;
}

const PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0, -0.25],
  [0.06, 0.08],
  [0.2, 0.2],
  [0.26, 0.5],
  [0.5, 0.58],
  [0.6, 0.95],
  [0.95, 1.02],
  [1.1, 1.5],
  [1.6, 1.6],
  [2.3, 1.95],
  [3.2, 2.1],
  [4.4, 2.4],
  [6, 2.5],
];

const ROCK_COLORS = [0x5c6670, 0x6b7378, 0x525e6b, 0x57705a] as const;
const BUSH_COLORS = [0x4a7345, 0x5d8a4c, 0x3d6040] as const;
const LEAF_COLORS = [0x5d8a4c, 0x43703f] as const;

function profileHeight(outward: number): number {
  if (outward <= PROFILE[0][0]) {
    return PROFILE[0][1];
  }
  for (let i = 0; i < PROFILE.length - 1; i += 1) {
    const a = PROFILE[i];
    const b = PROFILE[i + 1];
    if (outward <= b[0]) {
      const t = (outward - a[0]) / (b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * t;
    }
  }
  return PROFILE[PROFILE.length - 1][1];
}

function buildCliffGeometry(
  side: number,
  X: number,
  Z: number,
): THREE.BufferGeometry {
  const zStart = -Z - 1.65;
  const zEnd = Z + 3.35;
  const steps = Math.max(8, Math.round((zEnd - zStart) * 2.6));
  const rowCount = steps + 1;
  const pointCount = PROFILE.length;

  const positions = new Float32Array(steps * (pointCount - 1) * 6 * 3);
  let p = 0;

  const point = (row: number, col: number): [number, number, number] => {
    const t = row / steps;
    const zBase = zStart + (zEnd - zStart) * t;
    const z = zBase + (hash(row * 3.7 + side * 11.3 + col * 0.13) - 0.5) * 0.24;
    const taper = t <= 0.75 ? 1 - (1 - 0.28) * (t / 0.75) : 0.28;
    const outward = PROFILE[col][0];
    const baseH = PROFILE[col][1];
    const edge = X + 0.12 + 0.16 * (0.5 + 0.5 * Math.sin(z * 1.3 + side));
    const xOff =
      outward * (0.8 + 0.5 * hash(row * 17.1 + col * 5.3 + side * 31.7));
    const x = side * (edge + xOff);
    let y = baseH;
    if (y > 0.1) {
      y *= (0.7 + 0.65 * hash(row * 9.2 + col * 13.4 + side * 7.9)) * taper;
    }
    return [x, y, z];
  };

  const push = (v: [number, number, number]): void => {
    positions[p] = v[0];
    positions[p + 1] = v[1];
    positions[p + 2] = v[2];
    p += 3;
  };

  for (let i = 0; i < steps; i += 1) {
    for (let j = 0; j < pointCount - 1; j += 1) {
      const p00 = point(i, j);
      const p10 = point(i, j + 1);
      const p01 = point(i + 1, j);
      const p11 = point(i + 1, j + 1);

      // Winding: face up and toward water. Side=1 is mirrored in x relative to side=-1.
      if (side === 1) {
        push(p00);
        push(p01);
        push(p11);
        push(p00);
        push(p11);
        push(p10);
      } else {
        push(p00);
        push(p11);
        push(p01);
        push(p00);
        push(p10);
        push(p11);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

function bushGeometry(
  x: number,
  y: number,
  z: number,
  radius: number,
  seed: number,
): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, 0);
  const squash = 0.62 + hash(seed + 2.1) * 0.18;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(
      (hash(seed + 3.3) - 0.5) * 0.5,
      hash(seed + 4.4) * Math.PI * 2,
      (hash(seed + 5.5) - 0.5) * 0.4,
    ),
  );
  m.compose(
    new THREE.Vector3(x, y + radius * squash * 0.35, z),
    q,
    new THREE.Vector3(1, squash, 1),
  );
  geo.applyMatrix4(m);
  return geo;
}

function leafGeometry(): THREE.BufferGeometry {
  const length = 0.72;
  const width = 0.2;
  const segments = 4;
  const ys = [0, 0.05, 0.02, -0.14, -0.34];
  const positions: number[] = [];
  for (let i = 0; i < segments; i += 1) {
    const t0 = i / segments;
    const t1 = (i + 1) / segments;
    const x0 = t0 * length;
    const x1 = t1 * length;
    const w0 = width * (1 - t0) * 0.5;
    const w1 = width * (1 - t1) * 0.5;
    const y0 = ys[i];
    const y1 = ys[i + 1];
    // two-sided quad (seen from above and below)
    positions.push(x0, y0, -w0, x1, y1, -w1, x1, y1, w1);
    positions.push(x0, y0, -w0, x1, y1, w1, x0, y0, w0);
    positions.push(x0, y0, -w0, x1, y1, w1, x1, y1, -w1);
    positions.push(x0, y0, -w0, x0, y0, w0, x1, y1, w1);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

function buildPalm(
  parts: THREE.BufferGeometry[],
  x: number,
  z: number,
  trunkHeight: number,
  footHeight: number,
  side: number,
  seed: number,
): void {
  const segCount = 6;
  const segH = trunkHeight / segCount;
  let tx = x;
  let ty = footHeight;
  let tz = z;

  for (let i = 0; i < segCount; i += 1) {
    const t0 = i / segCount;
    const t1 = (i + 1) / segCount;
    const rBot = 0.055 + (0.035 - 0.055) * t0;
    const rTop = 0.055 + (0.035 - 0.055) * t1;
    const geo = new THREE.CylinderGeometry(rTop, rBot, segH, 6);
    const bend = i * 0.018;
    const dx = side * bend * 0.45;
    const dz = -bend * 0.2;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(-bend * 0.2, 0, side * bend * 0.6),
    );
    m.compose(
      new THREE.Vector3(tx + dx, ty + segH / 2, tz + dz),
      q,
      new THREE.Vector3(1, 1, 1),
    );
    geo.applyMatrix4(m);
    parts.push(painted(geo, 0x6e6455, 0.08, seed + i * 7 + 3));
    tx += dx;
    ty += segH;
    tz += dz;
  }

  for (let i = 0; i < 7; i += 1) {
    const angle = (i / 7) * Math.PI * 2 + hash(seed + 50) * 0.4;
    const geo = leafGeometry();
    const m = new THREE.Matrix4();
    const rotY = new THREE.Matrix4().makeRotationY(angle);
    const tilt = new THREE.Matrix4().makeRotationZ(
      0.18 + hash(seed + i) * 0.08,
    );
    const pos = new THREE.Matrix4().makeTranslation(tx, ty, tz);
    m.multiply(pos);
    m.multiply(rotY);
    m.multiply(tilt);
    geo.applyMatrix4(m);
    const color = LEAF_COLORS[i % 2];
    parts.push(painted(geo, color, 0.15, seed + 100 + i * 11));
  }
}

function addBushes(
  parts: THREE.BufferGeometry[],
  side: number,
  X: number,
  Z: number,
): void {
  const zStart = -Z - 1.65;
  const zEnd = Z + 3.35;
  const count = 26;
  for (let i = 0; i < count; i += 1) {
    const t = (i + 0.5) / count;
    const zBase = zStart + (zEnd - zStart) * t;
    const z = zBase + (hash(i * 41.3 + side * 19.7) - 0.5) * 0.24;
    const xBeyond = 0.75 + hash(i * 7.9 + side * 53.1) * 1.5;
    const x = side * (X + 0.3 + xBeyond);

    const edge = X + 0.12 + 0.16 * (0.5 + 0.5 * Math.sin(z * 1.3 + side));
    const outward = (Math.abs(x) - edge) / 1.05;
    let y = profileHeight(outward);
    const taper = t <= 0.75 ? 1 - (1 - 0.28) * (t / 0.75) : 0.28;
    if (y > 0.1) {
      y *= (0.7 + 0.65 * hash(i * 9.2 + side * 27.4 + 3)) * taper;
    }

    const radius = 0.16 + hash(i * 13.1 + side * 61.2) * 0.16;
    const color = BUSH_COLORS[i % BUSH_COLORS.length];
    const geo = bushGeometry(x, y, z, radius, i * 10 + side * 200);
    parts.push(painted(geo, color, 0.3, i * 5 + side * 77));
  }
}

export function createCliffs(scene: THREE.Scene): Cliffs {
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
    const parts: THREE.BufferGeometry[] = [];

    for (const side of [-1, 1]) {
      const cliffGeo = buildCliffGeometry(side, X, Z);
      parts.push(
        painted(
          cliffGeo,
          (y, tri) => {
            if (y < 0.05) return 0x26364a;
            if (y < 0.16) return 0xa39a86;
            return ROCK_COLORS[(tri >> 1) % ROCK_COLORS.length];
          },
          0.3,
          side * 1000 + 17,
        ),
      );

      addBushes(parts, side, X, Z);
    }

    // Palms
    const palms: Array<[number, number, number, number, number]> = [
      [-X - 0.95, -Z + 1.2, 1.1, 0.8, -1],
      [-X - 1.3, -Z + 2, 0.9, 0.8, -1],
      [X + 0.95, -Z + 1.7, 1.15, 0.8, 1],
    ];
    const tall = Z > X;
    if (tall) {
      palms.push([X + 0.75, -Z + 5.4, 0.8, 0.5, 1]);
      palms.push([-X - 0.7, -Z + 6.6, 0.8, 0.5, -1]);
    }

    for (let i = 0; i < palms.length; i += 1) {
      const [px, pz, trunkH, footH, side] = palms[i];
      buildPalm(parts, px, pz, trunkH, footH, side, i * 100 + 500);
    }

    const geometry = joined(parts);
    material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.92,
      side: THREE.DoubleSide,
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
