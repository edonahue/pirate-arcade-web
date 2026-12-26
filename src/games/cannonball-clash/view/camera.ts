import { WINDOW_HEIGHT, WINDOW_WIDTH } from "../core/constants";

export function toWorld(x: number, y: number): [number, number] {
  return [(x - WINDOW_WIDTH / 2) / 100, (y - WINDOW_HEIGHT / 2) / 100];
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function computeWideCamera(
  width: number,
  height: number,
): {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
} {
  const aspect = width / height;

  // Narrower wide screens get a steeper, tighter view so the far end of the
  // deck stays readable. The interpolation is continuous across aspect ratios.
  const t = clamp((aspect - 1) / 1.4, 0, 1);
  const tilt = ((75 - 17 * t) * Math.PI) / 180;
  const fov = 35 + 7 * t;
  const tanHalfFov = Math.tan(((fov / 2) * Math.PI) / 180);
  const tanH = tanHalfFov * aspect;
  const cosT = Math.cos(tilt);
  const sinT = Math.sin(tilt);

  const fieldHalfWidth = WINDOW_WIDTH / 2 / 100;
  const fieldHalfDepth = WINDOW_HEIGHT / 2 / 100;
  const minHeight = aspect <= 1.35 ? 0.6 : 0.5;
  const maxHeight = 0.8;

  // Start from a horizontal fit with a small side margin, then adjust distance
  // so the deck height sits in range while keeping top/bottom room for UI.
  let distance = fieldHalfDepth * cosT + fieldHalfWidth / (0.94 * tanH);

  for (let i = 0; i < 8; i += 1) {
    const targetZ = balancedTargetZ(distance, cosT, fieldHalfDepth);
    const nearDepth = distance - (fieldHalfDepth - targetZ) * cosT;
    const farDepth = distance + (fieldHalfDepth + targetZ) * cosT;
    const nearNdc =
      ((fieldHalfDepth - targetZ) * sinT) / (nearDepth * tanHalfFov);
    const farNdc =
      ((fieldHalfDepth + targetZ) * sinT) / (farDepth * tanHalfFov);
    const heightSpan = (nearNdc + farNdc) / 2;
    const topMargin = 0.5 - farNdc / 2;
    const bottomMargin = 0.5 - nearNdc / 2;

    if (topMargin < 0.095 || bottomMargin < 0.045 || heightSpan > maxHeight) {
      distance *= 1.03;
      continue;
    }
    if (heightSpan < minHeight) {
      const minDistance =
        fieldHalfDepth * cosT + fieldHalfWidth / (0.96 * tanH);
      const nextDistance = distance * 0.985;
      if (nextDistance < minDistance) {
        distance = minDistance;
        break;
      }
      distance = nextDistance;
      continue;
    }
    break;
  }

  // Final pass: if the min-distance clamp left us a bit short on height,
  // keep the side margin (>=2%) and accept the closest balanced framing.
  const targetZ = balancedTargetZ(distance, cosT, fieldHalfDepth);

  return {
    position: [0, distance * sinT, targetZ + distance * cosT],
    target: [0, 0, targetZ],
    fov,
  };
}

function balancedTargetZ(
  distance: number,
  cosTilt: number,
  fieldHalfDepth: number,
): number {
  // Solve for the look-at z that balances top and bottom deck margins.
  const c = cosTilt;
  const d = distance;
  const f = fieldHalfDepth;
  return (-d + Math.sqrt(d * d + 4 * c * c * f * f)) / (2 * c);
}

function computeTallCamera(
  width: number,
  height: number,
): {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
} {
  const aspect = width / height;
  const fov = 35;
  const tan = Math.tan(((fov / 2) * Math.PI) / 180);
  const halfX = WINDOW_WIDTH / 200;
  const halfZ = WINDOW_HEIGHT / 200;

  // Near edge (player side): 92% of screen width, 76% from top.
  const depth = halfZ / (0.92 * tan * aspect);
  const rise = (1 - 2 * 0.76) * tan * depth;

  // Solve pitch p so the far edge (AI side) lands at 12.5% from top.
  // The far-edge screen height grows with p, so binary search works.
  let lo = 0.5;
  let hi = 1.5;
  for (let i = 0; i < 40; i += 1) {
    const mid = (lo + hi) / 2;
    const cosP = Math.cos(mid);
    const sinP = Math.sin(mid);
    const x = -halfX - depth * cosP - rise * sinP;
    const y = depth * sinP - rise * cosP;
    const along = (halfX - x) * cosP + y * sinP;
    const up = (halfX - x) * sinP - y * cosP;
    const screen = up / (along * tan);
    if (screen < 1 - 2 * 0.125) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const p = (lo + hi) / 2;
  const cosP = Math.cos(p);
  const sinP = Math.sin(p);
  const x = -halfX - depth * cosP - rise * sinP;
  const y = depth * sinP - rise * cosP;

  return {
    position: [x, y, 0],
    target: [x + y / Math.tan(p), 0, 0],
    fov,
  };
}

export function cameraFor(
  width: number,
  height: number,
): {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
} {
  if (height > width) {
    return computeTallCamera(width, height);
  }
  return computeWideCamera(width, height);
}
