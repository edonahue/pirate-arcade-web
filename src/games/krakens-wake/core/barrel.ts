// Kraken's Wake: barrels (the old asteroid sprites).
//
// Pure rules: no drawing, sound, timers, browser access, or randomness of
// its own. Every random draw goes through the shared chance generator.
//
// Traps to keep in sync with the old game:
//   - a new Barrel always consumes angle, speed, spin, rotation and a hull
//     colour, even when vx and vy are passed in
//   - a child draws its own (unused) angle and speed again after the split
//     vector has been drawn
//   - collisions use pygame.Rect-style truncated boxes, not circles

import type { Chance } from "../../cannonball-clash/core/chance";
import {
  ASTEROID_LARGE_RADIUS,
  ASTEROID_MEDIUM_RADIUS,
  ASTEROID_POINTS_LARGE,
  ASTEROID_POINTS_MEDIUM,
  ASTEROID_POINTS_SMALL,
  ASTEROID_SMALL_RADIUS,
  ASTEROID_SPEED_MAX,
  ASTEROID_SPEED_MIN,
  ASTEROID_SPIN_MAX,
  ASTEROID_SPIN_MIN,
  ASTEROID_SPLIT_SPEED,
  WINDOW_HEIGHT,
  WINDOW_WIDTH,
} from "./constants";

export type HullColor = readonly [number, number, number];

const HULL_COLORS: readonly HullColor[] = [
  [150, 95, 45],
  [120, 70, 40],
  [100, 55, 25],
  [80, 50, 20],
  [60, 40, 15],
  [90, 60, 30],
];

export interface Barrel {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  spin: number;
  rotation: number;
  hullColor: HullColor;
  alive: boolean;
}

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return (
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  );
}

export function centeredRect(x: number, y: number, radius: number): Rect {
  const width = Math.trunc(radius * 2);
  const height = Math.trunc(radius * 2);
  const left = Math.trunc(x - radius);
  const top = Math.trunc(y - radius);
  return { left, top, right: left + width, bottom: top + height };
}

export function barrelRect(barrel: Barrel): Rect {
  return centeredRect(barrel.x, barrel.y, barrel.radius);
}

export function barrelPoints(radius: number): number {
  if (radius === ASTEROID_LARGE_RADIUS) {
    return ASTEROID_POINTS_LARGE;
  }
  if (radius === ASTEROID_MEDIUM_RADIUS) {
    return ASTEROID_POINTS_MEDIUM;
  }
  return ASTEROID_POINTS_SMALL;
}

export function createBarrel(
  chance: Chance,
  x: number,
  y: number,
  radius: number = ASTEROID_LARGE_RADIUS,
  vx?: number,
  vy?: number,
): Barrel {
  const angle = chance.uniform(0, Math.PI * 2);
  const speed = chance.uniform(ASTEROID_SPEED_MIN, ASTEROID_SPEED_MAX);
  const barrelVx = vx ?? Math.cos(angle) * speed;
  const barrelVy = vy ?? Math.sin(angle) * speed;
  const spin = chance.uniform(ASTEROID_SPIN_MIN, ASTEROID_SPIN_MAX);
  const rotation = chance.uniform(0, 360);
  const hullColor = chance.choice(HULL_COLORS);
  return {
    x,
    y,
    vx: barrelVx,
    vy: barrelVy,
    radius,
    spin,
    rotation,
    hullColor,
    alive: true,
  };
}

export function updateBarrel(barrel: Barrel, dt: number): void {
  barrel.x += barrel.vx * dt;
  barrel.y += barrel.vy * dt;
  barrel.rotation += barrel.spin * dt;

  const margin = barrel.radius + 10;
  if (barrel.x < -margin) {
    barrel.x = WINDOW_WIDTH + margin;
  } else if (barrel.x > WINDOW_WIDTH + margin) {
    barrel.x = -margin;
  }
  if (barrel.y < -margin) {
    barrel.y = WINDOW_HEIGHT + margin;
  } else if (barrel.y > WINDOW_HEIGHT + margin) {
    barrel.y = -margin;
  }
}

export function splitBarrel(barrel: Barrel, chance: Chance): Barrel[] {
  if (barrel.radius === ASTEROID_SMALL_RADIUS) {
    return [];
  }
  const newRadius =
    barrel.radius === ASTEROID_LARGE_RADIUS
      ? ASTEROID_MEDIUM_RADIUS
      : ASTEROID_SMALL_RADIUS;
  const count = barrel.radius === ASTEROID_LARGE_RADIUS ? 2 : 3;
  const children: Barrel[] = [];
  for (let i = 0; i < count; i += 1) {
    const angle = chance.uniform(0, Math.PI * 2);
    const speed = chance.uniform(
      ASTEROID_SPLIT_SPEED * 0.6,
      ASTEROID_SPLIT_SPEED,
    );
    const x = barrel.x + chance.uniform(-10, 10);
    const y = barrel.y + chance.uniform(-10, 10);
    const vx = barrel.vx + Math.cos(angle) * speed;
    const vy = barrel.vy + Math.sin(angle) * speed;
    children.push(createBarrel(chance, x, y, newRadius, vx, vy));
  }
  return children;
}
