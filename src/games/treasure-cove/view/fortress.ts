import * as THREE from "three";
import type { BrickState } from "../core/match";
import { toWorld, type Field } from "./camera";
import { joined, painted } from "./paint";

export interface Fortress {
  update(bricks: readonly BrickState[], field: Field): void;
  dispose(): void;
}

type Part = {
  mesh: THREE.InstancedMesh;
  max: number;
};

type BrickInfo = {
  kind: BrickState["kind"];
  health: number;
  row: number;
  col: number;
  wx: number;
  wz: number;
  bw: number;
  bd: number;
};

const GAP = 0.008;
const MAX_BRICKS = 80;
const KEG_HEIGHT = 0.62;
const KEG_LID_HEIGHT = 0.05;
const BOX_H = 0.34;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function stoneShade(row: number, col: number): number {
  const v = ((row * 7 + col * 13) % 5) - 2;
  return 1 + v * 0.045;
}

function stoneHeight(row: number, col: number): number {
  const t = ((row * 11 + col * 17) % 7) / 6;
  return 0.42 + (t * 2 - 1) * 0.03;
}

function makeSlantedBlockGeometry(): THREE.BufferGeometry {
  // Unit cube centered at origin: sides straight up to 84% of height,
  // then lean in by .07 to a smaller flat top. Winding outward.
  const midY = -0.5 + 0.84;
  const topY = 0.5;
  const inset = 0.07;

  const geo = new THREE.BoxGeometry(1, 1, 1, 1, 2, 1);
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i += 1) {
    const y = pos.getY(i);
    if (Math.abs(y) < 0.01) {
      // Middle subdivision ring: move to 84% height.
      pos.setY(i, midY);
    } else if (y > 0.49) {
      // Top vertices: keep at top but lean in.
      pos.setY(i, topY);
      const x = pos.getX(i);
      const z = pos.getZ(i);
      if (x > 0.1) pos.setX(i, x - inset);
      if (x < -0.1) pos.setX(i, x + inset);
      if (z > 0.1) pos.setZ(i, z - inset);
      if (z < -0.1) pos.setZ(i, z + inset);
    }
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function makeCrackTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.clearRect(0, 0, 64, 64);
    ctx.strokeStyle = "rgba(20, 18, 18, 0.95)";
    ctx.lineWidth = 7;
    ctx.lineJoin = "miter";
    ctx.lineCap = "square";
    ctx.beginPath();
    ctx.moveTo(8, 20);
    ctx.lineTo(20, 40);
    ctx.lineTo(32, 22);
    ctx.lineTo(44, 42);
    ctx.lineTo(56, 24);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function makeBulgedBarrelGeometry(): THREE.BufferGeometry {
  // Unit cylinder (y -0.5..0.5). 10% thicker in the middle than at the ends.
  const geo = new THREE.CylinderGeometry(1, 1, 1, 12, 4);
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const y = pos.getY(i);
    const t = 1 - Math.abs(y) * 2; // 0 at ends, 1 at middle
    const s = 1 + 0.1 * Math.max(0, t);
    pos.setX(i, pos.getX(i) * s);
    pos.setZ(i, pos.getZ(i) * s);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function buildKegBarrelGeometry(): THREE.BufferGeometry {
  // Merged in unit-barrel space (y -0.5..0.5 is the barrel body, radius 1).
  // Instance is scaled by (r, barrelH, r) and positioned at barrel center.
  const parts: THREE.BufferGeometry[] = [];
  const barrel = makeBulgedBarrelGeometry();
  parts.push(painted(barrel, 0xe0453a, 0.03, 50));

  const barrelH = KEG_HEIGHT - KEG_LID_HEIGHT; // 0.57
  const lidHUnit = KEG_LID_HEIGHT / barrelH;
  const lidY = 0.5 + lidHUnit / 2;
  const lidR = 0.92;

  // Round lid on top.
  const lid = new THREE.CylinderGeometry(lidR, lidR, lidHUnit, 14);
  lid.translate(0, lidY, 0);
  parts.push(painted(lid, 0xe8b98a, 0.03, 51));

  // Dark hole in the lid.
  const hole = new THREE.CylinderGeometry(0.26, 0.26, lidHUnit * 0.35, 10);
  hole.translate(0, lidY + lidHUnit * 0.38, 0);
  parts.push(painted(hole, 0x2a1a12, 0.02, 52));

  return joined(parts);
}

function buildTreasureChestGeometry(): THREE.BufferGeometry {
  // Merged in unit-brick space: X/Z span -0.5..0.5 (scaled by bw/bd),
  // Y is absolute (instance scaled by 1 in Y).
  const parts: THREE.BufferGeometry[] = [];

  // Box
  const box = new THREE.BoxGeometry(1, BOX_H, 1);
  box.translate(0, BOX_H / 2, 0);
  parts.push(painted(box, 0x8a4a34, 0.04, 10));

  // Darker rim (frame of 4 strips at top edge of the box).
  const rimH = 0.04;
  const rimY = BOX_H - rimH / 2;
  const rimT = 0.08;
  const outer = 1.04;
  const innerD = outer - rimT * 2;

  const rimFront = new THREE.BoxGeometry(outer, rimH, rimT);
  rimFront.translate(0, rimY, outer / 2 - rimT / 2);
  parts.push(painted(rimFront, 0x5a2e20, 0.03, 11));

  const rimBack = new THREE.BoxGeometry(outer, rimH, rimT);
  rimBack.translate(0, rimY, -(outer / 2 - rimT / 2));
  parts.push(painted(rimBack, 0x5a2e20, 0.03, 12));

  const rimLeft = new THREE.BoxGeometry(rimT, rimH, innerD);
  rimLeft.translate(-(outer / 2 - rimT / 2), rimY, 0);
  parts.push(painted(rimLeft, 0x5a2e20, 0.03, 13));

  const rimRight = new THREE.BoxGeometry(rimT, rimH, innerD);
  rimRight.translate(outer / 2 - rimT / 2, rimY, 0);
  parts.push(painted(rimRight, 0x5a2e20, 0.03, 14));

  // Two gold bands around it, 9% of its width, at 30% left/right of middle.
  const bandW = 0.09;
  const bandH = BOX_H + 0.02;
  const bandD = 1.06;
  const bandX = 0.3;
  for (const side of [-1, 1]) {
    const band = new THREE.BoxGeometry(bandW, bandH, bandD);
    band.translate(side * bandX, bandH / 2, 0);
    parts.push(painted(band, 0xc9a65a, 0.02, 20 + side));
  }

  // Open lid standing behind the box, leaning back.
  // Hinge at back top edge of box (y = BOX_H, z = -0.5).
  const lidW = 1.04;
  const lidLen = 0.22;
  const lidThick = 0.05;
  const lean = -0.5; // radians, tilts top backward (-z)

  const lidGeo = new THREE.BoxGeometry(lidW, lidLen, lidThick);
  lidGeo.translate(0, lidLen / 2, -lidThick / 2);
  lidGeo.rotateX(lean);
  lidGeo.translate(0, BOX_H, -0.5);
  parts.push(painted(lidGeo, 0x8a4a34, 0.04, 30));

  // Gold edge on the lid (top/front edge of the leaning lid).
  const edgeGeo = new THREE.BoxGeometry(lidW + 0.02, 0.04, lidThick + 0.02);
  edgeGeo.translate(0, lidLen - 0.02, -lidThick / 2);
  edgeGeo.rotateX(lean);
  edgeGeo.translate(0, BOX_H, -0.5);
  parts.push(painted(edgeGeo, 0xc9a65a, 0.02, 31));

  return joined(parts);
}

export function createFortress(scene: THREE.Scene): Fortress {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const parts: Part[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    geometries.push(geo);
    return geo;
  };
  const trackMat = <T extends THREE.Material>(mat: T): T => {
    materials.push(mat);
    return mat;
  };
  const trackTex = <T extends THREE.Texture>(tex: T): T => {
    textures.push(tex);
    return tex;
  };

  const boxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
  const slantedGeo = trackGeo(makeSlantedBlockGeometry());
  const hoopGeo = trackGeo(new THREE.TorusGeometry(1, 0.22, 8, 16));
  const crackPlaneGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  const fuseGeo = trackGeo(new THREE.SphereGeometry(1, 8, 8));

  const kegBarrelGeo = trackGeo(buildKegBarrelGeometry());
  const treasureChestGeo = trackGeo(buildTreasureChestGeometry());
  const goldHeapGeo = trackGeo(new THREE.IcosahedronGeometry(1, 1));
  const coinGeo = trackGeo(new THREE.CylinderGeometry(0.05, 0.05, 0.015, 10));

  const stoneBlockMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.88,
      metalness: 0.04,
    }),
  );
  const stoneBattlementMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.04,
    }),
  );
  const reinforcedMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x46566a,
      roughness: 0.76,
      metalness: 0.12,
    }),
  );
  const bandMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xc9a65a,
      roughness: 0.45,
      metalness: 0.45,
    }),
  );
  const crackTex = trackTex(makeCrackTexture());
  const crackMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: crackTex,
      transparent: true,
      depthWrite: false,
    }),
  );
  const barrelMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.72,
      metalness: 0.06,
    }),
  );
  const hoopMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x1d232b,
      roughness: 0.55,
      metalness: 0.35,
    }),
  );
  const fuseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffb03a,
      emissive: 0xff8a1a,
      emissiveIntensity: 1.0,
      roughness: 0.4,
      metalness: 0.1,
    }),
  );
  const treasureChestMat = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.12,
    }),
  );
  const goldHeapMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xf2c14e,
      emissive: 0xc07a10,
      emissiveIntensity: 1.3,
      roughness: 0.38,
      metalness: 0.35,
      flatShading: true,
    }),
  );
  const coinMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffd76a,
      roughness: 0.35,
      metalness: 0.55,
    }),
  );

  function makePart(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    max: number,
  ): Part {
    const mesh = new THREE.InstancedMesh(geometry, material, max);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.count = 0;
    mesh.visible = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
    const part = { mesh, max };
    parts.push(part);
    return part;
  }

  const stoneBlocks = makePart(slantedGeo, stoneBlockMat, MAX_BRICKS);
  const stoneBattlements = makePart(boxGeo, stoneBattlementMat, MAX_BRICKS * 2);
  const reinforcedBlocks = makePart(slantedGeo, reinforcedMat, MAX_BRICKS);
  const reinforcedBands = makePart(boxGeo, bandMat, MAX_BRICKS * 2);
  const reinforcedCracks = makePart(crackPlaneGeo, crackMat, MAX_BRICKS);
  reinforcedCracks.mesh.castShadow = false;
  const kegBarrels = makePart(kegBarrelGeo, barrelMat, MAX_BRICKS * 2);
  const kegHoops = makePart(hoopGeo, hoopMat, MAX_BRICKS * 4);
  const kegFuses = makePart(fuseGeo, fuseMat, MAX_BRICKS);
  const treasureChests = makePart(
    treasureChestGeo,
    treasureChestMat,
    MAX_BRICKS,
  );
  const treasureGold = makePart(goldHeapGeo, goldHeapMat, MAX_BRICKS);
  const treasureCoins = makePart(coinGeo, coinMat, MAX_BRICKS * 7);

  const m = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const identityQuat = new THREE.Quaternion();
  const color = new THREE.Color();

  // Hoop: torus lies in XZ plane, hole along Y for an upright barrel.
  const hoopQuat = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(Math.PI / 2, 0, 0),
  );
  // Crack plane: default faces +Z, rotate to face +Y.
  const crackQuat = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(-Math.PI / 2, 0, 0),
  );

  // Deterministic coin orientations (5-7 coins per treasure, different angles).
  const coinQuats: THREE.Quaternion[] = [];
  const coinTilts: ReadonlyArray<readonly [number, number, number]> = [
    [Math.PI / 2, 0.1, 0.2],
    [Math.PI / 2 - 0.25, 0.8, -0.15],
    [Math.PI / 2 + 0.2, 1.5, 0.35],
    [Math.PI / 2 - 0.1, 2.2, -0.25],
    [Math.PI / 2 + 0.3, 2.9, 0.1],
    [Math.PI / 2 - 0.2, 0.5, -0.35],
    [Math.PI / 2 + 0.15, 1.9, 0.25],
  ];
  for (const [rx, ry, rz] of coinTilts) {
    coinQuats.push(
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    );
  }

  let lastSignature = "";

  function setInstance(
    part: Part,
    index: number,
    px: number,
    py: number,
    pz: number,
    sx: number,
    sy: number,
    sz: number,
    q: THREE.Quaternion,
  ): void {
    pos.set(px, py, pz);
    scale.set(sx, sy, sz);
    m.compose(pos, q, scale);
    part.mesh.setMatrixAt(index, m);
  }

  function setColor(part: Part, index: number, c: THREE.Color): void {
    part.mesh.setColorAt(index, c);
  }

  function finalizePart(part: Part, count: number): void {
    part.mesh.count = count;
    part.mesh.visible = count > 0;
    part.mesh.instanceMatrix.needsUpdate = true;
    if (part.mesh.instanceColor) {
      part.mesh.instanceColor.needsUpdate = true;
    }
  }

  function signatureFor(bricks: readonly BrickState[]): string {
    let s = `${bricks.length}:`;
    for (let i = 0; i < bricks.length; i += 1) {
      const b = bricks[i];
      s += `${b.row},${b.col},${b.kind},${b.health},${b.x},${b.y},${b.width},${b.height};`;
    }
    return s;
  }

  function build(bricks: readonly BrickState[], field: Field): void {
    const infos: BrickInfo[] = [];
    const occupied = new Set<string>();
    for (let i = 0; i < bricks.length; i += 1) {
      const b = bricks[i];
      occupied.add(`${b.col},${b.row}`);
      const [wx, wz] = toWorld(field, b.x + b.width / 2, b.y + b.height / 2);
      infos.push({
        kind: b.kind,
        health: b.health,
        row: b.row,
        col: b.col,
        wx,
        wz,
        bw: b.width / 100 - GAP * 2,
        bd: b.height / 100 - GAP * 2,
      });
    }

    let stoneN = 0;
    let stoneBattN = 0;
    let reinN = 0;
    let reinBandN = 0;
    let reinCrackN = 0;
    let kegBarrelN = 0;
    let kegHoopN = 0;
    let kegFuseN = 0;
    let chestN = 0;
    let goldN = 0;
    let coinN = 0;

    for (let i = 0; i < infos.length; i += 1) {
      const b = infos[i];

      if (b.kind === "stone") {
        const shade = stoneShade(b.row, b.col);
        const blockH = stoneHeight(b.row, b.col);
        setInstance(
          stoneBlocks,
          stoneN,
          b.wx,
          blockH / 2,
          b.wz,
          b.bw,
          blockH,
          b.bd,
          identityQuat,
        );
        color.setRGB(
          clamp(0.6 * shade, 0, 1),
          clamp(0.5 * shade, 0, 1),
          clamp(0.36 * shade, 0, 1),
        );
        setColor(stoneBlocks, stoneN, color);
        stoneN += 1;

        // Battlements only on front edge: no brick in same column and next nearer row (row+1).
        const frontEdge = !occupied.has(`${b.col},${b.row + 1}`);
        if (frontEdge) {
          const battW = b.bw * 0.26;
          const battH = 0.16;
          const battD = b.bd * 0.3;
          const battY = blockH + battH / 2;
          const inset = b.bw / 2 - battW / 2;
          color.setRGB(0.74, 0.63, 0.45);

          setInstance(
            stoneBattlements,
            stoneBattN,
            b.wx - inset,
            battY,
            b.wz,
            battW,
            battH,
            battD,
            identityQuat,
          );
          setColor(stoneBattlements, stoneBattN, color);
          stoneBattN += 1;

          setInstance(
            stoneBattlements,
            stoneBattN,
            b.wx + inset,
            battY,
            b.wz,
            battW,
            battH,
            battD,
            identityQuat,
          );
          setColor(stoneBattlements, stoneBattN, color);
          stoneBattN += 1;
        }
      } else if (b.kind === "reinforced") {
        const damaged = b.health <= 1;
        const blockH = damaged ? 0.38 : 0.5;
        setInstance(
          reinforcedBlocks,
          reinN,
          b.wx,
          blockH / 2,
          b.wz,
          b.bw,
          blockH,
          b.bd,
          identityQuat,
        );
        reinN += 1;

        if (!damaged) {
          const bandH = 0.03;
          const bandW = b.bw * 0.12;
          const bandY = blockH + bandH / 2;
          const offset = b.bw * 0.22;
          setInstance(
            reinforcedBands,
            reinBandN,
            b.wx - offset,
            bandY,
            b.wz,
            bandW,
            bandH,
            b.bd * 1.02,
            identityQuat,
          );
          reinBandN += 1;
          setInstance(
            reinforcedBands,
            reinBandN,
            b.wx + offset,
            bandY,
            b.wz,
            bandW,
            bandH,
            b.bd * 1.02,
            identityQuat,
          );
          reinBandN += 1;
        } else {
          // Dark zigzag crack on top.
          setInstance(
            reinforcedCracks,
            reinCrackN,
            b.wx,
            blockH + 0.006,
            b.wz,
            b.bw * 0.82,
            1,
            b.bd * 0.72,
            crackQuat,
          );
          reinCrackN += 1;
        }
      } else if (b.kind === "keg") {
        const r = Math.min(0.21, b.bd / 2, b.bw / 4);
        const barrelH = KEG_HEIGHT - KEG_LID_HEIGHT;
        const ox = Math.max(0, Math.min(r + 0.015, b.bw / 2 - r));
        const offsets = [-ox, ox];

        for (let j = 0; j < offsets.length; j += 1) {
          const x = offsets[j];
          // Barrel (bulged) with lid and dark hole baked in.
          setInstance(
            kegBarrels,
            kegBarrelN,
            b.wx + x,
            barrelH / 2,
            b.wz,
            r,
            barrelH,
            r,
            identityQuat,
          );
          kegBarrelN += 1;

          // Two iron hoops per upright barrel.
          const hoopR = r * 1.06;
          const hoopYOffsets = [barrelH * 0.26, barrelH * 0.74];
          for (let k = 0; k < hoopYOffsets.length; k += 1) {
            setInstance(
              kegHoops,
              kegHoopN,
              b.wx + x,
              hoopYOffsets[k],
              b.wz,
              hoopR,
              hoopR,
              hoopR,
              hoopQuat,
            );
            kegHoopN += 1;
          }
        }

        // Glowing fuse point between the two barrels.
        const fuseR = Math.max(0.07, r * 0.44);
        setInstance(
          kegFuses,
          kegFuseN,
          b.wx,
          KEG_HEIGHT + fuseR * 0.4,
          b.wz - b.bd * 0.1,
          fuseR,
          fuseR,
          fuseR,
          identityQuat,
        );
        kegFuseN += 1;
      } else if (b.kind === "treasure") {
        // Chest box + rim + bands + leaning lid + gold edge (merged geometry).
        setInstance(
          treasureChests,
          chestN,
          b.wx,
          0,
          b.wz,
          b.bw,
          1,
          b.bd,
          identityQuat,
        );

        // Heap of gold rising above the rim.
        setInstance(
          treasureGold,
          goldN,
          b.wx,
          BOX_H,
          b.wz,
          b.bw * 0.43,
          0.085,
          b.bd * 0.4,
          identityQuat,
        );
        goldN += 1;

        // 5-7 single coins on the heap, at different angles.
        const coinCount = 5 + ((b.row * 3 + b.col * 5) % 3);
        for (let k = 0; k < coinCount; k += 1) {
          const a = (k / coinCount) * Math.PI * 2 + b.row * 0.7 + b.col * 1.1;
          const rr = 0.18 + ((b.row * 5 + b.col * 7 + k * 11) % 5) * 0.03;
          const cx = b.wx + Math.cos(a) * rr * b.bw;
          const cz = b.wz + Math.sin(a) * rr * b.bd * 0.8;
          const cy = BOX_H + 0.05 + ((b.row + k * 3) % 4) * 0.012;
          const q = coinQuats[(b.row + b.col * 2 + k) % coinQuats.length];
          setInstance(treasureCoins, coinN, cx, cy, cz, 1, 1, 1, q);
          coinN += 1;
        }

        chestN += 1;
      }
    }

    finalizePart(stoneBlocks, stoneN);
    finalizePart(stoneBattlements, stoneBattN);
    finalizePart(reinforcedBlocks, reinN);
    finalizePart(reinforcedBands, reinBandN);
    finalizePart(reinforcedCracks, reinCrackN);
    finalizePart(kegBarrels, kegBarrelN);
    finalizePart(kegHoops, kegHoopN);
    finalizePart(kegFuses, kegFuseN);
    finalizePart(treasureChests, chestN);
    finalizePart(treasureGold, goldN);
    finalizePart(treasureCoins, coinN);
  }

  function update(bricks: readonly BrickState[], field: Field): void {
    const sig = signatureFor(bricks);
    if (sig === lastSignature) {
      return;
    }
    lastSignature = sig;
    build(bricks, field);
  }

  function dispose(): void {
    for (const part of parts) {
      scene.remove(part.mesh);
    }
    for (const geometry of geometries) {
      geometry.dispose();
    }
    for (const material of materials) {
      material.dispose();
    }
    for (const texture of textures) {
      texture.dispose();
    }
  }

  return { update, dispose };
}
