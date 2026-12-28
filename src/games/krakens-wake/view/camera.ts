import type { Sea } from "../core/constants";

export function seaFor(width: number, height: number): "tall" | "wide" {
  return height > width ? "tall" : "wide";
}

export function toWorld(sea: Sea, x: number, y: number): [number, number] {
  return [(x - sea.width / 2) / 100, (y - sea.height / 2) / 100];
}

const FOV = 62;
const T = Math.tan((31 * Math.PI) / 180);

export function cameraFor(
  width: number,
  height: number,
  sea: Sea,
): {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
} {
  const tall = seaFor(width, height) === "tall";
  const horizon = tall ? 0.16 : 0.19;
  const near = tall ? 0.82 : 0.93;
  const aspect = width / height;
  const pitch = Math.atan((1 - 2 * horizon) * T);
  const below = pitch + Math.atan((2 * near - 1) * T);
  const depth = sea.near / 200 / (T * aspect * 0.96);
  const slant = depth / Math.cos(below - pitch);
  const y = slant * Math.sin(below);
  const z = sea.height / 200 + slant * Math.cos(below);

  return {
    position: [0, y, z],
    target: [0, y - 10 * Math.tan(pitch), z - 10],
    fov: FOV,
  };
}
