import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Course, Gate } from "../core/course";
import { TUNING } from "../core/tuning";

export type CourseMarks = {
  meshes: THREE.Mesh[];
  update(seconds: number): void;
  dispose(): void;
};

const ROCK_COLOR = 0xffffff;
const WOOD_COLOR = 0x6b4a2b;
const GOLD = 0xe9a530;
const WHITE = 0xf3f0e6;
const EDGE_COLOR = 0xd8d2c2;

function disposeMaterial(material: THREE.Material | THREE.Material[]): void {
  if (Array.isArray(material)) {
    for (const m of material) {
      m.dispose();
    }
  } else {
    material.dispose();
  }
}

function gateSegments(gate: Gate): Array<{ x: number; width: number }> {
  const halfFast = TUNING.gapFast / 2;
  const halfClean = TUNING.gapClean / 2;
  const gaps = [
    { left: gate.fast - halfFast, right: gate.fast + halfFast },
    { left: gate.clean - halfClean, right: gate.clean + halfClean },
  ].sort((a, b) => a.left - b.left);

  const segments: Array<{ x: number; width: number }> = [];
  let cursor = -TUNING.half;
  for (const gap of gaps) {
    const left = Math.max(-TUNING.half, gap.left);
    const right = Math.min(TUNING.half, gap.right);
    if (left > cursor) {
      const width = left - cursor;
      segments.push({ x: cursor + width / 2, width });
    }
    if (right > cursor) {
      cursor = right;
    }
  }
  if (cursor < TUNING.half) {
    const width = TUNING.half - cursor;
    segments.push({ x: cursor + width / 2, width });
  }
  return segments;
}

const WET_STONE = new THREE.Color(0x22282b);
const WARM_GRAY = new THREE.Color(0x6f695c);
const MOSS = new THREE.Color(0x69713f);
const LIME = new THREE.Color(0xc4bda8);

function rockColor(y: number, up: number): THREE.Color {
  let c: THREE.Color;
  if (y < 0.7) {
    c = WET_STONE.clone();
  } else if (y <= 1.3) {
    const t = (y - 0.7) / 0.6;
    c = WET_STONE.clone().lerp(WARM_GRAY, t);
  } else {
    c = WARM_GRAY.clone();
    if (up > 0.55 && y > 1.9) {
      c = MOSS.clone();
    }
    if (up > 0.75 && y > 3.0) {
      c = LIME.clone();
    }
  }
  return c;
}

function applyRockColors(geo: THREE.BufferGeometry): void {
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const normal = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 3) {
    a.set(pos.getX(i), pos.getY(i), pos.getZ(i));
    b.set(pos.getX(i + 1), pos.getY(i + 1), pos.getZ(i + 1));
    c.set(pos.getX(i + 2), pos.getY(i + 2), pos.getZ(i + 2));

    const midY = (a.y + b.y + c.y) / 3;
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    normal.crossVectors(ab, ac).normalize();
    const up = Math.max(0, normal.y);

    const mx = (a.x + b.x + c.x) / 3;
    const my = (a.y + b.y + c.y) / 3;
    const mz = (a.z + b.z + c.z) / 3;
    const factor = 1 + 0.14 * Math.sin(mx * 12.9 + my * 78.2 + mz * 37.7);

    const col = rockColor(midY, up);
    col.multiplyScalar(factor);

    for (let k = 0; k < 3; k += 1) {
      const idx = (i + k) * 3;
      colors[idx] = col.r;
      colors[idx + 1] = col.g;
      colors[idx + 2] = col.b;
    }
  }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
}

