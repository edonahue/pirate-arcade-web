import * as THREE from "three";
import { joined, painted } from "./paint";

export interface Hull {
  group: THREE.Group;
  dispose(): void;
}

type Point = readonly [number, number, number];

type Section = {
  x: number;
  w: number;
  y: number;
};

const SECTIONS: readonly Section[] = [
  { x: -0.52, w: 0.15, y: 0.4 },
  { x: -0.42, w: 0.2, y: 0.35 },
  { x: -0.26, w: 0.24, y: 0.28 },
  { x: -0.08, w: 0.255, y: 0.235 },
  { x: 0.1, w: 0.25, y: 0.225 },
  { x: 0.25, w: 0.215, y: 0.25 },
  { x: 0.38, w: 0.145, y: 0.3 },
  { x: 0.48, w: 0.065, y: 0.36 },
  { x: 0.55, w: 0.008, y: 0.42 },
];

const BAND_COLOURS = [
  0x1a1c21, 0x1a1c21, 0xd8a03a, 0x1a1c21, 0xf0c562, 0xf0c562, 0x7b5030,
] as const;

const PLANK_COLOURS = [0xc08a5c, 0xad7a50] as const;
const JITTER = 0.07;
const DARK = 0x1a1c21;
const GOLD = 0xf0c562;

function crossSection(section: Section, side: number): Point[] {
  const { x, w, y } = section;
  const z = (factor: number): number => side * w * factor;
  return [
    [x * 0.9, -0.15, z(0.4)],
    [x * 0.96, 0, z(0.88)],
    [x * 0.98, y - 0.155, z(0.99)],
    [x, y - 0.07, z(1.02)],
    [x, y - 0.02, z(1)],
    [x, y, z(1.05)],
    [x, y, z(0.86)],
    [x, y - 0.075, z(0.85)],
  ];
}

function hullAt(x: number): { w: number; y: number } {
  if (x <= SECTIONS[0].x) {
    return { w: SECTIONS[0].w, y: SECTIONS[0].y };
  }
  for (let i = 0; i < SECTIONS.length - 1; i += 1) {
    const a = SECTIONS[i];
    const b = SECTIONS[i + 1];
    if (x <= b.x) {
      const t = (x - a.x) / (b.x - a.x);
      return {
        w: a.w + (b.w - a.w) * t,
        y: a.y + (b.y - a.y) * t,
      };
    }
  }
  const last = SECTIONS[SECTIONS.length - 1];
  return { w: last.w, y: last.y };
}

function addQuad(
  parts: THREE.BufferGeometry[],
  a: Point,
  b: Point,
  c: Point,
  d: Point,
  colour: number,
  seed: number,
  jitter = JITTER,
): void {
  const geo = new THREE.BufferGeometry();
  const vertices = [
    a[0],
    a[1],
    a[2],
    b[0],
    b[1],
    b[2],
    c[0],
    c[1],
    c[2],
    a[0],
    a[1],
    a[2],
    c[0],
    c[1],
    c[2],
    d[0],
    d[1],
    d[2],
  ];
  geo.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
  parts.push(painted(geo, colour, jitter, seed));
}

function addBox(
  parts: THREE.BufferGeometry[],
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
  colour: number,
  seed: number,
  jitter = JITTER,
): void {
  const geo = new THREE.BoxGeometry(width, height, depth);
  geo.translate(x, y, z);
  parts.push(painted(geo, colour, jitter, seed));
}

function addBar(
  parts: THREE.BufferGeometry[],
  from: Point,
  to: Point,
  thickness: number,
  colour: number,
  seed: number,
): void {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const dz = to[2] - from[2];
  const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const geo = new THREE.BoxGeometry(length, thickness, thickness);
  const direction = new THREE.Vector3(dx, dy, dz).normalize();
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(1, 0, 0),
    direction,
  );
  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(
      (from[0] + to[0]) / 2,
      (from[1] + to[1]) / 2,
      (from[2] + to[2]) / 2,
    ),
    quat,
    new THREE.Vector3(1, 1, 1),
  );
  geo.applyMatrix4(matrix);
  parts.push(painted(geo, colour, JITTER, seed));
}

