export type CameraSpec = {
  fov: number;
  position: [number, number, number];
  target: [number, number, number];
};

export function chaseCamera(
  width: number,
  height: number,
  x: number,
): CameraSpec {
  const upright = height > width;
  const fov = upright ? 75 : 50;
  const up = upright ? 13 : 9;
  const behind = upright ? 17 : 18;
  const horizon = upright ? 0.22 : 0.25;

  const fovRad = (fov * Math.PI) / 180;
  const pitch = Math.atan((1 - 2 * horizon) * Math.tan(fovRad / 2));
  const px = 0.9 * x;

  return {
    fov,
    position: [px, up, behind],
    target: [px, up - 10 * Math.tan(pitch), behind - 10],
  };
}
