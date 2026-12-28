import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { SEAS } from "../../src/games/krakens-wake/core/constants";
import type { MatchState } from "../../src/games/krakens-wake/core/match";
import { createFlotsam } from "../../src/games/krakens-wake/view/flotsam";

function barrels(count: number): MatchState["barrels"] {
  return Array.from({ length: count }, (_, i) => ({
    x: 200 + i * 10,
    y: 200 + i * 5,
    vx: 0,
    vy: 0,
    radius: 18,
    spin: 0,
    rotation: i * 15,
    alive: true,
  }));
}

function state(count: number): MatchState {
  return {
    sea: SEAS.old,
    barrels: barrels(count),
    treasures: [],
  } as unknown as MatchState;
}

function instancedMeshes(scene: THREE.Scene): THREE.InstancedMesh[] {
  return scene.children.filter(
    (child): child is THREE.InstancedMesh =>
      child instanceof THREE.InstancedMesh,
  );
}

describe("kraken's wake flotsam", () => {
  it("draws every barrel, growing room without replacing meshes when room is enough", () => {
    const scene = new THREE.Scene();
    const flotsam = createFlotsam(scene);

    const steps = [3, 41, 130, 5];
    let meshesAfter130: THREE.InstancedMesh[] = [];

    for (const count of steps) {
      flotsam.update(state(count), 0);

      const meshes = instancedMeshes(scene);
      expect(meshes).toHaveLength(2);
      for (const mesh of meshes) {
        expect(mesh.count).toBe(count);
        expect(mesh.instanceMatrix.count).toBeGreaterThanOrEqual(count);
      }

      if (count === 130) {
        meshesAfter130 = meshes;
      }
      if (count === 5) {
        expect(meshes[0]).toBe(meshesAfter130[0]);
        expect(meshes[1]).toBe(meshesAfter130[1]);
      }
    }

    flotsam.dispose();
    expect(instancedMeshes(scene)).toHaveLength(0);
  });
});