function addCastle(
  parts: THREE.BufferGeometry[],
  x0: number,
  x1: number,
  w0: number,
  w1: number,
  yBottom: number,
  yTop: number,
  seed: number,
): void {
  const red = 0x8f2a28;
  addQuad(
    parts,
    [x0, yBottom, w0],
    [x0, yTop, w0],
    [x1, yTop, w1],
    [x1, yBottom, w1],
    red,
    seed,
  );
  addQuad(
    parts,
    [x0, yBottom, -w0],
    [x1, yBottom, -w1],
    [x1, yTop, -w1],
    [x0, yTop, -w0],
    red,
    seed + 1,
  );
  addQuad(
    parts,
    [x0, yBottom, -w0],
    [x0, yTop, -w0],
    [x0, yTop, w0],
    [x0, yBottom, w0],
    red,
    seed + 2,
  );
  addQuad(
    parts,
    [x1, yBottom, w1],
    [x1, yTop, w1],
    [x1, yTop, -w1],
    [x1, yBottom, -w1],
    red,
    seed + 3,
  );
  addQuad(
    parts,
    [x0, yBottom, w0],
    [x1, yBottom, w1],
    [x1, yBottom, -w1],
    [x0, yBottom, -w0],
    red,
    seed + 4,
  );

  const planks = 4;
  for (let j = 0; j < planks; j += 1) {
    const f0 = -1 + (2 * j) / planks;
    const f1 = -1 + (2 * (j + 1)) / planks;
    addQuad(
      parts,
      [x0, yTop, f0 * w0],
      [x0, yTop, f1 * w0],
      [x1, yTop, f1 * w1],
      [x1, yTop, f0 * w1],
      PLANK_COLOURS[j % PLANK_COLOURS.length],
      seed + 10 + j,
    );
  }

  const railY = yTop + 0.06;
  const postCount = 4;
  for (const side of [-1, 1]) {
    addBar(
      parts,
      [x0, railY, side * w0],
      [x1, railY, side * w1],
      0.014,
      GOLD,
      seed + 20 + side,
    );
    for (let k = 0; k < postCount; k += 1) {
      const t = k / (postCount - 1);
      const x = x0 + (x1 - x0) * t;
      const w = w0 + (w1 - w0) * t;
      addBox(
        parts,
        0.014,
        0.06,
        0.014,
        x,
        yTop + 0.03,
        side * w,
        GOLD,
        seed + 30 + k * 2 + side,
      );
    }
  }
}

function addWindows(
  parts: THREE.BufferGeometry[],
  glowParts: THREE.BufferGeometry[],
  x0: number,
  x1: number,
  w0: number,
  w1: number,
): void {
  const entries: ReadonlyArray<readonly [number, number]> = [
    [-0.47, 0.35],
    [-0.37, 0.35],
    [-0.27, 0.35],
  ];
  for (let i = 0; i < entries.length; i += 1) {
    const [x, y] = entries[i];
    const t = (x - x0) / (x1 - x0);
    const sideZ = w0 + (w1 - w0) * t;
    addBox(parts, 0.064, 0.076, 0.012, x, y, sideZ + 0.006, DARK, 500 + i);
    const pane = new THREE.PlaneGeometry(0.042, 0.052);
    pane.translate(x, y, sideZ + 0.013);
    glowParts.push(painted(pane, 0xffc95e, 0, 600 + i));
  }
}

function addGunPorts(parts: THREE.BufferGeometry[]): void {
  for (let i = 0; i < 6; i += 1) {
    const x = -0.33 + i * 0.105;
    const section = hullAt(x);
    const y = section.y - 0.12;
    const z = section.w * 1.01;
    const seed = 700 + i * 20;

    addBox(parts, 0.05, 0.05, 0.006, x, y, z + 0.003, DARK, seed);

    const lid = new THREE.BoxGeometry(0.056, 0.06, 0.01);
    lid.translate(0, 0.03, 0);
    lid.rotateX(0.85);
    lid.translate(x, y + 0.027, z + 0.004);
    parts.push(painted(lid, 0xb23a30, JITTER, seed + 1));

    const muzzle = new THREE.CylinderGeometry(0.016, 0.016, 0.08, 8);
    muzzle.rotateX(Math.PI / 2);
    muzzle.translate(x, y, z + 0.04);
    parts.push(painted(muzzle, 0x2c3138, JITTER, seed + 2));
  }
}

