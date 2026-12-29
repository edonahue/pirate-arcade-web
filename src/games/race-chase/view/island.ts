import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Course } from "../core/course";

export interface Island {
  meshes: THREE.Mesh[];
  dispose(): void;
}

const BEACH_WIDTH = 150;
const BEACH_DEPTH = 90;
const BEACH_HEIGHT = 2.2;
const SAND_COLOR = 0xd8c08a;
const RIDGE_COLOR = 0x5d7048;
const PEAK_COLOR = 0x4b5e40;
const TRUNK_COLOR = 0x6b4f33;
const LEAF_COLOR = 0x4a6a34;
const CHEST_WOOD_COLOR = 0x6b4a2b;
const BRASS_COLOR = 0xc9962e;
const GOLD_COLOR = 0xf0b73e;
const CREAM_COLOR = 0xf3ead6;
const RUST_COLOR = 0xb5432a;
const ROPE_COLOR = 0x3f3528;

function disposeMaterial(material: THREE.Material | THREE.Material[]): void {
  if (Array.isArray(material)) {
    for (const m of material) {
      m.dispose();
    }
  } else {
    material.dispose();
  }
}

function merged(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const geometry = mergeGeometries(parts, false);
  for (const part of parts) {
    part.dispose();
  }
  if (!geometry) {
    throw new Error("island merge failed");
  }
  return geometry;
}

function cylinderBetween(
  parts: THREE.BufferGeometry[],
  a: THREE.Vector3,
  b: THREE.Vector3,
  radiusBottom: number,
  radiusTop: number,
  radialSegments = 6,
): void {
  const dir = new THREE.Vector3().subVectors(b, a);
  const length = dir.length();
  if (length <= 0) {
    return;
  }
  const geometry = new THREE.CylinderGeometry(
    radiusTop,
    radiusBottom,
    length,
    radialSegments,
  );
  geometry.translate(0, length / 2, 0);
  const up = new THREE.Vector3(0, 1, 0);
  geometry.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(up, dir.normalize()),
  );
  geometry.translate(a.x, a.y, a.z);
  parts.push(geometry);
}

function landGeometry(
  width: number,
  depth: number,
  height: number,
  crags: number,
  phase: number,
): THREE.BufferGeometry {
  const geometry = new THREE.PlaneGeometry(width, depth, 40, 24);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i += 1) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const u = x / (width / 2);
    const v = z / (depth / 2);
    const inside = Math.max(0, 1 - u * u - v * v);
    const lift = Math.pow(inside, 0.8);
    let y = -1.2 + height * lift;
    if (crags > 0 && lift > 0) {
      const waves =
        Math.sin(x * 0.17 + z * 0.11 + phase) +
        0.6 * Math.sin(x * 0.09 - z * 0.23 + phase * 1.7) +
        0.5 * Math.cos(z * 0.29 + x * 0.13 + phase * 2.3);
      y += (waves / 2.1) * height * crags * lift;
    }
    position.setY(i, y);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

function beachSurface(x: number, s: number, e: number): number {
  const u = x / (BEACH_WIDTH / 2);
  const v = (e - s) / (BEACH_DEPTH / 2);
  const inside = Math.max(0, 1 - u * u - v * v);
  return -1.2 + BEACH_HEIGHT * Math.pow(inside, 0.8);
}

function makeMesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  s: number,
  x: number,
  y = 0,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, -s);
  mesh.userData = { s, x };
  return mesh;
}

