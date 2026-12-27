export type Field = {
  readonly width: number;
  readonly height: number;
};

export function shapeFor(width: number, height: number): "tall" | "wide" {
  return height > width ? "tall" : "wide";
}

export function toWorld(field: Field, x: number, y: number): [number, number] {
  return [(x - field.width / 2) / 100, (y - field.height / 2) / 100];
}

const PITCH = (58 * Math.PI) / 180;
const SIN_PITCH = Math.sin(PITCH);
const COS_PITCH = Math.cos(PITCH);

function balancedTargetZ(
  distance: number,
  depth: number,
  tanHalfFov: number,
  topBottomRatio: number,
): number {
  const halfDepth = depth / 2;
  let lo = 0;
  let hi = depth;
  for (let i = 0; i < 40; i += 1) {
    const mid = (lo + hi) / 2;
    const farDepth = distance + mid * COS_PITCH;
    const nearDistance = depth - mid;
    const nearDepth = distance - nearDistance * COS_PITCH;
    const top = 0.5 - (mid * SIN_PITCH) / (2 * farDepth * tanHalfFov);
    const bottom =
      0.5 - (nearDistance * SIN_PITCH) / (2 * nearDepth * tanHalfFov);
    const difference = top - topBottomRatio * bottom;
    if (difference > 0) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return (lo + hi) / 2 - halfDepth;
}

export function cameraFor(
  width: number,
  height: number,
  field: Field,
): {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
} {
  const upright = shapeFor(width, height) === "tall";
  const fov = upright ? 40 : 35;
  const aspect = width / height;
  const topBottomRatio = upright ? 2.1 : aspect > 1.5 ? 11 : 1.3;
  const minTopMargin = aspect > 1.5 ? 0.24 : 0.09;
  const tanHalfFov = Math.tan(((fov / 2) * Math.PI) / 180);
  const halfWidth = field.width / 200;
  const depth = field.height / 100;
  const minDepth = depth * COS_PITCH + 0.05;

  let bestDistance = 60;
  let bestTargetZ = 0;

  for (let step = 600; step >= 50; step -= 1) {
    const distance = step / 10;
    if (distance <= minDepth) {
      continue;
    }
    const targetZ = balancedTargetZ(
      distance,
      depth,
      tanHalfFov,
      topBottomRatio,
    );
    const a = depth / 2 + targetZ;
    const b = depth / 2 - targetZ;
    const farDepth = distance + a * COS_PITCH;
    const nearDepth = distance - b * COS_PITCH;
    if (farDepth <= 0 || nearDepth <= 0) {
      continue;
    }

    const farNdcX = halfWidth / (farDepth * tanHalfFov * aspect);
    const nearNdcX = halfWidth / (nearDepth * tanHalfFov * aspect);
    const farNdcY = (a * SIN_PITCH) / (farDepth * tanHalfFov);
    const nearNdcY = -(b * SIN_PITCH) / (nearDepth * tanHalfFov);
    const topMargin = 0.5 - farNdcY / 2;
    const bottomMargin = 0.5 + nearNdcY / 2;

    if (
      farNdcX <= 0.97 &&
      nearNdcX <= 0.97 &&
      topMargin >= minTopMargin &&
      bottomMargin >= 0.01
    ) {
      bestDistance = distance;
      bestTargetZ = targetZ;
    }
  }

  return {
    position: [
      0,
      bestDistance * SIN_PITCH,
      bestTargetZ + bestDistance * COS_PITCH,
    ],
    target: [0, 0, bestTargetZ],
    fov,
  };
}
