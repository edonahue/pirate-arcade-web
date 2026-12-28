import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { createHull } from "../../treasure-cove/view/hull";
import { joined, painted } from "../../treasure-cove/view/paint";

export interface Ship {
  group: THREE.Group;
  sternLight: THREE.PointLight;
  sternLightAnchor: THREE.Object3D;
  update(time: number, dt: number, angle: number, speed: number): void;
  dispose(): void;
}

const HULL_SCALE = 1.35;
const HULL_Z_SCALE = HULL_SCALE * 0.55;
const LEAN_BACK = -0.3;
const MAX_HEEL = 0.16;
const SAIL_YAW = THREE.MathUtils.degToRad(30);
const MAST_RADIUS = 0.022;
const WOOD = 0x5a3520;
const SAIL_CREAM = 0xf3e6c8;
const SAIL_EMISSIVE = 0x3a3428;
const LOWER_SAIL_WIDTH = 0.62;
const LOWER_SAIL_HEIGHT = 0.4;
const LOWER_SAIL_BOTTOM = 0.58;
const UPPER_SAIL_WIDTH = 0.46;
const UPPER_SAIL_HEIGHT = 0.3;
const UPPER_SAIL_BOTTOM = 1.03;

type SailDef = {
  width: number;
  bottom: number;
  height: number;
};

const SAILS: readonly SailDef[] = [
  {
    width: LOWER_SAIL_WIDTH,
    bottom: LOWER_SAIL_BOTTOM,
    height: LOWER_SAIL_HEIGHT,
  },
  {
    width: UPPER_SAIL_WIDTH,
    bottom: UPPER_SAIL_BOTTOM,
    height: UPPER_SAIL_HEIGHT,
  },
];

const FLAG_WIDTH = 0.36;
const FLAG_HEIGHT = 0.16;

type MastDef = {
  x: number;
  baseY: number;
  length: number;
};

// Bow is +x and the hull is scaled by HULL_SCALE, so the mast stations
// are the given fractions of the length in that scaled space. Each base
// sits just into its deck or castle.
const MASTS: readonly MastDef[] = [
  { x: 0.3 * HULL_SCALE, baseY: 0.41, length: 1.05 },
  { x: 0.02 * HULL_SCALE, baseY: 0.14, length: 1.25 },
  { x: -0.28 * HULL_SCALE, baseY: 0.49, length: 0.95 },
];

const BOWSPRIT_BASE = new THREE.Vector3(0.52, 0.34, 0);
const BOWSPRIT_TIP = new THREE.Vector3(1.02, 0.61, 0);
const SAIL_WIDTH_DIR = new THREE.Vector3(
  Math.sin(SAIL_YAW),
  0,
  Math.cos(SAIL_YAW),
);

