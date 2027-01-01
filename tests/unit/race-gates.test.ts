import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { createCourse } from "../../src/games/race-to-treasure-island/core/course";
import { TUNING } from "../../src/games/race-to-treasure-island/core/tuning";
import { buildCourseMarks } from "../../src/games/race-to-treasure-island/view/gates";

function isRockMesh(mesh: THREE.Mesh): boolean {
  const mat = mesh.material as THREE.MeshStandardMaterial;
  return mat.vertexColors === true;
}

function isFlagMesh(mesh: THREE.Mesh): boolean {
  const mat = mesh.material as THREE.MeshStandardMaterial;
  return mat.side === THREE.DoubleSide && mat.emissiveIntensity === 0.45;
}

function isGoldFlag(mesh: THREE.Mesh): boolean {
  const mat = mesh.material as THREE.MeshStandardMaterial;
  return mat.color.getHex() === 0xe9a530;
}

function polesForFlagMesh(
  mesh: THREE.Mesh,
  course: ReturnType<typeof createCourse>,
): number[] {
  const gate = course.gates.find(
    (g) => Math.abs(-g.at - mesh.position.z) < 0.01,
  );
  if (!gate) return [];
  const center = isGoldFlag(mesh) ? gate.fast : gate.clean;
  const gap = isGoldFlag(mesh) ? TUNING.gapFast : TUNING.gapClean;
  return [center - gap / 2 - 0.4, center + gap / 2 + 0.4];
}

describe("race gates", () => {
  it("builds colored rocks and waving flags for a course", () => {
    const course = createCourse(7);
    const marks = buildCourseMarks(course);

    const rockMeshes = marks.meshes.filter(isRockMesh);
    const flagMeshes = marks.meshes.filter(isFlagMesh);

    expect(rockMeshes.length).toBeGreaterThan(0);
    expect(flagMeshes.length).toBeGreaterThan(0);

    // Each rock geometry has a color for each vertex, all between 0 and 1.2.
    let lowMax = -Infinity;
    let highMin = Infinity;
    for (const mesh of rockMeshes) {
      const geo = mesh.geometry;
      const pos = geo.getAttribute("position") as THREE.BufferAttribute;
      const color = geo.getAttribute("color") as THREE.BufferAttribute;
      expect(color).toBeDefined();
      expect(color.count).toBe(pos.count);
      expect(color.itemSize).toBe(3);

      for (let i = 0; i < color.count; i += 1) {
        const r = color.getX(i);
        const g = color.getY(i);
        const b = color.getZ(i);
        for (const v of [r, g, b]) {
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThanOrEqual(1.2);
        }
      }

      // The lowest triangles are darker than the ones at height 2.
      for (let i = 0; i < pos.count; i += 3) {
        const y0 = pos.getY(i);
        const y1 = pos.getY(i + 1);
        const y2 = pos.getY(i + 2);
        const midY = (y0 + y1 + y2) / 3;
        let brightness = 0;
        for (let k = 0; k < 3; k += 1) {
          const idx = i + k;
          brightness += color.getX(idx) + color.getY(idx) + color.getZ(idx);
        }
        brightness /= 9;
        if (midY < 0.7) {
          if (brightness > lowMax) lowMax = brightness;
        }
        if (midY > 2.0 && midY < 2.5) {
          if (brightness < highMin) highMin = brightness;
        }
      }
    }

    expect(lowMax).toBeGreaterThan(-Infinity);
    expect(highMin).toBeLessThan(Infinity);
    expect(lowMax).toBeLessThan(highMin);

    // The flags have more than 50 vertices and none stands more than 0.02 left of its pole.
    for (const mesh of flagMeshes) {
      const pos = mesh.geometry.getAttribute(
        "position",
      ) as THREE.BufferAttribute;
      expect(pos.count).toBeGreaterThan(50);
      const poles = polesForFlagMesh(mesh, course);
      expect(poles.length).toBe(2);
      for (let i = 0; i < pos.count; i += 1) {
        const x = pos.getX(i);
        // Flag hangs to the right of its pole; match to the pole this vertex belongs to.
        const pole = poles
          .filter((p) => p <= x + 0.1)
          .reduce((best, p) => (p > best ? p : best), -Infinity);
        expect(Number.isFinite(pole)).toBe(true);
        expect(x).toBeGreaterThanOrEqual(pole - 0.02);
      }
    }

    // update(3) doesn't throw.
    expect(() => marks.update(3)).not.toThrow();

    marks.dispose();
  });

  it("builds the same number of meshes for the same course twice", () => {
    const course = createCourse(42);
    const a = buildCourseMarks(course);
    const b = buildCourseMarks(course);
    expect(a.meshes.length).toBe(b.meshes.length);
    a.dispose();
    b.dispose();
  });
});
