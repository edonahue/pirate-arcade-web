import * as THREE from "three";
import { joined, painted } from "./paint";

export interface Rig {
  group: THREE.Group;
  update(time: number, stretch: number): void;
  dispose(): void;
}

type MastName = "main" | "fore" | "mizzen";

type MastDef = {
  name: MastName;
  x: number;
  footY: number;
  length: number;
};

type SquareSailDef = {
  widthBottom: number;
  widthTop: number;
  height: number;
  lowerEdgeY: number;
  cross: boolean;
};

const MASTS: readonly MastDef[] = [
  { name: "main", x: -0.05, footY: 0.2, length: 1.12 },
  { name: "fore", x: 0.31, footY: 0.27, length: 0.86 },
  { name: "mizzen", x: -0.4, footY: 0.44, length: 0.66 },
];

const SQUARE_SAILS: Readonly<
  Record<"main" | "fore", readonly SquareSailDef[]>
> = {
  main: [
    {
      widthBottom: 0.5,
      widthTop: 0.42,
      height: 0.42,
      lowerEdgeY: 0.13,
      cross: true,
    },
    {
      widthBottom: 0.4,
      widthTop: 0.29,
      height: 0.3,
      lowerEdgeY: 0.58,
      cross: false,
    },
  ],
  fore: [
    {
      widthBottom: 0.36,
      widthTop: 0.3,
      height: 0.32,
      lowerEdgeY: 0.11,
      cross: false,
    },
    {
      widthBottom: 0.28,
      widthTop: 0.2,
      height: 0.23,
      lowerEdgeY: 0.46,
      cross: false,
    },
  ],
};

const WOOD = 0x553a26;
const NEST = 0x7b5030;
const ROPE = 0x3a2c22;
const SAIL_A = 0xfaebc9;
const SAIL_B = 0xefdcb2;
const SAIL_TOP = 0xd9c598;
const CROSS = 0xc22f2c;
const JIB_COLOR = 0xfff3d0;

const SAIL_COLS = 11;
const SAIL_ROWS = 9;
const LEAN = -0.36;

function prefersReducedMotion(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function addTaperedMast(parts: THREE.BufferGeometry[], length: number): void {
  const geo = new THREE.CylinderGeometry(0.011, 0.021, length, 8);
  geo.translate(0, length / 2, 0);
  parts.push(painted(geo, WOOD, 0.04, length * 100));

  const nestY = length * 0.8;
  const nestGeo = new THREE.TorusGeometry(0.045, 0.01, 6, 12);
  nestGeo.rotateX(Math.PI / 2);
  nestGeo.translate(0, nestY, 0);
  parts.push(painted(nestGeo, NEST, 0.03, length * 100 + 1));

  const floorGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.012, 10);
  floorGeo.translate(0, nestY - 0.006, 0);
  parts.push(painted(floorGeo, NEST, 0.03, length * 100 + 2));
}

function railPointForMast(
  mastX: number,
  side: number,
  along: number,
): { x: number; y: number; z: number } {
  const x = mastX + along;
  let halfWidth = 0.24;
  let railY = 0.22;
  if (x < -0.35) {
    halfWidth = 0.2;
    railY = 0.34;
  } else if (x < -0.15) {
    halfWidth = 0.24;
    railY = 0.26;
  } else if (x < 0.15) {
    halfWidth = 0.25;
    railY = 0.23;
  } else if (x < 0.3) {
    halfWidth = 0.22;
    railY = 0.24;
  } else {
    halfWidth = 0.14;
    railY = 0.28;
  }
  return { x, y: railY, z: side * halfWidth };
}

function worldToMastLocal(
  mastX: number,
  mastFootY: number,
  point: { x: number; y: number; z: number },
): THREE.Vector3 {
  const dx = point.x - mastX;
  const dy = point.y - mastFootY;
  const dz = point.z;
  const cos = Math.cos(-LEAN);
  const sin = Math.sin(-LEAN);
  const ly = dy * cos - dz * sin;
  const lz = dy * sin + dz * cos;
  return new THREE.Vector3(dx, ly, lz);
}

function addRope(
  parts: THREE.BufferGeometry[],
  from: THREE.Vector3,
  to: THREE.Vector3,
  seed: number,
): void {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (length < 0.001) {
    return;
  }
  const geo = new THREE.CylinderGeometry(0.0045, 0.0045, length, 5);
  const direction = new THREE.Vector3(dx, dy, dz).normalize();
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    direction,
  );
  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(
      (from.x + to.x) / 2,
      (from.y + to.y) / 2,
      (from.z + to.z) / 2,
    ),
    quat,
    new THREE.Vector3(1, 1, 1),
  );
  geo.applyMatrix4(matrix);
  parts.push(painted(geo, ROPE, 0.02, seed));
}