function makeRockGeometry(
  gateAt: number,
  cx: number,
  cz: number,
  width: number,
  height: number,
  depth: number,
  sink: number,
): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const phase1 = gateAt * 0.17 + cx * 0.53 + cz * 0.31;
  const phase2 = gateAt * 0.11 - cx * 0.37 + cz * 0.47;
  const phase3 = gateAt * 0.23 + cx * 0.41 - cz * 0.29;
  for (let i = 0; i < pos.count; i += 1) {
    v.set(pos.getX(i), pos.getY(i), pos.getZ(i));
    const p = v.clone().normalize();
    const f =
      0.95 +
      0.17 * Math.sin(p.x * 9.7 + p.y * 7.3 + phase1) +
      0.15 * Math.cos(p.y * 8.9 - p.z * 6.7 + phase2) +
      0.13 * Math.sin(p.z * 11.3 + p.x * 7.9 + phase3) +
      0.11 * Math.cos((p.x - p.z) * 12.7 + p.y * 5.3 + phase1 * 1.7);
    const clamped = Math.min(1.12, Math.max(0.78, f));
    v.multiplyScalar(clamped);
    v.x *= width / 2;
    v.y *= height / 2;
    v.z *= depth / 2;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  // Sunk a little into the water.
  geo.translate(cx, height / 2 - sink, cz);
  applyRockColors(geo);
  return geo;
}

const FOAM_COLOR = 0xe3ebec;

// Ragged collar of white foam at the waterline, hugging a rock at (cx, cz).
function makeFoamCollarGeometry(
  gateAt: number,
  cx: number,
  cz: number,
  w: number,
  d: number,
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(1, 1.16, 1.5, 18, 1, true);
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i += 1) {
    v.set(pos.getX(i), pos.getY(i), pos.getZ(i));
    const a = Math.atan2(v.z, v.x);
    const upper =
      0.55 +
      0.25 * Math.sin(a * 5 + gateAt + cx) +
      0.15 * Math.sin(a * 9 - cx * 2);
    const y = v.y < 0 ? -0.9 : upper;
    pos.setXYZ(i, cx + v.x * (w / 2) * 1.04, y, cz + v.z * (d / 2) * 1.12);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

function addRocksForGate(
  gate: Gate,
  parts: THREE.BufferGeometry[],
  foamParts: THREE.BufferGeometry[],
): void {
  const segments = gateSegments(gate);
  for (const seg of segments) {
    const count = Math.max(1, Math.round(seg.width / 3));
    const partW = seg.width / count;
    for (let i = 0; i < count; i += 1) {
      const cx = seg.x - seg.width / 2 + partW * (i + 0.5);
      const segLeft = seg.x - seg.width / 2;
      const segRight = seg.x + seg.width / 2;
      // Fill the piece side to side but never reach more than 0.4 m into a gap.
      const halfW = partW / 2;
      const maxHalf = Math.min(
        halfW + 0.4,
        cx - segLeft + 0.4,
        segRight - cx + 0.4,
      );
      const rockW = maxHalf * 2;
      const t = 0.5 + 0.5 * Math.sin(gate.at * 0.13 + cx * 0.71 + i * 1.7);
      const height = 3.4 + t * (5.4 - 3.4);
      const sink = 0.8 + 0.3 * Math.cos(gate.at * 0.09 + cx * 0.5);

      parts.push(makeRockGeometry(gate.at, cx, 0, rockW, height, 2, sink));
      foamParts.push(makeFoamCollarGeometry(gate.at, cx, 0, rockW - 0.8, 2));

      // Lower one in front of each (toward the player = +z local).
      const frontH = 2.2;
      const frontW = rockW * 0.66;
      const frontCx = cx + 0.12 * Math.sin(gate.at * 0.4 + i);
      parts.push(
        makeRockGeometry(
          gate.at + 17.3,
          frontCx,
          1.8,
          frontW,
          frontH,
          1.6,
          0.6,
        ),
      );
      foamParts.push(
        makeFoamCollarGeometry(gate.at, frontCx, 1.8, frontW, 1.6),
      );
    }
  }
}

function applySwallowTail(geo: THREE.PlaneGeometry): void {
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const u = (x + 1.3) / 2.6;
    const h = 1 - Math.abs(y) / 0.75;
    if (u > 0.6) {
      pos.setX(i, x - (0.7 * h * (u - 0.6)) / 0.4);
    }
  }
  pos.needsUpdate = true;
}

function makeFlagUniform(): { value: number } {
  return { value: 0 };
}

