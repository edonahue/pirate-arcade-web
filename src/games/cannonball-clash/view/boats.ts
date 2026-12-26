import * as THREE from "three";

export const BOAT_HULL_HALF_WIDTH = 0.3;
export const BOAT_LENGTH = 1.5;

export interface Boat {
  group: THREE.Group;
}

interface BoatOptions {
  hullColor: number;
  deckColor: number;
  rimColor: number;
  sailColor: number;
  cabinColor: number;
  cannonColor: number;
  hullEmissive?: number;
  hullEmissiveIntensity?: number;
  /** +1 when the outside of the field is +x (AI side), -1 when outside is -x (player side). */
  outward: 1 | -1;
  trackGeometry: <T extends THREE.BufferGeometry>(geometry: T) => T;
  trackMaterial: <T extends THREE.Material>(material: T) => T;
}

function buildHullShape(): THREE.Shape {
  const l = 0.75;
  const w = 0.3;
  const sternW = 0.18;
  const bowZ = l;
  const sternZ = -l;

  const shape = new THREE.Shape();
  shape.moveTo(0, bowZ);
  // Long pointed bow, widest just behind middle (z ~ -0.05).
  shape.bezierCurveTo(w * 0.22, bowZ - 0.2, w, bowZ - 0.72, w, -0.05);
  shape.bezierCurveTo(
    w,
    sternZ + 0.38,
    sternW + 0.07,
    sternZ + 0.06,
    sternW,
    sternZ,
  );
  shape.lineTo(-sternW, sternZ);
  shape.bezierCurveTo(
    -sternW - 0.07,
    sternZ + 0.06,
    -w,
    sternZ + 0.38,
    -w,
    -0.05,
  );
  shape.bezierCurveTo(-w, bowZ - 0.72, -w * 0.22, bowZ - 0.2, 0, bowZ);
  shape.closePath();
  return shape;
}

function buildDeckShape(): THREE.Shape {
  const l = 0.66;
  const w = 0.24;
  const sternW = 0.13;
  const bowZ = l;
  const sternZ = -l;

  const shape = new THREE.Shape();
  shape.moveTo(0, bowZ);
  shape.bezierCurveTo(w * 0.22, bowZ - 0.18, w, bowZ - 0.64, w, -0.04);
  shape.bezierCurveTo(
    w,
    sternZ + 0.34,
    sternW + 0.06,
    sternZ + 0.05,
    sternW,
    sternZ,
  );
  shape.lineTo(-sternW, sternZ);
  shape.bezierCurveTo(
    -sternW - 0.06,
    sternZ + 0.05,
    -w,
    sternZ + 0.34,
    -w,
    -0.04,
  );
  shape.bezierCurveTo(-w, bowZ - 0.64, -w * 0.22, bowZ - 0.18, 0, bowZ);
  shape.closePath();
  return shape;
}

function buildRimShape(): THREE.Shape {
  const outer = buildHullShape();
  const inner = buildDeckShape();
  outer.holes.push(inner);
  return outer;
}

function makeExtruded(
  shape: THREE.Shape,
  depth: number,
  curveSegments: number,
): THREE.ExtrudeGeometry {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments,
  });
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