function addBeak(parts: THREE.BufferGeometry[]): void {
  const base: Point = [0.52, 0.36, 0];
  const tip: Point = [0.7, 0.39, 0];
  const dx = tip[0] - base[0];
  const dy = tip[1] - base[1];
  const dz = tip[2] - base[2];
  const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const cone = new THREE.ConeGeometry(0.058, length, 6);
  cone.scale(1, 1, 0.65);
  const direction = new THREE.Vector3(dx, dy, dz).normalize();
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    direction,
  );
  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(
      (base[0] + tip[0]) / 2,
      (base[1] + tip[1]) / 2,
      (base[2] + tip[2]) / 2,
    ),
    quat,
    new THREE.Vector3(1, 1, 1),
  );
  cone.applyMatrix4(matrix);
  parts.push(painted(cone, 0x7b5030, JITTER, 900));

  const ball = new THREE.SphereGeometry(0.022, 8, 6);
  ball.translate(tip[0], tip[1], tip[2]);
  parts.push(painted(ball, GOLD, JITTER, 901));
}

export function createHull(): Hull {
  const parts: THREE.BufferGeometry[] = [];
  const glowParts: THREE.BufferGeometry[] = [];

  // Hull sides: nine cross-sections, each with seven painted bands.
  for (const side of [-1, 1]) {
    const sections = SECTIONS.map((section) => crossSection(section, side));
    for (let i = 0; i < sections.length - 1; i += 1) {
      for (let band = 0; band < BAND_COLOURS.length; band += 1) {
        const a = sections[i][band];
        const b = sections[i][band + 1];
        const c = sections[i + 1][band + 1];
        const d = sections[i + 1][band];
        addQuad(
          parts,
          a,
          b,
          c,
          d,
          BAND_COLOURS[band],
          side * 100 + i * 17 + band * 3,
        );
      }
    }
  }

  // Deck between the inner rails, planked along the ship.
  const deckPlanks = 5;
  for (let i = 0; i < SECTIONS.length - 1; i += 1) {
    const a = SECTIONS[i];
    const b = SECTIONS[i + 1];
    const ya = a.y - 0.075;
    const yb = b.y - 0.075;
    for (let j = 0; j < deckPlanks; j += 1) {
      const f0 = -1 + (2 * j) / deckPlanks;
      const f1 = -1 + (2 * (j + 1)) / deckPlanks;
      addQuad(
        parts,
        [a.x, ya, f0 * a.w * 0.85],
        [a.x, ya, f1 * a.w * 0.85],
        [b.x, yb, f1 * b.w * 0.85],
        [b.x, yb, f0 * b.w * 0.85],
        PLANK_COLOURS[j % PLANK_COLOURS.length],
        200 + i * 11 + j,
      );
    }
  }

  // Stern and bow castles.
  addCastle(parts, -0.54, -0.17, 0.155, 0.225, 0.27, 0.42, 300);
  addCastle(parts, -0.56, -0.33, 0.14, 0.185, 0.42, 0.55, 400);
  addCastle(parts, 0.27, 0.44, 0.185, 0.1, 0.24, 0.36, 500);

  addWindows(parts, glowParts, -0.54, -0.17, 0.155, 0.225);
  // The upper two sit on the upper castle; draw their frames here too.
  const upperEntries: ReadonlyArray<readonly [number, number]> = [
    [-0.5, 0.49],
    [-0.41, 0.49],
  ];
  for (let i = 0; i < upperEntries.length; i += 1) {
    const [x, y] = upperEntries[i];
    const t = (x + 0.56) / (-0.33 + 0.56);
    const sideZ = 0.14 + (0.185 - 0.14) * t;
    addBox(parts, 0.064, 0.076, 0.012, x, y, sideZ + 0.006, DARK, 520 + i);
    const pane = new THREE.PlaneGeometry(0.042, 0.052);
    pane.translate(x, y, sideZ + 0.013);
    glowParts.push(painted(pane, 0xffc95e, 0, 620 + i));
  }

  addGunPorts(parts);
  addBeak(parts);

  const deckY = hullAt(0.12).y - 0.075;
  addBox(parts, 0.1, 0.008, 0.11, 0.12, deckY + 0.004, 0, DARK, 950);

  const group = new THREE.Group();

  const geometry = joined(parts);
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    flatShading: true,
    roughness: 0.8,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  group.add(mesh);

  const glowGeometry = joined(glowParts);
  const glowMaterial = new THREE.MeshBasicMaterial({
    vertexColors: true,
    toneMapped: false,
  });
  const glowMesh = new THREE.Mesh(glowGeometry, glowMaterial);
  glowMesh.castShadow = false;
  glowMesh.receiveShadow = false;
  group.add(glowMesh);

  function dispose(): void {
    geometry.dispose();
    material.dispose();
    glowGeometry.dispose();
    glowMaterial.dispose();
  }

  return { group, dispose };
}