function applyFlagShader(
  mat: THREE.MeshStandardMaterial,
  uFlag: { value: number },
): void {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFlag = uFlag;
    shader.vertexShader = `uniform float uFlag;\nvarying float vFold;\n${shader.vertexShader}`;
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
float flagPhase = uv.x * 7.0 - uFlag * 6.5 + position.x * 0.35;
transformed.z += sin(flagPhase) * 0.34 * uv.x;
transformed.y += sin(flagPhase * 0.8 + 1.0) * 0.07 * uv.x - 0.16 * uv.x * uv.x;
vFold = 0.5 + 0.5 * cos(flagPhase);`,
    );
    shader.fragmentShader = `varying float vFold;\n${shader.fragmentShader}`;
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
float flagShade = mix(0.72, 1.06, vFold);
diffuseColor.rgb *= flagShade;
totalEmissiveRadiance *= flagShade;`,
    );
  };
}

function addFlagPolesForGate(
  gate: Gate,
  woodParts: THREE.BufferGeometry[],
  goldFlagParts: THREE.BufferGeometry[],
  whiteFlagParts: THREE.BufferGeometry[],
): void {
  const addGapPosts = (
    center: number,
    gap: number,
    poleH: number,
    flagParts: THREE.BufferGeometry[],
  ): void => {
    const leftX = center - gap / 2 - 0.4;
    const rightX = center + gap / 2 + 0.4;
    for (const px of [leftX, rightX]) {
      // Round float.
      const floatGeo = new THREE.CylinderGeometry(0.75, 0.85, 1.1, 12);
      floatGeo.translate(px, 0.55, 0);
      woodParts.push(floatGeo);

      // Pole, 0.2 m thick.
      const poleGeo = new THREE.CylinderGeometry(0.1, 0.1, poleH, 8);
      poleGeo.translate(px, poleH / 2, 0);
      woodParts.push(poleGeo);

      // Flag hangs from top of pole toward the right, faces camera (+Z).
      const flagGeo = new THREE.PlaneGeometry(2.6, 1.5, 12, 4);
      applySwallowTail(flagGeo);
      flagGeo.translate(px + 0.1 + 2.6 / 2, poleH - 1.5 / 2, 0.02);
      flagParts.push(flagGeo);
    }
  };

  addGapPosts(gate.fast, TUNING.gapFast, 9, goldFlagParts);
  addGapPosts(gate.clean, TUNING.gapClean, 7, whiteFlagParts);
}

function buildApproachBallPairGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const geo = new THREE.SphereGeometry(0.55, 12, 10);
    geo.translate(side * 2.9, 0.55, 0);
    parts.push(geo);
  }
  const merged = mergeGeometries(parts, false);
  for (const p of parts) {
    p.dispose();
  }
  if (!merged) {
    throw new Error("approach ball merge failed");
  }
  return merged;
}

