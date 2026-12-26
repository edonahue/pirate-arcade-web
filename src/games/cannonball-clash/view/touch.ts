import { WINDOW_HEIGHT } from "../core/constants";

export function targetFor(
  clientX: number,
  clientY: number,
  box: { left: number; top: number; width: number; height: number },
): number | undefined {
  if (!(box.width > 0) || !(box.height > 0)) {
    return undefined;
  }

  const tall = box.height > box.width;
  const fraction = tall
    ? (clientX - box.left) / box.width
    : (clientY - box.top) / box.height;
  const clamped = Math.max(0, Math.min(1, fraction));

  return clamped * WINDOW_HEIGHT;
}

export function moveFor(
  dx: number,
  dy: number,
  box: { width: number; height: number },
): number {
  if (!(box.width > 0) || !(box.height > 0)) {
    return 0;
  }

  const tall = box.height > box.width;
  const fraction = tall ? dx / box.width : dy / box.height;

  return fraction * WINDOW_HEIGHT * 1.4;
}