function addMastRopes(parts: THREE.BufferGeometry[], mast: MastDef): void {
  const sides = [1, -1];
  const alongs = [-0.08, 0.08];
  for (let sideIndex = 0; sideIndex < sides.length; sideIndex += 1) {
    const side = sides[sideIndex];
    for (let i = 0; i < alongs.length; i += 1) {
      const rail = railPointForMast(mast.x, side, alongs[i]);
      const from = worldToMastLocal(mast.x, mast.footY, rail);
      const attachY = mast.length * (0.32 + i * 0.28);
      const to = new THREE.Vector3(0, attachY, 0);
      addRope(parts, from, to, sideIndex * 100 + i * 20 + mast.length * 10);
    }
  }
}

function addBowspritRope(parts: THREE.BufferGeometry[], fore: MastDef): void {
  // Rope from tip of bowsprit to the fore mast (baked at stretch=1).
  const bowspritTipBoat = { x: 0.55 + 0.24, y: 0.53, z: 0 };
  const from = worldToMastLocal(fore.x, fore.footY, bowspritTipBoat);
  const to = new THREE.Vector3(0, fore.length * 0.82, 0);
  addRope(parts, from, to, 999);
}

function buildSquareSailGeometry(def: SquareSailDef): THREE.BufferGeometry {
  const cols = SAIL_COLS;
  const rows = SAIL_ROWS;
  const positions: number[] = [];
  const colors: number[] = [];
  const tint = new THREE.Color();

  const pushVertex = (x: number, y: number, z: number, hex: number): void => {
    positions.push(x, y, z);
    tint.setHex(hex);
    colors.push(tint.r, tint.g, tint.b);
  };

  const pointAt = (
    col: number,
    row: number,
  ): { x: number; y: number; z: number } => {
    const t = col / cols;
    const v = row / rows;
    const width = def.widthBottom + (def.widthTop - def.widthBottom) * v;
    const x = (t - 0.5) * width;
    const bottomY = def.lowerEdgeY + 0.055 * Math.sin(t * Math.PI);
    const topY = def.lowerEdgeY + def.height;
    const y = bottomY + v * (topY - bottomY);
    const z = 0.13 * Math.sin(t * Math.PI) * Math.sin(v * Math.PI);
    return { x, y, z };
  };

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const p00 = pointAt(col, row);
      const p10 = pointAt(col + 1, row);
      const p11 = pointAt(col + 1, row + 1);
      const p01 = pointAt(col, row + 1);

      let hex = col % 2 === 0 ? SAIL_A : SAIL_B;
      const isTopRow = row === rows - 1;
      if (isTopRow) {
        hex = SAIL_TOP;
      }
      if (def.cross) {
        const middleCol = Math.floor(cols / 2);
        const sixthFromBelow = 5;
        if (col === middleCol || row === sixthFromBelow) {
          hex = CROSS;
        }
      }

      pushVertex(p00.x, p00.y, p00.z, hex);
      pushVertex(p10.x, p10.y, p10.z, hex);
      pushVertex(p11.x, p11.y, p11.z, hex);

      pushVertex(p00.x, p00.y, p00.z, hex);
      pushVertex(p11.x, p11.y, p11.z, hex);
      pushVertex(p01.x, p01.y, p01.z, hex);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function addYard(
  parts: THREE.BufferGeometry[],
  widthTop: number,
  y: number,
): void {
  const yardWidth = widthTop * 1.16;
  const geo = new THREE.CylinderGeometry(0.009, 0.009, yardWidth, 6);
  geo.rotateZ(Math.PI / 2);
  geo.translate(0, y, 0);
  parts.push(painted(geo, WOOD, 0.03, y * 100 + widthTop * 50));
}

function buildMizzenSailGeometry(): THREE.BufferGeometry {
  // Triangle between (-.17, .10), (.16, .16) and (-.12, .66), swelling too.
  const a = new THREE.Vector3(-0.17, 0.1, 0);
  const b = new THREE.Vector3(0.16, 0.16, 0);
  const c = new THREE.Vector3(-0.12, 0.66, 0);
  const cols = 10;
  const rows = 10;
  const positions: number[] = [];
  const colors: number[] = [];
  const tint = new THREE.Color();

  const pushVertex = (p: THREE.Vector3, hex: number): void => {
    positions.push(p.x, p.y, p.z);
    tint.setHex(hex);
    colors.push(tint.r, tint.g, tint.b);
  };

  const pointAt = (s: number, t: number): THREE.Vector3 => {
    // Degenerate-quad parametrization: t=0 along AB, t=1 at C.
    const p = new THREE.Vector3(
      a.x * (1 - s) * (1 - t) + b.x * s * (1 - t) + c.x * t,
      a.y * (1 - s) * (1 - t) + b.y * s * (1 - t) + c.y * t,
      a.z * (1 - s) * (1 - t) + b.z * s * (1 - t) + c.z * t,
    );
    const swell = 0.13 * Math.sin(s * Math.PI) * Math.sin(t * Math.PI);
    p.z += swell;
    return p;
  };

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const s0 = col / cols;
      const s1 = (col + 1) / cols;
      const t0 = row / rows;
      const t1 = (row + 1) / rows;
      const p00 = pointAt(s0, t0);
      const p10 = pointAt(s1, t0);
      const p11 = pointAt(s1, t1);
      const p01 = pointAt(s0, t1);
      const hex = col % 2 === 0 ? SAIL_A : SAIL_B;

      pushVertex(p00, hex);
      pushVertex(p10, hex);
      pushVertex(p11, hex);

      pushVertex(p00, hex);
      pushVertex(p11, hex);
      pushVertex(p01, hex);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function addSlantYard(
  parts: THREE.BufferGeometry[],
  from: THREE.Vector3,
  to: THREE.Vector3,
): void {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const geo = new THREE.CylinderGeometry(0.009, 0.009, length, 6);
  const direction = new THREE.Vector3(dx, dy, dz).normalize();
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    direction,
  );
  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(
      (from.x + to.x) / 2,
      (from.y + to.y) / 2,
      (from.z + to.z) / 2,
    ),
    quat,
    new THREE.Vector3(1, 1, 1),
  );
  geo.applyMatrix4(matrix);
  parts.push(painted(geo, WOOD, 0.03, length * 100 + 77));
}