function prefersReducedMotion(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function shortestAngleDelta(degrees: number): number {
  let wrapped = (degrees + 180) % 360;
  if (wrapped < 0) {
    wrapped += 360;
  }
  return wrapped - 180;
}

function makeSailTexture(): THREE.CanvasTexture | null {
  try {
    if (typeof document === "undefined") {
      return null;
    }
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return null;
    }
    // White ground: multiplied by the cream sail colour it stays cream,
    // while the seam line comes out a little darker.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#d9cdb4";
    ctx.fillRect(0, 126, canvas.width, 4);
    ctx.fillStyle = "#b3a284";
    for (let x = 6; x < canvas.width; x += 18) {
      ctx.fillRect(x, 120, 8, 2);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  } catch {
    return null;
  }
}

function drawSkullTexture(): THREE.CanvasTexture | null {
  try {
    if (typeof document === "undefined") {
      return null;
    }
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 200;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      return null;
    }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#12100e";
    ctx.strokeStyle = "#12100e";

    const drawBone = (x0: number, y0: number, x1: number, y1: number): void => {
      ctx.lineWidth = 17;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      const dx = x1 - x0;
      const dy = y1 - y0;
      const len = Math.hypot(dx, dy);
      if (len < 0.001) {
        return;
      }
      const ux = dx / len;
      const uy = dy / len;
      for (const end of [
        [x0 - ux * 4, y0 - uy * 4],
        [x1 + ux * 4, y1 + uy * 4],
      ] as const) {
        for (const sign of [-1, 1] as const) {
          ctx.beginPath();
          ctx.arc(
            end[0] - uy * 8 * sign,
            end[1] + ux * 8 * sign,
            9,
            0,
            Math.PI * 2,
          );
          ctx.fill();
        }
      }
    };

    drawBone(34, 130, 222, 166);
    drawBone(34, 166, 222, 130);

    // Head and jaw.
    ctx.beginPath();
    ctx.ellipse(128, 84, 62, 54, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(98, 116);
    ctx.lineTo(158, 116);
    ctx.lineTo(154, 154);
    ctx.quadraticCurveTo(128, 166, 102, 154);
    ctx.closePath();
    ctx.fill();

    // Eyes, nose and tooth gaps show the sail behind.
    ctx.globalCompositeOperation = "destination-out";
    for (const eye of [
      [104, -0.12],
      [152, 0.12],
    ] as const) {
      ctx.beginPath();
      ctx.ellipse(eye[0], 82, 13, 17, eye[1], 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(128, 96);
    ctx.lineTo(119, 113);
    ctx.lineTo(137, 113);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(101, 139, 54, 4);
    for (const gx of [114, 128, 142]) {
      ctx.fillRect(gx - 2, 139, 5, 24);
    }
    ctx.globalCompositeOperation = "source-over";

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  } catch {
    return null;
  }
}

function buildSailGeometry(
  width: number,
  height: number,
): THREE.BufferGeometry {
  const cols = 14;
  const rows = 10;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let row = 0; row <= rows; row += 1) {
    const v = row / rows;
    for (let col = 0; col <= cols; col += 1) {
      const u = col / cols;
      positions.push(
        0.14 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI),
        v * height,
        (u - 0.5) * width,
      );
      uvs.push(u, v);
    }
  }
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const a = row * (cols + 1) + col;
      const b = a + 1;
      const c = a + cols + 1;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildSkullPatchGeometry(front: boolean): THREE.BufferGeometry {
  const cols = 10;
  const rows = 8;
  const u0 = 0.2;
  const u1 = 0.8;
  const v0 = 0.16;
  const v1 = 0.84;
  const main = MASTS[1];
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let row = 0; row <= rows; row += 1) {
    const v = v0 + ((v1 - v0) * row) / rows;
    for (let col = 0; col <= cols; col += 1) {
      const u = u0 + ((u1 - u0) * col) / cols;
      const belly = 0.14 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI);
      positions.push(
        belly + (front ? 0.011 : -0.011),
        v * LOWER_SAIL_HEIGHT,
        (u - 0.5) * LOWER_SAIL_WIDTH,
      );
      const pu = (u - u0) / (u1 - u0);
      uvs.push(front ? 1 - pu : pu, (v - v0) / (v1 - v0));
    }
  }
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const a = row * (cols + 1) + col;
      const b = a + 1;
      const c = a + cols + 1;
      const d = c + 1;
      if (front) {
        indices.push(a, c, b, b, c, d);
      } else {
        indices.push(a, b, c, b, d, c);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const matrix = new THREE.Matrix4()
    .makeRotationY(SAIL_YAW)
    .setPosition(main.x, LOWER_SAIL_BOTTOM, 0);
  geo.applyMatrix4(matrix);
  return geo;
}

function buildJibGeometry(): THREE.BufferGeometry {
  const tack = BOWSPRIT_TIP.clone();
  tack.y -= 0.015;
  const head = new THREE.Vector3(MASTS[0].x, 1.38, 0);
  const clew = new THREE.Vector3(0.16, LOWER_SAIL_BOTTOM + 0.04, 0);
  const cols = 8;
  const rows = 8;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const pointAt = (s: number, t: number): THREE.Vector3 => {
    const p = new THREE.Vector3(
      tack.x * (1 - s) * (1 - t) + clew.x * s * (1 - t) + head.x * t,
      tack.y * (1 - s) * (1 - t) + clew.y * s * (1 - t) + head.y * t,
      tack.z * (1 - s) * (1 - t) + clew.z * s * (1 - t) + head.z * t,
    );
    p.z += 0.05 * Math.sin(s * Math.PI) * Math.sin(t * Math.PI);
    return p;
  };
  for (let row = 0; row <= rows; row += 1) {
    const t = row / rows;
    for (let col = 0; col <= cols; col += 1) {
      const s = col / cols;
      const p = pointAt(s, t);
      positions.push(p.x, p.y, p.z);
      uvs.push(s, 0.08 + 0.12 * (1 - t));
    }
  }
  for (let row = 0; row < rows; row += 1) {
    for (let col = 0; col < cols; col += 1) {
      const a = row * (cols + 1) + col;
      const b = a + 1;
      const c = a + cols + 1;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function addSpar(
  parts: THREE.BufferGeometry[],
  from: THREE.Vector3,
  to: THREE.Vector3,
  radiusTop: number,
  radiusBottom: number,
  seed: number,
): void {
  const dir = to.clone().sub(from);
  const length = dir.length();
  const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, length, 8);
  const quat = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.normalize(),
  );
  const matrix = new THREE.Matrix4().compose(
    from.clone().add(to).multiplyScalar(0.5),
    quat,
    new THREE.Vector3(1, 1, 1),
  );
  geo.applyMatrix4(matrix);
  parts.push(painted(geo, WOOD, 0.03, seed));
}

export function createShip(): Ship {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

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

  // Leaning (world x) outside, turning (y) inside, heel (ship x) innermost.
  const group = new THREE.Group();
  group.rotation.x = LEAN_BACK;
  const turnGroup = new THREE.Group();
  group.add(turnGroup);
  const heelGroup = new THREE.Group();
  heelGroup.position.y = -0.2;
  turnGroup.add(heelGroup);

  const hull = createHull();
  hull.group.scale.set(HULL_SCALE, HULL_SCALE, HULL_Z_SCALE);
  hull.group.position.y = -0.05;
  heelGroup.add(hull.group);

  // Close the stern: a dark-wood board across the full hull width at the
  // back end, from the stern castle down to below the waterline, following
  // the hull's cross-section.
  {
    const sternX = -0.542;
    const sw = 0.15;
    const sternProfile: ReadonlyArray<readonly [number, number]> = [
      [-0.15, sw * 0.4],
      [0, sw * 0.88],
      [0.245, sw * 0.99],
      [0.27, 0.155],
    ];
    const sternPositions: number[] = [];
    for (let i = 0; i < sternProfile.length - 1; i += 1) {
      const [y0, z0] = sternProfile[i];
      const [y1, z1] = sternProfile[i + 1];
      sternPositions.push(
        sternX,
        y0,
        -z0,
        sternX,
        y1,
        -z1,
        sternX,
        y1,
        z1,
        sternX,
        y0,
        -z0,
        sternX,
        y1,
        z1,
        sternX,
        y0,
        z0,
      );
    }
    const sternGeo = trackGeo(new THREE.BufferGeometry());
    sternGeo.setAttribute(
      "position",
      new THREE.Float32BufferAttribute(sternPositions, 3),
    );
    sternGeo.computeVertexNormals();
    const sternMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: WOOD,
        roughness: 0.85,
        metalness: 0.02,
        side: THREE.DoubleSide,
      }),
    );
    const sternMesh = new THREE.Mesh(sternGeo, sternMat);
    sternMesh.castShadow = true;
    hull.group.add(sternMesh);
  }

  // Wood: masts, yards, bowsprit and lantern stems joined into one mesh.
  const woodParts: THREE.BufferGeometry[] = [];
  let seed = 10;
  for (const mast of MASTS) {
    const mastGeo = new THREE.CylinderGeometry(
      MAST_RADIUS,
      MAST_RADIUS,
      mast.length,
      10,
    );
    mastGeo.translate(mast.x, mast.baseY + mast.length / 2, 0);
    woodParts.push(painted(mastGeo, WOOD, 0.04, seed));
    seed += 17;
    for (const sail of SAILS) {
      const from = new THREE.Vector3(
        mast.x,
        sail.bottom + sail.height,
        0,
      ).addScaledVector(SAIL_WIDTH_DIR, -(sail.width * 1.14) / 2);
      const to = new THREE.Vector3(
        mast.x,
        sail.bottom + sail.height,
        0,
      ).addScaledVector(SAIL_WIDTH_DIR, (sail.width * 1.14) / 2);
      addSpar(woodParts, from, to, 0.012, 0.012, seed);
      seed += 17;
    }
  }
  addSpar(woodParts, BOWSPRIT_BASE, BOWSPRIT_TIP, 0.013, 0.02, seed);
  seed += 17;
  for (const side of [-1, 1]) {
    const stem = new THREE.CylinderGeometry(0.012, 0.012, 0.14, 7);
    stem.translate(-0.68, 0.71, side * 0.11);
    woodParts.push(painted(stem, WOOD, 0.03, seed));
    seed += 17;
  }
  const woodGeometry = trackGeo(joined(woodParts));
  const woodMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.85,
      metalness: 0.02,
    }),
  );
  const woodMesh = new THREE.Mesh(woodGeometry, woodMaterial);
  woodMesh.castShadow = true;
  heelGroup.add(woodMesh);

  // Sails and jib joined into one mesh. A canvas texture carries the seam.
  const sailParts: THREE.BufferGeometry[] = [];
  for (const mast of MASTS) {
    for (const sail of SAILS) {
      const geo = buildSailGeometry(sail.width, sail.height);
      const matrix = new THREE.Matrix4()
        .makeRotationY(SAIL_YAW)
        .setPosition(mast.x, sail.bottom, 0);
      geo.applyMatrix4(matrix);
      sailParts.push(geo);
    }
  }
  sailParts.push(buildJibGeometry());
  const sailGeometry = mergeGeometries(sailParts, false);
  for (const part of sailParts) {
    part.dispose();
  }
  if (sailGeometry === null) {
    throw new Error("ship: merging sails failed");
  }
  trackGeo(sailGeometry);
  const sailTexture = makeSailTexture();
  const sailParams: THREE.MeshStandardMaterialParameters = {
    color: SAIL_CREAM,
    roughness: 0.9,
    metalness: 0,
    side: THREE.DoubleSide,
    emissive: SAIL_EMISSIVE,
    emissiveIntensity: 0.5,
  };
  if (sailTexture) {
    trackTex(sailTexture);
    sailParams.map = sailTexture;
  }
  const sailMaterial = trackMat(new THREE.MeshStandardMaterial(sailParams));
  const sailMesh = new THREE.Mesh(sailGeometry, sailMaterial);
  sailMesh.castShadow = true;
  heelGroup.add(sailMesh);

  // Skull and crossbones on the middle lower sail, readable from astern
  // (and, flipped, from ahead).
  const skullTexture = drawSkullTexture();
  if (skullTexture) {
    trackTex(skullTexture);
    const patchParts = [
      buildSkullPatchGeometry(false),
      buildSkullPatchGeometry(true),
    ];
    const patchGeometry = mergeGeometries(patchParts, false);
    for (const part of patchParts) {
      part.dispose();
    }
    if (patchGeometry) {
      trackGeo(patchGeometry);
      const patchMaterial = trackMat(
        new THREE.MeshStandardMaterial({
          map: skullTexture,
          transparent: true,
          alphaTest: 0.08,
          roughness: 0.9,
          metalness: 0,
          side: THREE.FrontSide,
        }),
      );
      const patchMesh = new THREE.Mesh(patchGeometry, patchMaterial);
      patchMesh.castShadow = false;
      heelGroup.add(patchMesh);
    }
  }

  // Stern lanterns: two glowing spheres, joined into one mesh.
  const lanternParts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const ball = new THREE.SphereGeometry(0.045, 12, 10);
    ball.translate(-0.68, 0.79, side * 0.11);
    lanternParts.push(ball);
  }
  const lanternGeometry = mergeGeometries(lanternParts, false);
  for (const part of lanternParts) {
    part.dispose();
  }
  if (lanternGeometry) {
    trackGeo(lanternGeometry);
    const lanternMaterial = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xffc060,
        toneMapped: false,
      }),
    );
    const lanternMesh = new THREE.Mesh(lanternGeometry, lanternMaterial);
    lanternMesh.castShadow = false;
    heelGroup.add(lanternMesh);
  }

  // Anchor for the stern light. The light itself lives in the scene (not in
  // this group) so hiding the ship for a blink does not change the light
  // count and force Three.js to rebuild every material.
  const sternLightAnchor = new THREE.Object3D();
  sternLightAnchor.position.set(-0.72, 1.08, 0);
  heelGroup.add(sternLightAnchor);

  // Warm light above the stern, on from the start.
  const sternLight = new THREE.PointLight(0xffb050, 2.2, 4);
  sternLight.position.set(-0.72, 1.08, 0);

  // Black flag at the top of the middle mast, streaming aft and to
  // starboard so it shows a face from astern and from the side.
  const mainMast = MASTS[1];
  const mainTopY = mainMast.baseY + mainMast.length;
  const flagGroup = new THREE.Group();
  flagGroup.position.set(mainMast.x, mainTopY - 0.08, 0);
  flagGroup.rotation.y = -Math.PI * 0.75;
  heelGroup.add(flagGroup);
  const flagGeo = trackGeo(
    new THREE.PlaneGeometry(FLAG_WIDTH, FLAG_HEIGHT, 12, 3),
  );
  const flagMaterial = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x141519,
      roughness: 0.9,
      metalness: 0,
      side: THREE.DoubleSide,
    }),
  );
  const flagMesh = new THREE.Mesh(flagGeo, flagMaterial);
  flagMesh.position.set(FLAG_WIDTH / 2, 0, 0);
  flagGroup.add(flagMesh);
  const flagPos = flagGeo.getAttribute("position") as THREE.BufferAttribute;
  const flagBaseX = new Float32Array(flagPos.count);
  const flagBaseY = new Float32Array(flagPos.count);
  for (let i = 0; i < flagPos.count; i += 1) {
    flagBaseX[i] = flagPos.getX(i);
    flagBaseY[i] = flagPos.getY(i);
  }

  let prevAngle: number | null = null;
  let heel = 0;

  function update(
    time: number,
    dt: number,
    angle: number,
    speed: number,
  ): void {
    const safeTime = Number.isFinite(time) ? time : 0;
    const safeDt = Number.isFinite(dt) ? Math.max(0, Math.min(0.1, dt)) : 0;
    const safeAngle = Number.isFinite(angle) ? angle : 0;
    const safeSpeed = Number.isFinite(speed) ? Math.abs(speed) : 0;

    // Bow is local +x; core angle 0 sails to -z (away from the player).
    turnGroup.rotation.y = THREE.MathUtils.degToRad(90 - safeAngle);

    let targetHeel = 0;
    if (prevAngle !== null && safeDt > 0) {
      const delta = shortestAngleDelta(safeAngle - prevAngle);
      const turnRate = THREE.MathUtils.degToRad(delta) / safeDt;
      targetHeel = THREE.MathUtils.clamp(
        -turnRate * 0.055,
        -MAX_HEEL,
        MAX_HEEL,
      );
    }
    prevAngle = safeAngle;

    const reduceMotion = prefersReducedMotion();
    if (reduceMotion) {
      heel = 0;
    } else if (safeDt > 0) {
      const blend = 1 - Math.exp(-safeDt * 5);
      heel += (targetHeel - heel) * blend;
    }
    heelGroup.rotation.x = heel;

    const pos = flagGeo.getAttribute("position") as THREE.BufferAttribute;
    const amplitude = reduceMotion
      ? 0
      : 0.045 * (0.7 + 0.12 * Math.min(safeSpeed, 3));
    for (let i = 0; i < pos.count; i += 1) {
      const baseX = flagBaseX[i];
      const t = (baseX + FLAG_WIDTH / 2) / FLAG_WIDTH;
      let z = 0;
      if (amplitude > 0) {
        const phase = safeTime * 3.1;
        z =
          (Math.sin(t * Math.PI * 1.8 + phase) * 0.7 +
            Math.sin(t * Math.PI * 3.2 + phase * 1.3) * 0.3) *
          amplitude *
          t *
          t;
      }
      pos.setXYZ(i, baseX, flagBaseY[i], z);
    }
    pos.needsUpdate = true;
    flagGeo.computeVertexNormals();
  }

  function dispose(): void {
    hull.dispose();
    sternLight.removeFromParent();
    for (const geo of geometries) {
      geo.dispose();
    }
    for (const mat of materials) {
      mat.dispose();
    }
    for (const tex of textures) {
      tex.dispose();
    }
  }

  return { group, sternLight, sternLightAnchor, update, dispose };
}