export function buildIsland(course: Course): Island {
  const meshes: THREE.Mesh[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const e = course.length + 60;

  const track = <T extends THREE.BufferGeometry>(geometry: T): T => {
    geometries.push(geometry);
    return geometry;
  };
  const material = <T extends THREE.Material>(mat: T): T => {
    materials.push(mat);
    return mat;
  };

  const sandMaterial = material(
    new THREE.MeshStandardMaterial({
      color: SAND_COLOR,
      roughness: 0.95,
      metalness: 0,
    }),
  );
  const ridgeMaterial = material(
    new THREE.MeshStandardMaterial({
      color: RIDGE_COLOR,
      roughness: 1,
      metalness: 0,
      flatShading: true,
    }),
  );
  const peakMaterial = material(
    new THREE.MeshStandardMaterial({
      color: PEAK_COLOR,
      roughness: 1,
      metalness: 0,
      flatShading: true,
    }),
  );
  const trunkMaterial = material(
    new THREE.MeshStandardMaterial({
      color: TRUNK_COLOR,
      roughness: 0.95,
      metalness: 0,
    }),
  );
  const leafMaterial = material(
    new THREE.MeshStandardMaterial({
      color: LEAF_COLOR,
      emissive: new THREE.Color(LEAF_COLOR),
      emissiveIntensity: 0.12,
      roughness: 0.85,
      metalness: 0,
      side: THREE.DoubleSide,
    }),
  );
  const woodMaterial = material(
    new THREE.MeshStandardMaterial({
      color: CHEST_WOOD_COLOR,
      roughness: 0.9,
      metalness: 0.02,
    }),
  );
  const brassMaterial = material(
    new THREE.MeshStandardMaterial({
      color: BRASS_COLOR,
      roughness: 0.5,
      metalness: 0.35,
    }),
  );
  const goldMaterial = material(
    new THREE.MeshStandardMaterial({
      color: GOLD_COLOR,
      emissive: new THREE.Color(GOLD_COLOR),
      emissiveIntensity: 0.5,
      roughness: 0.4,
      metalness: 0.35,
    }),
  );
  const ropeMaterial = material(
    new THREE.MeshStandardMaterial({
      color: ROPE_COLOR,
      roughness: 1,
      metalness: 0,
    }),
  );
  const creamMaterial = material(
    new THREE.MeshStandardMaterial({
      color: CREAM_COLOR,
      roughness: 0.8,
      metalness: 0,
      side: THREE.DoubleSide,
    }),
  );
  const rustMaterial = material(
    new THREE.MeshStandardMaterial({
      color: RUST_COLOR,
      roughness: 0.8,
      metalness: 0,
      side: THREE.DoubleSide,
    }),
  );

  // Beach, ridge and peak.
  meshes.push(
    makeMesh(
      track(landGeometry(BEACH_WIDTH, BEACH_DEPTH, BEACH_HEIGHT, 0, 1.3)),
      sandMaterial,
      e,
      0,
    ),
    makeMesh(
      track(landGeometry(96, 60, 34, 0.45, 4.1)),
      ridgeMaterial,
      e + 22,
      -16,
    ),
    makeMesh(
      track(landGeometry(60, 50, 52, 0.4, 7.7)),
      peakMaterial,
      e + 40,
      18,
    ),
  );

  // Nine palms along the front of the beach.
  const trunkParts: THREE.BufferGeometry[] = [];
  const leafPositions: number[] = [];
  const leafIndices: number[] = [];

  for (let i = 0; i < 9; i += 1) {
    const x = -44 + i * 11;
    const s = Math.min(
      e - 16,
      Math.max(
        e - 26,
        e - 26 + 10 * (Math.abs(x) / 44) + 1.2 * Math.sin(i * 2.1),
      ),
    );
    const ground = beachSurface(x, s, e);
    const height = 8 + 3 * (0.5 + 0.5 * Math.sin(i * 1.7 + 0.4));
    const localZ = e - s;
    const bendX = Math.sin(i * 0.9 + 0.3) * 1.1;
    const bendZ = Math.cos(i * 1.4) * 0.8;
    const base = new THREE.Vector3(x, ground - 0.3, localZ);
    const tip = new THREE.Vector3(
      x + bendX,
      ground - 0.3 + height,
      localZ + bendZ,
    );
    const control = new THREE.Vector3(
      x + bendX * 0.35,
      ground - 0.3 + height * 0.55,
      localZ + bendZ * 0.35,
    );
    const segments = 5;
    const points: THREE.Vector3[] = [];
    for (let k = 0; k <= segments; k += 1) {
      const t = k / segments;
      const a = (1 - t) * (1 - t);
      const b = 2 * (1 - t) * t;
      const c = t * t;
      points.push(
        new THREE.Vector3(
          a * base.x + b * control.x + c * tip.x,
          a * base.y + b * control.y + c * tip.y,
          a * base.z + b * control.z + c * tip.z,
        ),
      );
    }
    for (let k = 0; k < segments; k += 1) {
      const t0 = k / segments;
      const t1 = (k + 1) / segments;
      cylinderBetween(
        trunkParts,
        points[k],
        points[k + 1],
        0.5 - 0.2 * t0,
        0.5 - 0.2 * t1,
        6,
      );
    }

    const top = points[segments];
    for (let j = 0; j < 7; j += 1) {
      const angle = (j * Math.PI * 2) / 7 + i * 0.37 + 0.2;
      const length = 5.2 + 1.7 * (0.5 + 0.5 * Math.sin(i * 1.9 + j * 1.3));
      const droop = 3.2 + 0.9 * (0.5 + 0.5 * Math.cos(i * 1.1 + j * 2.2));
      const rise = 1.1 + 0.4 * Math.sin(i * 0.7 + j * 0.9);
      const dirX = Math.cos(angle);
      const dirZ = Math.sin(angle);
      const sideX = -dirZ;
      const sideZ = dirX;
      const first = leafPositions.length / 3;
      const leafSegments = 6;
      for (let k = 0; k <= leafSegments; k += 1) {
        const t = k / leafSegments;
        const reach = length * t;
        const cx = top.x + dirX * reach;
        const cz = top.z + dirZ * reach;
        const cy = top.y + 0.25 + rise * t - droop * t * t;
        const halfWidth = 0.07 + 0.9 * Math.sin(Math.PI * Math.pow(t, 0.85));
        leafPositions.push(
          cx - sideX * halfWidth,
          cy,
          cz - sideZ * halfWidth,
          cx + sideX * halfWidth,
          cy,
          cz + sideZ * halfWidth,
        );
      }
      for (let k = 0; k < leafSegments; k += 1) {
        const a = first + k * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        leafIndices.push(a, b, c, b, d, c);
      }
    }
  }

  meshes.push(
    makeMesh(track(merged(trunkParts)), trunkMaterial, e, 0),
    makeMesh(
      track(
        (() => {
          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute(
            "position",
            new THREE.Float32BufferAttribute(leafPositions, 3),
          );
          geometry.setIndex(leafIndices);
          geometry.computeVertexNormals();
          return geometry;
        })(),
      ),
      leafMaterial,
      e,
      0,
    ),
  );

  // Treasure chest on the sand, open with glowing gold.
  {
    const chestS = e - 30;
    const chestY = beachSurface(0, chestS, e) + 0.02;
    const woodParts: THREE.BufferGeometry[] = [];
    const brassParts: THREE.BufferGeometry[] = [];
    const goldParts: THREE.BufferGeometry[] = [];
    const lidAngle = -1.85;
    const hingeY = 1.8;
    const hingeZ = -1.1;

    const body = new THREE.BoxGeometry(5, 1.8, 2.2);
    body.translate(0, 0.9, 0);
    woodParts.push(body);

    const lid = new THREE.BoxGeometry(5, 0.32, 2.2);
    lid.translate(0, 0, 1.1);
    lid.rotateX(lidAngle);
    lid.translate(0, hingeY, hingeZ);
    woodParts.push(lid);

    for (const bandX of [-1.8, 0, 1.8]) {
      const band = new THREE.BoxGeometry(0.22, 1.84, 2.26);
      band.translate(bandX, 0.92, 0);
      brassParts.push(band);

      const lidBand = new THREE.BoxGeometry(0.22, 0.4, 2.26);
      lidBand.translate(bandX, 0, 1.1);
      lidBand.rotateX(lidAngle);
      lidBand.translate(0, hingeY, hingeZ);
      brassParts.push(lidBand);
    }

    const lock = new THREE.BoxGeometry(0.7, 0.85, 0.25);
    lock.translate(0, 1.15, 1.18);
    brassParts.push(lock);

    const mound = new THREE.SphereGeometry(1, 14, 8);
    mound.scale(1.8, 0.5, 0.8);
    mound.translate(0, 1.75, 0.05);
    goldParts.push(mound);
    for (let i = 0; i < 22; i += 1) {
      const coin = new THREE.CylinderGeometry(0.32, 0.32, 0.09, 10);
      const fractionX = (i * 0.61803398875) % 1;
      const fractionZ = (i * 0.38196601125) % 1;
      coin.rotateZ(Math.sin(i * 2.1) * 0.3);
      coin.rotateX(Math.cos(i * 1.3) * 0.25);
      coin.translate(
        -1.6 + 3.2 * fractionX,
        1.95 + 0.3 * Math.sin(i * 1.7),
        -0.5 + 1.1 * fractionZ,
      );
      goldParts.push(coin);
    }

    meshes.push(
      makeMesh(track(merged(woodParts)), woodMaterial, chestS, 0, chestY),
      makeMesh(track(merged(brassParts)), brassMaterial, chestS, 0, chestY),
      makeMesh(track(merged(goldParts)), goldMaterial, chestS, 0, chestY),
    );
  }

  // Broken pier beside the chest, reaching out into the water.
  {
    const pierS = e - 35;
    const pierX = 11;
    const woodParts: THREE.BufferGeometry[] = [];
    const deckY = 1.15;

    for (let i = 0; i < 8; i += 1) {
      if (i === 5) {
        continue;
      }
      const z = -10 + i * 2.85;
      const plank = new THREE.BoxGeometry(
        3.6 + 0.4 * Math.sin(i * 1.9),
        0.16,
        1.55,
      );
      plank.rotateY(0.06 * Math.sin(i * 1.4 + 0.3));
      plank.translate(0.15 * Math.sin(i * 2.3), deckY, z);
      woodParts.push(plank);
    }

    for (let i = 0; i < 5; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      const z = -9 + i * 4.6;
      const base = new THREE.Vector3(
        side * (1.65 + 0.2 * Math.sin(i * 1.3)),
        -1.7,
        z,
      );
      const top = new THREE.Vector3(
        side * 1.6 + 0.5 * Math.sin(i * 1.7),
        deckY + 0.45,
        z + 0.45 * Math.cos(i * 1.1),
      );
      cylinderBetween(woodParts, base, top, 0.24, 0.17, 6);
    }

    meshes.push(makeMesh(track(merged(woodParts)), woodMaterial, pierS, pierX));
  }

  // Finish line: two tall poles, a sagging rope and alternating pennants.
  {
    const finishS = course.length;
    const poleParts: THREE.BufferGeometry[] = [];
    for (const poleX of [-20, 20]) {
      const pole = new THREE.CylinderGeometry(0.2, 0.28, 11, 8);
      pole.translate(poleX, 5.5, 0);
      poleParts.push(pole);
    }
    meshes.push(makeMesh(track(merged(poleParts)), woodMaterial, finishS, 0));

    const linePoint = (x: number): THREE.Vector3 =>
      new THREE.Vector3(x, 10.85 - 0.55 * (1 - (x / 20) * (x / 20)), 0);
    const ropeParts: THREE.BufferGeometry[] = [];
    const steps = 12;
    for (let i = 0; i < steps; i += 1) {
      const x0 = -20 + (40 * i) / steps;
      const x1 = -20 + (40 * (i + 1)) / steps;
      cylinderBetween(ropeParts, linePoint(x0), linePoint(x1), 0.07, 0.07, 5);
    }
    meshes.push(makeMesh(track(merged(ropeParts)), ropeMaterial, finishS, 0));

    const creamParts: THREE.BufferGeometry[] = [];
    const rustParts: THREE.BufferGeometry[] = [];
    const pennantCount = 16;
    for (let i = 0; i < pennantCount; i += 1) {
      const x = -18.5 + (37 * i) / (pennantCount - 1);
      const top = linePoint(x);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute(
        "position",
        new THREE.Float32BufferAttribute(
          [-0.55, 0, 0, 0.55, 0, 0, 0, -0.85, 0],
          3,
        ),
      );
      geometry.computeVertexNormals();
      geometry.translate(x, top.y, 0.04);
      (i % 2 === 0 ? creamParts : rustParts).push(geometry);
    }
    meshes.push(
      makeMesh(track(merged(creamParts)), creamMaterial, finishS, 0),
      makeMesh(track(merged(rustParts)), rustMaterial, finishS, 0),
    );
  }

  function dispose(): void {
    for (const mesh of meshes) {
      mesh.removeFromParent();
    }
    for (const geometry of geometries) {
      geometry.dispose();
    }
    for (const mat of materials) {
      disposeMaterial(mat);
    }
    meshes.length = 0;
    geometries.length = 0;
    materials.length = 0;
  }

  return { meshes, dispose };
}

export const createIsland = buildIsland;