function buildJibGeometry(): THREE.BufferGeometry {
  // Triangle from bowsprit to the fore mast:
  // (.17, .52, -.06), (-.20, .86, -.36), (-.14, .42, 0)
  const a = new THREE.Vector3(0.17, 0.52, -0.06);
  const b = new THREE.Vector3(-0.2, 0.86, -0.36);
  const c = new THREE.Vector3(-0.14, 0.42, 0);
  const positions: number[] = [];
  const colors: number[] = [];
  const tint = new THREE.Color();

  const pushVertex = (p: THREE.Vector3): void => {
    positions.push(p.x, p.y, p.z);
    tint.setHex(JIB_COLOR);
    colors.push(tint.r, tint.g, tint.b);
  };

  // Subdivide a bit and add swell toward +z.
  const rows = 6;
  const cols = 6;
  const pointAt = (s: number, t: number): THREE.Vector3 => {
    const p = new THREE.Vector3(
      a.x * (1 - s) * (1 - t) + c.x * s * (1 - t) + b.x * t,
      a.y * (1 - s) * (1 - t) + c.y * s * (1 - t) + b.y * t,
      a.z * (1 - s) * (1 - t) + c.z * s * (1 - t) + b.z * t,
    );
    p.z += 0.06 * Math.sin(s * Math.PI) * Math.sin(t * Math.PI);
    return p;
  };

  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const s0 = col / cols;
      const s1 = (col + 1) / cols;
      const t0 = row / rows;
      const t1 = (row + 1) / rows;
      const p00 = pointAt(s0, t0);
      const p10 = pointAt(s1, t0);
      const p11 = pointAt(s1, t1);
      const p01 = pointAt(s0, t1);
      pushVertex(p00);
      pushVertex(p10);
      pushVertex(p11);
      pushVertex(p00);
      pushVertex(p11);
      pushVertex(p01);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function buildBowspritGeometry(): THREE.BufferGeometry {
  // Spar .36 long, rising to the right, from (-.08, .38) to (.24, .53).
  const from = new THREE.Vector3(-0.08, 0.38, 0);
  const to = new THREE.Vector3(0.24, 0.53, 0);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const length = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const geo = new THREE.CylinderGeometry(0.016, 0.022, length, 7);
  const direction = new THREE.Vector3(dx, dy, dz).normalize();
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    direction,
  );
  const matrix = new THREE.Matrix4().compose(
    new THREE.Vector3(
      (from.x + to.x) / 2,
      (from.y + to.y) / 2,
      (from.z + to.z) / 2,
    ),
    quat,
    new THREE.Vector3(1, 1, 1),
  );
  geo.applyMatrix4(matrix);
  return painted(geo, WOOD, 0.03, 444);
}

