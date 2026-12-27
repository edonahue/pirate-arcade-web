import * as THREE from "three";
import { shapeFor, toWorld, type Field } from "./camera";
import { hash, joined, painted } from "./paint";

export interface Deck {
  update(field: Field): void;
  dispose(): void;
}

const SLAB_COLS = 14;
const SLAB_ROWS = 9;
const GAP = 0.025;
const SLAB_THICK = 0.12;
const SLAB_COLOR = 0x51606e;
const KERB_COLOR = 0xb9ae98;

function boundsFor(field: Field): {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
} {
  const tall = shapeFor(field.width, field.height) === "tall";
  const x1 = tall ? 4 : 124;
  const x2 = tall ? 892 : 1472;
  const y1 = tall ? 122 : 92;
  const y2 = tall ? 466 : 274;
  const [minX, minZ] = toWorld(field, x1, y1);
  const [maxX, maxZ] = toWorld(field, x2, y2);
  return { minX, maxX, minZ, maxZ };
}

export function createDeck(scene: THREE.Scene): Deck {
  let mesh: THREE.Mesh | null = null;
  let material: THREE.MeshStandardMaterial | null = null;
  let lastFieldW = -1;

  function disposeBuilt(): void {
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
    disposeBuilt();

    const { minX, maxX, minZ, maxZ } = boundsFor(field);
    const totalW = maxX - minX;
    const totalD = maxZ - minZ;
    const slabW = (totalW - (SLAB_COLS - 1) * GAP) / SLAB_COLS;
    const slabD = (totalD - (SLAB_ROWS - 1) * GAP) / SLAB_ROWS;

    const parts: THREE.BufferGeometry[] = [];

    for (let row = 0; row < SLAB_ROWS; row += 1) {
      for (let col = 0; col < SLAB_COLS; col += 1) {
        const cx = minX + col * (slabW + GAP) + slabW / 2;
        const cz = minZ + row * (slabD + GAP) + slabD / 2;
        const jitterY = (hash(row * 31 + col * 17 + 7) * 2 - 1) * 0.03;
        const cy = -0.1 + jitterY;
        const geo = new THREE.BoxGeometry(slabW, SLAB_THICK, slabD);
        geo.translate(cx, cy, cz);
        parts.push(painted(geo, SLAB_COLOR, 0.22, row * SLAB_COLS + col + 1));
      }
    }

    // Kerb along the near edge (+z side).
    const kerbW = totalW + 0.16;
    const kerbD = 0.1;
    const kerbH = 0.2;
    const kerbCx = (minX + maxX) / 2;
    const kerbCy = -0.04;
    const kerbCz = maxZ + kerbD / 2;
    const kerb = new THREE.BoxGeometry(kerbW, kerbH, kerbD);
    kerb.translate(kerbCx, kerbCy, kerbCz);
    parts.push(painted(kerb, KERB_COLOR, 0.22, 999));

    const geometry = joined(parts);
    material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.92,
    });
    mesh = new THREE.Mesh(geometry, material);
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
    disposeBuilt();
  }

  return { update, dispose };
}
