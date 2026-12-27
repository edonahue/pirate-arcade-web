import { describe, expect, it } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import { FIELDS } from "../../src/games/treasure-cove/core/constants";
import {
  cameraFor,
  shapeFor,
  toWorld,
  type Field,
} from "../../src/games/treasure-cove/view/camera";

const viewports: [number, number][] = [
  [440, 956],
  [440, 780],
  [956, 440],
  [1720, 1300],
];

const fields: [string, Field][] = [
  ["wide", FIELDS.wide],
  ["tall", FIELDS.tall],
];

interface ProjectedPoint {
  x: number;
  y: number;
}

function project(
  width: number,
  height: number,
  field: Field,
  x: number,
  y: number,
): ProjectedPoint {
  const spec = cameraFor(width, height, field);
  const camera = new PerspectiveCamera(spec.fov, width / height, 0.1, 1000);
  camera.position.set(spec.position[0], spec.position[1], spec.position[2]);
  camera.lookAt(new Vector3(spec.target[0], spec.target[1], spec.target[2]));
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);

  const [worldX, worldZ] = toWorld(field, x, y);
  const point = new Vector3(worldX, 0, worldZ);
  point.project(camera);
  return {
    x: (point.x * 0.5 + 0.5) * width,
    y: (-point.y * 0.5 + 0.5) * height,
  };
}

describe("treasure cove camera", () => {
  it("maps field coordinates into centred world space", () => {
    expect(toWorld(FIELDS.wide, 0, 0)).toEqual([-8, -4.5]);
    expect(toWorld(FIELDS.wide, 1600, 900)).toEqual([8, 4.5]);
    expect(toWorld(FIELDS.tall, 0, 0)).toEqual([-4.5, -7.5]);
    expect(toWorld(FIELDS.tall, 900, 1500)).toEqual([4.5, 7.5]);
  });

  it("chooses the shape from the screen orientation", () => {
    expect(shapeFor(440, 956)).toBe("tall");
    expect(shapeFor(956, 440)).toBe("wide");
    expect(shapeFor(1720, 1300)).toBe("wide");
  });

  it.each(fields)(
    "keeps the %s field inside the screen limits",
    (_name, field) => {
      for (const [width, height] of viewports) {
        const corners = [
          project(width, height, field, 0, 0),
          project(width, height, field, field.width, 0),
          project(width, height, field, 0, field.height),
          project(width, height, field, field.width, field.height),
        ];

        for (const corner of corners) {
          expect(corner.x).toBeGreaterThanOrEqual(width * 0.015);
          expect(corner.x).toBeLessThanOrEqual(width * 0.985);
        }

        const farY = Math.min(
          project(width, height, field, 0, 0).y,
          project(width, height, field, field.width, 0).y,
        );
        const nearY = Math.max(
          project(width, height, field, 0, field.height).y,
          project(width, height, field, field.width, field.height).y,
        );

        expect(farY).toBeGreaterThanOrEqual(height * 0.09);
        expect(nearY).toBeLessThanOrEqual(height * 0.99);
      }
    },
  );

  it.each([[440, 956] as [number, number], [440, 780] as [number, number]])(
    "puts the boat row high enough on upright screen %ix%i",
    (width, height) => {
      const boat = project(width, height, FIELDS.tall, 450, 1245);
      expect(boat.y).toBeLessThanOrEqual(height * 0.8);
    },
  );
});