export function createRig(): Rig {
  const group = new THREE.Group();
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

  const sailMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.9,
      side: THREE.DoubleSide,
      emissive: 0x6e5a40,
      emissiveIntensity: 0.5,
    }),
  );

  const woodMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.85,
      metalness: 0.02,
    }),
  );

  const mastGroups = new Map<MastName, THREE.Group>();
  const sailMeshes: THREE.Mesh[] = [];

  for (const mast of MASTS) {
    const mastGroup = new THREE.Group();
    mastGroup.position.set(mast.x, mast.footY, 0);
    mastGroup.rotation.x = LEAN;
    group.add(mastGroup);
    mastGroups.set(mast.name, mastGroup);

    const woodParts: THREE.BufferGeometry[] = [];
    addTaperedMast(woodParts, mast.length);
    addMastRopes(woodParts, mast);

    if (mast.name === "fore") {
      addBowspritRope(woodParts, mast);
    }

    // Yards and sail geometries
    const sailParts: THREE.BufferGeometry[] = [];
    if (mast.name === "main" || mast.name === "fore") {
      const defs = SQUARE_SAILS[mast.name];
      for (const def of defs) {
        addYard(woodParts, def.widthTop, def.lowerEdgeY + def.height);
        sailParts.push(buildSquareSailGeometry(def));
      }
    } else {
      // Mizzen
      const mizzenGeo = buildMizzenSailGeometry();
      sailParts.push(mizzenGeo);
      addSlantYard(
        woodParts,
        new THREE.Vector3(0.16, 0.16, 0),
        new THREE.Vector3(-0.12, 0.66, 0),
      );
    }

    const woodGeometry = trackGeo(joined(woodParts));
    const woodMesh = new THREE.Mesh(woodGeometry, woodMat);
    woodMesh.castShadow = true;
    woodMesh.receiveShadow = true;
    mastGroup.add(woodMesh);

    const sailGeometry = trackGeo(joined(sailParts));
    const sailMesh = new THREE.Mesh(sailGeometry, sailMat);
    sailMesh.castShadow = true;
    sailMesh.receiveShadow = true;
    mastGroup.add(sailMesh);
    sailMeshes.push(sailMesh);
  }

  // Jib + bowsprit group at x 0.55 * stretch
  const jibGroup = new THREE.Group();
  jibGroup.position.set(0.55, 0, 0);
  group.add(jibGroup);

  const bowspritGeometry = trackGeo(buildBowspritGeometry());
  const bowspritMesh = new THREE.Mesh(bowspritGeometry, woodMat);
  bowspritMesh.castShadow = true;
  bowspritMesh.receiveShadow = true;
  jibGroup.add(bowspritMesh);

  const jibGeometry = trackGeo(buildJibGeometry());
  const jibMesh = new THREE.Mesh(jibGeometry, sailMat);
  jibMesh.castShadow = true;
  jibMesh.receiveShadow = true;
  jibGroup.add(jibMesh);
  sailMeshes.push(jibMesh);

  let reducedMotion: boolean | null = null;

  function update(time: number, stretch: number): void {
    reducedMotion = prefersReducedMotion();

    for (const mast of MASTS) {
      const mastGroup = mastGroups.get(mast.name);
      if (mastGroup) {
        mastGroup.position.x = mast.x * stretch;
      }
    }
    jibGroup.position.x = 0.55 * stretch;

    if (reducedMotion) {
      for (const sail of sailMeshes) {
        sail.scale.set(1, 1, 1);
      }
      return;
    }

    // Sails breathe by 3% in a light breeze.
    for (let i = 0; i < sailMeshes.length; i += 1) {
      const phase = i * 0.35;
      const s = 1 + Math.sin(time * 1.6 + phase) * 0.03;
      sailMeshes[i].scale.set(
        s,
        1 + (s - 1) * 0.2,
        1 + Math.sin(time * 1.2 + phase) * 0.02,
      );
    }
  }

  function dispose(): void {
    for (const geo of geometries) {
      geo.dispose();
    }
    for (const mat of materials) {
      mat.dispose();
    }
  }

  return { group, update, dispose };
}
