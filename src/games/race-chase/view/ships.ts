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
  }

  function dispose(): void {
    player.group.removeFromParent();
    rival.group.removeFromParent();
    player.ship.dispose();
    rival.ship.dispose();
  }

  return { update, dispose };
}
