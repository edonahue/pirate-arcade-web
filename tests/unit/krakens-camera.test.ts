import { describe, expect, it } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import { SEAS, type Sea } from "../../src/games/krakens-wake/core/constants";
import {
  cameraFor,
  seaFor,
  toWorld,
} from "../../src/games/krakens-wake/view/camera";

const viewports: [number, number][] = [
  [440, 956],
  [440, 780],
  [844, 390],
  [1720, 1300],
];

interface ProjectedPoint {
  x: number;
  y: number;
}

function projectPoint(
  width: number,
  height: number,
  sea: Sea,
  world: Vector3,
): ProjectedPoint {
  const spec = cameraFor(width, height, sea);
  const camera = new PerspectiveCamera(spec.fov, width / height, 0.1, 1e9);
  camera.position.set(spec.position[0], spec.position[1], spec.position[2]);
  camera.lookAt(new Vector3(spec.target[0], spec.target[1], spec.target[2]));
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);

  const point = world.clone();
  point.project(camera);
  return {
    x: (point.x * 0.5 + 0.5) * width,
    y: (-point.y * 0.5 + 0.5) * height,
  };
}

function project(
  width: number,
  height: number,
  sea: Sea,
  worldX: number,
  worldZ: number,
): ProjectedPoint {
  return projectPoint(width, height, sea, new Vector3(worldX, 0, worldZ));
}

describe("kraken's wake camera", () => {
  it("maps sea coordinates into centred world space", () => {
    expect(toWorld(SEAS.tall, 0, 0)).toEqual([-6, -6]);
    expect(toWorld(SEAS.tall, 1200, 1200)).toEqual([6, 6]);
    expect(toWorld(SEAS.wide, 1000, 500)).toEqual([0, 0]);
  });

  it("chooses the shape from the screen orientation", () => {
    expect(seaFor(440, 956)).toBe("tall");
    expect(seaFor(440, 780)).toBe("tall");
    expect(seaFor(844, 390)).toBe("wide");
    expect(seaFor(1720, 1300)).toBe("wide");
  });

  it.each(viewports)("places the sea on screen at %ix%i", (width, height) => {
    const tall = seaFor(width, height) === "tall";
    const sea = tall ? SEAS.tall : SEAS.wide;
    const horizon = tall ? 0.16 : 0.19;
    const near = tall ? 0.82 : 0.93;

    const nearLeft = toWorld(sea, (sea.width - sea.near) / 2, sea.height);
    const nearRight = toWorld(sea, (sea.width + sea.near) / 2, sea.height);
    const left = project(width, height, sea, nearLeft[0], nearLeft[1]);
    const right = project(width, height, sea, nearRight[0], nearRight[1]);

    expect(left.y).toBeCloseTo(height * near, 3);
    expect(right.y).toBeCloseTo(height * near, 3);
    expect(right.x - left.x).toBeCloseTo(width * 0.96, 3);
    expect(left.x).toBeCloseTo(width * 0.02, 3);
    expect(right.x).toBeCloseTo(width * 0.98, 3);

    const spec = cameraFor(width, height, sea);
    const horizonPoint = projectPoint(
      width,
      height,
      sea,
      new Vector3(0, spec.position[1], spec.position[2] - 1),
    );
    expect(horizonPoint.y).toBeCloseTo(height * horizon, 2);

    const farCorners = [toWorld(sea, 0, 0), toWorld(sea, sea.width, 0)];
    for (const [worldX, worldZ] of farCorners) {
      const corner = project(width, height, sea, worldX, worldZ);
      expect(corner.x).toBeGreaterThanOrEqual(0);
      expect(corner.x).toBeLessThanOrEqual(width);
      expect(corner.y).toBeGreaterThanOrEqual(height * horizon);
      expect(corner.y).toBeLessThanOrEqual(height);
    }
  });
});
