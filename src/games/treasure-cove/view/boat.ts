import * as THREE from "three";
import { createHull } from "./hull";
import { createRig } from "./rig";
import { createFlags } from "./flags";
import { createWake } from "./wake";

export interface Boat {
  group: THREE.Group;
  update(widthInWorld: number, dt: number, moved: number): void;
  dispose(): void;
}

const MAX_LEAN = 0.12;
const MAX_ROCK = 0.018;
const SHIP_LEAN = -0.34;

function prefersReducedMotion(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function createBoat(): Boat {
  const group = new THREE.Group();
  const rockGroup = new THREE.Group();
  group.add(rockGroup);

  const hullGroup = new THREE.Group();
  rockGroup.add(hullGroup);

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

  // Hull, deck, castles, rails, windows and gun ports.
  const hull = createHull();
  hullGroup.add(hull.group);

  // Rig: masts, sails, yards, ropes, jib, bowsprit.
  const rig = createRig();
  rockGroup.add(rig.group);

  // Flags, pennants and stern lantern.
  const flags = createFlags();
  rockGroup.add(flags.group);

  // Wake on the water (doesn't lean with the ship).
  const wake = createWake();
  group.add(wake.mesh);

  // Warm lantern: a small glowing ball at the bow, without a light of its own.
  const lanternGeo = trackGeo(new THREE.SphereGeometry(0.055, 12, 10));
  const lanternMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xffd37a,
      emissive: 0xffb040,
      emissiveIntensity: 2.2,
      roughness: 0.35,
      metalness: 0.1,
    }),
  );
  const lantern = new THREE.Mesh(lanternGeo, lanternMat);
  lantern.position.set(0.5 - 0.06, 0.34, 0);
  rockGroup.add(lantern);

  const stemGeo = trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.12, 8));
  const stemMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6d3a20,
      roughness: 0.75,
      metalness: 0.1,
    }),
  );
  const stem = new THREE.Mesh(stemGeo, stemMat);
  stem.position.set(0.5 - 0.06, 0.26, 0);
  rockGroup.add(stem);

  let displayWidth = 1.4;
  let targetWidth = 1.4;
  let lean = 0;
  let rockPhase = 0;
  let elapsed = 0;

  function update(widthInWorld: number, dt: number, moved: number): void {
    targetWidth = widthInWorld;

    const reduceMotion = prefersReducedMotion();
    const step = dt > 0 ? dt : 0;
    if (!reduceMotion) {
      elapsed += step;
    }

    if (reduceMotion) {
      displayWidth = targetWidth;
      lean = 0;
      rockPhase = 0;
      rockGroup.rotation.z = 0;
      rockGroup.rotation.x = SHIP_LEAN;
    } else {
      const speed = 4.0;
      const diff = targetWidth - displayWidth;
      const maxStep = speed * step;
      if (Math.abs(diff) <= maxStep) {
        displayWidth = targetWidth;
      } else {
        displayWidth += Math.sign(diff) * maxStep;
      }

      const moveSpeed =
        step > 0.0001 ? Math.abs(moved) / step : Math.abs(moved) * 60;
      const intensity = THREE.MathUtils.clamp(moveSpeed / 5, 0, 1);
      const dir = moved > 0.0005 ? 1 : moved < -0.0005 ? -1 : 0;
      const targetLean = -dir * intensity * MAX_LEAN;
      const leanSpeed = 1.2;
      const leanDiff = targetLean - lean;
      const maxLeanStep = leanSpeed * step;
      if (Math.abs(leanDiff) <= maxLeanStep) {
        lean = targetLean;
      } else {
        lean += Math.sign(leanDiff) * maxLeanStep;
      }

      rockPhase += step * 1.8;
      rockGroup.rotation.z = lean;
      rockGroup.rotation.x = SHIP_LEAN + Math.sin(rockPhase) * MAX_ROCK;
    }

    // Apply width: scale hull along x; rig keeps its own size and only moves with it.
    hullGroup.scale.x = displayWidth;
    rig.update(elapsed, displayWidth);
    flags.update(elapsed, displayWidth);
    wake.update(elapsed, displayWidth);

    lantern.position.x = (0.5 - 0.06) * displayWidth;
    stem.position.x = (0.5 - 0.06) * displayWidth;
  }

  function dispose(): void {
    hull.dispose();
    rig.dispose();
    flags.dispose();
    wake.dispose();
    for (const geo of geometries) {
      geo.dispose();
    }
    for (const mat of materials) {
      mat.dispose();
    }
  }

  return { group, update, dispose };
}