export function buildCourseMarks(course: Course): CourseMarks {
  const meshes: THREE.Mesh[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const uFlag = makeFlagUniform();

  const trackMat = <T extends THREE.Material>(mat: T): T => {
    materials.push(mat);
    return mat;
  };
  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    geometries.push(geo);
    return geo;
  };

  const rockMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: ROCK_COLOR,
      roughness: 1,
      flatShading: true,
      vertexColors: true,
    }),
  );
  const woodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: WOOD_COLOR,
      roughness: 0.9,
      metalness: 0.02,
    }),
  );
  const goldFlagMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: GOLD,
      emissive: new THREE.Color(GOLD),
      emissiveIntensity: 0.45,
      roughness: 0.6,
      metalness: 0.05,
      side: THREE.DoubleSide,
    }),
  );
  const whiteFlagMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: WHITE,
      emissive: new THREE.Color(WHITE),
      emissiveIntensity: 0.45,
      roughness: 0.8,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );
  applyFlagShader(goldFlagMat, uFlag);
  applyFlagShader(whiteFlagMat, uFlag);
  const goldBallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: GOLD,
      emissive: new THREE.Color(GOLD),
      emissiveIntensity: 0.4,
      roughness: 0.5,
      metalness: 0.1,
    }),
  );
  const foamMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: FOAM_COLOR,
      emissive: new THREE.Color(FOAM_COLOR),
      emissiveIntensity: 0.25,
      roughness: 1,
      side: THREE.DoubleSide,
    }),
  );
  const edgeMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: EDGE_COLOR,
      roughness: 0.85,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
  );

  const addMesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    s: number,
    x: number,
  ): void => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, 0, -s);
    mesh.userData = { s, x };
    meshes.push(mesh);
  };

  for (const gate of course.gates) {
    const rockParts: THREE.BufferGeometry[] = [];
    const foamParts: THREE.BufferGeometry[] = [];
    addRocksForGate(gate, rockParts, foamParts);
    if (foamParts.length > 0) {
      const foamGeo = mergeGeometries(foamParts, false);
      for (const p of foamParts) {
        p.dispose();
      }
      if (foamGeo) {
        trackGeo(foamGeo);
        addMesh(foamGeo, foamMat, gate.at, 0);
      }
    }
    if (rockParts.length > 0) {
      const rockGeo = mergeGeometries(rockParts, false);
      for (const p of rockParts) {
        p.dispose();
      }
      if (rockGeo) {
        trackGeo(rockGeo);
        addMesh(rockGeo, rockMat, gate.at, 0);
      }
    }

    const woodParts: THREE.BufferGeometry[] = [];
    const goldFlagParts: THREE.BufferGeometry[] = [];
    const whiteFlagParts: THREE.BufferGeometry[] = [];
    addFlagPolesForGate(gate, woodParts, goldFlagParts, whiteFlagParts);

    if (woodParts.length > 0) {
      const woodGeo = mergeGeometries(woodParts, false);
      for (const p of woodParts) {
        p.dispose();
      }
      if (woodGeo) {
        trackGeo(woodGeo);
        addMesh(woodGeo, woodMat, gate.at, 0);
      }
    }
    if (goldFlagParts.length > 0) {
      const g = mergeGeometries(goldFlagParts, false);
      for (const p of goldFlagParts) {
        p.dispose();
      }
      if (g) {
        trackGeo(g);
        addMesh(g, goldFlagMat, gate.at, 0);
      }
    }
    if (whiteFlagParts.length > 0) {
      const w = mergeGeometries(whiteFlagParts, false);
      for (const p of whiteFlagParts) {
        p.dispose();
      }
      if (w) {
        trackGeo(w);
        addMesh(w, whiteFlagMat, gate.at, 0);
      }
    }

    // Approach balls: pairs at 46, 32, 18 m before the gate, centered on fast gap.
    for (const back of [46, 32, 18]) {
      const geo = trackGeo(buildApproachBallPairGeometry());
      addMesh(geo, goldBallMat, gate.at - back, gate.fast);
    }
  }

  // Edge marks every 20 m at both sides.
  for (let d = 0; d <= course.length; d += 20) {
    const parts: THREE.BufferGeometry[] = [];
    for (const edgeX of [-TUNING.half, TUNING.half]) {
      const floatGeo = new THREE.CylinderGeometry(0.75, 0.8, 1.1, 10);
      floatGeo.translate(edgeX, 0.55, 0);
      parts.push(floatGeo);

      const poleGeo = new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6);
      poleGeo.translate(edgeX, 1.1 + 1.3, 0);
      parts.push(poleGeo);

      const pennant = new THREE.PlaneGeometry(0.8, 0.45);
      // Hang pennant toward channel center so it's readable.
      const dir = edgeX < 0 ? 1 : -1;
      pennant.translate(edgeX + dir * (0.06 + 0.4), 1.1 + 2.6 - 0.25, 0);
      parts.push(pennant);
    }
    const merged = mergeGeometries(parts, false);
    for (const p of parts) {
      p.dispose();
    }
    if (merged) {
      trackGeo(merged);
      addMesh(merged, edgeMat, d, 0);
    }
  }

  function update(seconds: number): void {
    uFlag.value = seconds % 1000;
  }

  function dispose(): void {
    for (const mesh of meshes) {
      mesh.removeFromParent();
    }
    for (const geo of geometries) {
      geo.dispose();
    }
    for (const mat of materials) {
      disposeMaterial(mat);
    }
    meshes.length = 0;
    geometries.length = 0;
    materials.length = 0;
  }

  return { meshes, update, dispose };
}
