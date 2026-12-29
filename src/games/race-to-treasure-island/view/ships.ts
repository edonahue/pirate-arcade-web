import * as THREE from "three";
import { createShip } from "../../krakens-wake/view/ship";
import type { RaceState } from "../core/race";
import { waveAt } from "./waves";

export interface Ships {
  update(state: RaceState, rivalX: number, time: number, dt: number): void;
  dispose(): void;
}

type Racer = {
  ship: ReturnType<typeof createShip>;
  group: THREE.Group;
};

const SAIL_COLOR = 0xf3e6c8;
const PLAYER_SAIL = 0xf3ead6;
const RIVAL_SAIL = 0xb5432a;

function ramp(a: number, b: number, v: number): number {
  if (!Number.isFinite(v)) {
    return 0;
  }
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function paintSail(ship: ReturnType<typeof createShip>, color: number): void {
  ship.group.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) {
      return;
    }
    const material = child.material;
    if (!(material instanceof THREE.MeshStandardMaterial)) {
      return;
    }
    if (material.color.getHex() !== SAIL_COLOR) {
      return;
    }
    material.color.setHex(color);
    material.emissive.setHex(color).multiplyScalar(0.22);
    material.emissiveIntensity = 1;
  });
}

function makeRacer(scene: THREE.Scene, color: number): Racer {
  const ship = createShip();
  ship.group.rotation.x = 0;
  ship.group.scale.setScalar(4.3);
  paintSail(ship, color);
  const group = new THREE.Group();
  group.add(ship.group);
  scene.add(group);
  return { ship, group };
}

export function createShips(scene: THREE.Scene): Ships {
  const player = makeRacer(scene, PLAYER_SAIL);
  const rival = makeRacer(scene, RIVAL_SAIL);

  const rivalMaterials: THREE.Material[] = [];
  rival.group.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) {
      return;
    }
    const materials = Array.isArray(child.material)
      ? child.material
      : [child.material];
    for (const material of materials) {
      material.transparent = true;
      rivalMaterials.push(material);
    }
  });

  let seen = 1;

  function place(
    racer: Racer,
    x: number,
    s: number,
    meS: number,
    vx: number,
    time: number,
    dt: number,
  ): void {
    racer.group.position.set(x, waveAt(x, s, time) + 0.35, -(s - meS));
    racer.group.rotation.x =
      (waveAt(x, s + 2, time) - waveAt(x, s - 2, time)) / 4;
    racer.group.rotation.z = -vx * 0.014;
    racer.ship.update(time, dt, vx * 0.9, 2);
  }

  function update(
    state: RaceState,
    rivalX: number,
    time: number,
    dt: number,
  ): void {
    const safeTime = Number.isFinite(time) ? time : 0;
    const safeDt = Number.isFinite(dt) ? Math.max(0, Math.min(0.1, dt)) : 0;
    const me = state.me;
    const other = state.rival;
    place(player, me.x, me.s, me.s, me.vx, safeTime, safeDt);
    place(rival, rivalX, other.s, me.s, other.vx, safeTime, safeDt);

    const gap = me.s - other.s;
    const apart = Math.abs(rivalX - me.x);
    const want = 1 - 0.78 * ramp(2, 5, gap) * (1 - ramp(3.5, 6.5, apart));
    seen += (want - seen) * Math.min(1, safeDt * 8);
    for (const material of rivalMaterials) {
      material.opacity = seen;
    }
  }

  function dispose(): void {
    player.group.removeFromParent();
    rival.group.removeFromParent();
    player.ship.dispose();
    rival.ship.dispose();
  }

  return { update, dispose };
}