function buildSailGeometry(outward: 1 | -1): THREE.BufferGeometry {
  // Half-moon sail across the hull: wide in x, shallow in z.
  // Round side faces bow (+z), back edge slightly hollow (-z).
  const inwardMax = 0.3;
  const outwardMax = 0.4;
  const width = inwardMax + outwardMax;
  const depth = 0.3;
  const segX = 18;
  const segZ = 7;
  const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const rawX = pos.getX(i);
    const rawZ = pos.getY(i);
    const t = (rawX + width / 2) / width; // 0..1 (inward -> outward)
    const v = (rawZ + depth / 2) / depth; // 0..1 (back -> front/bow)

    // Asymmetric across-hull placement: stop at rim inward, slight overhang outward.
    const xLocal = -inwardMax + t * width;

    // Plump half-moon silhouette.
    const taper = Math.pow(Math.sin(t * Math.PI), 0.5);
    const frontZ = depth * 0.54 * taper;
    const backZ = -depth * 0.46 + depth * 0.16 * taper;
    const z = backZ + v * (frontZ - backZ);

    // Billow forward (+z) and up so it catches light.
    const billow = Math.sin(v * Math.PI) * taper;
    const y = 0.02 + billow * 0.22;
    const zPos = z + billow * 0.12;

    pos.setXYZ(i, xLocal * outward, y, zPos);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

export function createBoat(options: BoatOptions): Boat {
  const {
    hullColor,
    deckColor,
    rimColor,
    sailColor,
    cabinColor,
    cannonColor,
    hullEmissive,
    hullEmissiveIntensity,
    outward,
    trackGeometry,
    trackMaterial,
  } = options;

  const group = new THREE.Group();

  const hullMaterial = trackMaterial(
    new THREE.MeshStandardMaterial({
      color: hullColor,
      roughness: 0.72,
      metalness: 0.06,
      emissive: hullEmissive ?? 0x000000,
      emissiveIntensity: hullEmissiveIntensity ?? 0,
    }),
  );
  const deckMaterial = trackMaterial(
    new THREE.MeshStandardMaterial({
      color: deckColor,
      roughness: 0.82,
      metalness: 0.03,
      emissive: hullEmissive ?? 0x000000,
      emissiveIntensity: (hullEmissiveIntensity ?? 0) * 0.7,
    }),
  );
  const rimMaterial = trackMaterial(
    new THREE.MeshStandardMaterial({
      color: rimColor,
      roughness: 0.7,
      metalness: 0.05,
      emissive: hullEmissive ?? 0x000000,
      emissiveIntensity: (hullEmissiveIntensity ?? 0) * 0.6,
    }),
  );

  // Hull body (full shape)
  const hullGeo = trackGeometry(makeExtruded(buildHullShape(), 0.18, 28));
  const hull = new THREE.Mesh(hullGeo, hullMaterial);
  hull.castShadow = true;
  hull.receiveShadow = true;
  group.add(hull);

  // Raised rim around the top edge
  const rimGeo = trackGeometry(makeExtruded(buildRimShape(), 0.05, 28));
  rimGeo.translate(0, 0.18, 0);
  const rim = new THREE.Mesh(rimGeo, rimMaterial);
  rim.castShadow = true;
  rim.receiveShadow = true;
  group.add(rim);

  // Deck surface, inset and slightly lower than the rim
  const deckGeo = trackGeometry(makeExtruded(buildDeckShape(), 0.03, 28));
  deckGeo.translate(0, 0.17, 0);
  const deck = new THREE.Mesh(deckGeo, deckMaterial);
  deck.receiveShadow = true;
  group.add(deck);

  // Thin darker plank lines from bow to stern.
  const plankMaterial = trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x3a2412,
      roughness: 0.9,
      metalness: 0.02,
      emissive: 0x1a1008,
      emissiveIntensity: 0.15,
    }),
  );
  const plankGeo = trackGeometry(new THREE.BoxGeometry(0.012, 0.004, 1.1));
  for (const x of [-0.09, 0, 0.09]) {
    const plank = new THREE.Mesh(plankGeo, plankMaterial);
    plank.position.set(x, 0.202, -0.02);
    plank.receiveShadow = true;
    group.add(plank);
  }

  // Small hatch near the stern.
  const hatchGeo = trackGeometry(new THREE.BoxGeometry(0.12, 0.008, 0.12));
  const hatch = new THREE.Mesh(hatchGeo, plankMaterial);
  hatch.position.set(-outward * 0.08, 0.204, -0.48);
  hatch.receiveShadow = true;
  group.add(hatch);

  // Cabin at the stern.
  const cabinGeo = trackGeometry(new THREE.BoxGeometry(0.2, 0.14, 0.2));
  const cabin = new THREE.Mesh(cabinGeo, rimMaterial);
  cabin.position.set(outward * 0.02, 0.27, -0.46);
  cabin.castShadow = true;
  cabin.receiveShadow = true;
  group.add(cabin);

  const cabinRoofGeo = trackGeometry(new THREE.BoxGeometry(0.24, 0.035, 0.24));
  const cabinRoof = new THREE.Mesh(cabinRoofGeo, hullMaterial);
  cabinRoof.position.set(outward * 0.02, 0.36, -0.46);
  cabinRoof.castShadow = true;
  cabinRoof.receiveShadow = true;
  group.add(cabinRoof);

  // Two sails across the hull: one a third from the bow, one a little behind middle.
  const sailMaterial = trackMaterial(
    new THREE.MeshStandardMaterial({
      color: sailColor,
      roughness: 0.84,
      metalness: 0.02,
      side: THREE.DoubleSide,
      emissive: sailColor,
      emissiveIntensity: 0.45,
    }),
  );
  const mastMaterial = trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x6b4a2a,
      roughness: 0.75,
      metalness: 0.05,
    }),
  );
  const sailGeo = trackGeometry(buildSailGeometry(outward));
  const yardGeo = trackGeometry(new THREE.BoxGeometry(0.66, 0.025, 0.025));
  const mastTipGeo = trackGeometry(
    new THREE.CylinderGeometry(0.018, 0.022, 0.14, 7),
  );

  for (const sailZ of [0.25, -0.18]) {
    const sail = new THREE.Mesh(sailGeo, sailMaterial);
    sail.position.set(0, 0.38, sailZ);
    sail.castShadow = true;
    sail.receiveShadow = true;
    group.add(sail);

    // Yard along the back edge (stern side) of the sail.
    const yard = new THREE.Mesh(yardGeo, mastMaterial);
    yard.position.set(0, 0.4, sailZ - 0.12);
    yard.castShadow = true;
    yard.receiveShadow = true;
    group.add(yard);

    // Only the mast tip shows above the sail.
    const mastTip = new THREE.Mesh(mastTipGeo, mastMaterial);
    mastTip.position.set(0, 0.56, sailZ - 0.1);
    mastTip.castShadow = true;
    group.add(mastTip);
  }

  // Thin bowsprit reaching just past the bow.
  const bowspritGeo = trackGeometry(
    new THREE.CylinderGeometry(0.012, 0.018, 0.18, 6),
  );
  bowspritGeo.rotateX(Math.PI / 2);
  const bowsprit = new THREE.Mesh(bowspritGeo, mastMaterial);
  bowsprit.position.set(0, 0.26, 0.72);
  bowsprit.castShadow = true;
  bowsprit.receiveShadow = true;
  group.add(bowsprit);

  // Three short dark iron cannons pointing toward the middle of the field.
  // They stick out through the rim by at most 0.08.
  const cannonGeo = trackGeometry(
    new THREE.CylinderGeometry(0.024, 0.034, 0.16, 8),
  );
  const cannonMaterial = trackMaterial(
    new THREE.MeshStandardMaterial({
      color: cannonColor,
      roughness: 0.45,
      metalness: 0.6,
      emissive: cannonColor,
      emissiveIntensity: 0.12,
    }),
  );
  for (const z of [0.06, -0.14, -0.34]) {
    const cannon = new THREE.Mesh(cannonGeo, cannonMaterial);
    cannon.rotation.z = outward * (Math.PI / 2);
    // Rim is at |x| = 0.3; center at 0.27 gives outer tip at 0.35 (0.05 past rim).
    cannon.position.set(-outward * 0.27, 0.23, z);
    cannon.castShadow = true;
    cannon.receiveShadow = true;
    group.add(cannon);
  }

  return { group };
}
