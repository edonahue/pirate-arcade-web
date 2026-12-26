import { describe, expect, it } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import {
  WINDOW_HEIGHT,
  WINDOW_WIDTH,
} from "../../src/games/cannonball-clash/core/constants";
import {
  cameraFor,
  toWorld,
} from "../../src/games/cannonball-clash/view/camera";

const viewports: [number, number][] = [
  [440, 956],
  [360, 700],
  [956, 440],
  [844, 390],
  [1720, 1300],
  [1280, 960],
  [1024, 768],
  [1440, 900],
  [1920, 1080],
  [2560, 1080],
];

const tallViewports: [number, number][] = [
  [440, 956],
  [440, 800],
  [430, 932],
  [360, 700],
];

const wideViewports: [number, number, number][] = [
  [1720, 1300, 0.6],
  [1280, 960, 0.6],
  [1024, 768, 0.6],
  [1440, 900, 0.5],
  [1920, 1080, 0.5],
  [2560, 1080, 0.5],
  [956, 440, 0.6],
  [844, 390, 0.6],
];

const fieldCorners: [number, number][] = [
  [0, 0],
  [WINDOW_WIDTH, 0],
  [0, WINDOW_HEIGHT],
  [WINDOW_WIDTH, WINDOW_HEIGHT],
];

interface ProjectedPoint {
  x: number;
  y: number;
}

function projectCorners(width: number, height: number): ProjectedPoint[] {
  const spec = cameraFor(width, height);
  const camera = new PerspectiveCamera(spec.fov, width / height, 0.1, 1000);
  camera.position.set(spec.position[0], spec.position[1], spec.position[2]);
  camera.lookAt(new Vector3(spec.target[0], spec.target[1], spec.target[2]));
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);

  return fieldCorners.map(([x, y]) => {
    const [worldX, worldZ] = toWorld(x, y);
    const point = new Vector3(worldX, 0, worldZ);
    point.project(camera);
    return {
      x: (point.x * 0.5 + 0.5) * width,
      y: (-point.y * 0.5 + 0.5) * height,
    };
  });
}

describe("cannonball camera", () => {
  it("maps the field to centred world coordinates", () => {
    expect(toWorld(0, 0)).toEqual([-8, -4.5]);
    expect(toWorld(WINDOW_WIDTH, WINDOW_HEIGHT)).toEqual([8, 4.5]);
    expect(toWorld(WINDOW_WIDTH / 2, WINDOW_HEIGHT / 2)).toEqual([0, 0]);
  });

  it.each(viewports)("keeps the field visible at %ix%i", (width, height) => {
    const points = projectCorners(width, height);
    const marginX = width * 0.02;
    const marginY = height * 0.02;

    for (const point of points) {
      expect(point.x).toBeGreaterThanOrEqual(marginX);
      expect(point.x).toBeLessThanOrEqual(width - marginX);
      expect(point.y).toBeGreaterThanOrEqual(marginY);
      expect(point.y).toBeLessThanOrEqual(height - marginY);
    }

    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    const spanX = Math.max(...xs) - Math.min(...xs);
    const spanY = Math.max(...ys) - Math.min(...ys);

    expect(spanX >= width * 0.8 || spanY >= height * 0.8).toBe(true);
  });

  it.each(tallViewports)(
    "fills the frame on tall screen %ix%i",
    (width, height) => {
      const points = projectCorners(width, height);
      const xs = points.map((point) => point.x);
      const ys = points.map((point) => point.y);
      const left = Math.min(...xs);
      const right = Math.max(...xs);
      const top = Math.min(...ys);
      const bottom = Math.max(...ys);
      const nearWidth = points[2].x - points[0].x;
      const heightSpan = bottom - top;

      expect(nearWidth).toBeGreaterThanOrEqual(width * 0.88);
      expect(heightSpan).toBeGreaterThanOrEqual(height * 0.6);
      expect(top).toBeGreaterThanOrEqual(height * 0.09);
      expect(bottom).toBeLessThanOrEqual(height * 0.93);
      expect(left).toBeGreaterThanOrEqual(width * 0.02);
      expect(width - right).toBeGreaterThanOrEqual(width * 0.02);
    },
  );

  it.each(wideViewports)(
    "frames the deck on wide screen %ix%i",
    (width, height, minHeight) => {
      const points = projectCorners(width, height);
      const xs = points.map((point) => point.x);
      const ys = points.map((point) => point.y);
      const left = Math.min(...xs);
      const right = width - Math.max(...xs);
      const top = Math.min(...ys);
      const bottom = height - Math.max(...ys);
      const heightSpan = height - top - bottom;

      expect(heightSpan).toBeGreaterThanOrEqual(height * minHeight);
      expect(Math.abs(top - bottom)).toBeLessThanOrEqual(height * 0.1);
      expect(left).toBeGreaterThanOrEqual(width * 0.02);
      expect(right).toBeGreaterThanOrEqual(width * 0.02);
      expect(top).toBeGreaterThanOrEqual(height * 0.09);
      expect(bottom).toBeGreaterThanOrEqual(height * 0.04);
    },
  );
});
