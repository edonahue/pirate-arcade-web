import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { bend } from "../core/course";
import type { RaceState } from "../core/race";
import { TUNING } from "../core/tuning";
import { waveAt } from "./waves";

export interface Casks {
  update(state: RaceState, rivalX: number, time: number): void;
  dispose(): void;
}

const WOOD_COLOR = 0x8a5a30;
const WOOD_EMISSIVE = 0x2a1608;
const IRON_COLOR = 0x2c2a28;
const LENGTH = 2.1;
const RADIUS = 0.85;
const BULGE = 1.22;
const SIDES = 12;
const HOOP_POSITIONS = [-0.78, -0.42, 0.42, 0.78];

function caskRadius(along: number): number {
  const half = LENGTH / 2;
  const t = Math.min(1, Math.abs(along) / half);
  return RADIUS * (1 + (BULGE - 1) * (1 - t * t));
}

function buildBodyGeometry(): THREE.BufferGeometry {
  const half = LENGTH / 2;
  const points: THREE.Vector2[] = [new THREE.Vector2(0, -half)];
  points.push(new THREE.Vector2(RADIUS, -half));
  const steps = 8;
  for (let i = 1; i < steps; i += 1) {
    const y = -half + (2 * half * i) / steps;
    points.push(new THREE.Vector2(caskRadius(y), y));
  }
  points.push(new THREE.Vector2(RADIUS, half));
  points.push(new THREE.Vector2(0, half));

  const geo = new THREE.LatheGeometry(points, SIDES);
  geo.rotateZ(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function buildHoopsGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const at of HOOP_POSITIONS) {
    const radius = caskRadius(at) + 0.045;
    const hoop = new THREE.CylinderGeometry(
      radius,
      radius,
      0.14,
      SIDES,
      1,
      true,
    );
    hoop.rotateZ(Math.PI / 2);
    hoop.translate(at, 0, 0);
    parts.push(hoop);
  }
  const merged = mergeGeometries(parts, false);
  for (const part of parts) {
    part.dispose();
  }
  if (!merged) {
    throw new Error("cask hoop merge failed");
  }
  return merged;
}

export function createCasks(scene: THREE.Scene): Casks {
  const bodyGeometry = buildBodyGeometry();
  const hoopsGeometry = buildHoopsGeometry();
  const woodMaterial = new THREE.MeshStandardMaterial({
    color: WOOD_COLOR,
    emissive: WOOD_EMISSIVE,
    emissiveIntensity: 1,
    roughness: 0.85,
    metalness: 0.02,
  });
  const ironMaterial = new THREE.MeshStandardMaterial({
    color: IRON_COLOR,
    roughness: 0.62,
    metalness: 0.35,
  });

  const makeCask = (): THREE.Group => {
    const group = new THREE.Group();
    const body = new THREE.Mesh(bodyGeometry, woodMaterial);
    const hoops = new THREE.Mesh(hoopsGeometry, ironMaterial);
    group.add(body);
    group.add(hoops);
    scene.add(group);
    return group;
  };

  const floating: THREE.Group[] = [];
  for (let i = 0; i < TUNING.barrelMax; i += 1) {
    const group = makeCask();
    group.visible = false;
    floating.push(group);
  }

  const warning = makeCask();
  warning.scale.setScalar(1.25);
  warning.visible = false;

  let disposed = false;

  function update(state: RaceState, rivalX: number, time: number): void {
    if (disposed) {
      return;
    }
    const safeTime = Number.isFinite(time) ? time : 0;
    const me = state.me;
    const slope = (bend(me.s + 1) - bend(me.s - 1)) / 2;
    const off = (s: number): number =>
      bend(s) - bend(me.s) - slope * (s - me.s);

    for (let i = 0; i < floating.length; i += 1) {
      const barrel = state.barrels[i];
      const group = floating[i];
      if (!barrel) {
        group.visible = false;
        continue;
      }
      group.visible = true;
      const x = barrel.x + off(barrel.s);
      group.position.set(
        x,
        waveAt(x, barrel.s, safeTime) + 0.5,
        -(barrel.s - me.s),
      );
      group.rotation.x = safeTime * 0.65 + i * 1.7;
    }

    warning.visible = state.warn > 0;
    if (warning.visible) {
      const rival = state.rival;
      const x = rivalX;
      warning.position.set(
        x,
        waveAt(x, rival.s, safeTime) + 9.4,
        -(rival.s - me.s),
      );
      warning.rotation.x = safeTime * 0.35;
      warning.rotation.z = Math.sin(safeTime * 1.9) * 0.14;
    }
  }

  function dispose(): void {
    if (disposed) {
      return;
    }
    disposed = true;
    for (const group of floating) {
      group.removeFromParent();
    }
    warning.removeFromParent();
    bodyGeometry.dispose();
    hoopsGeometry.dispose();
    woodMaterial.dispose();
    ironMaterial.dispose();
  }

  return { update, dispose };
}
