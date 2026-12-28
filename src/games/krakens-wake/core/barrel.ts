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
  ASTEROID_POINTS_LARGE,
  ASTEROID_POINTS_MEDIUM,
  ASTEROID_POINTS_SMALL,
  ASTEROID_SPEED_MAX,
  ASTEROID_SPEED_MIN,
  ASTEROID_SPIN_MAX,
  ASTEROID_SPIN_MIN,
  ASTEROID_SPLIT_SPEED,
  halfWidth,
  SEAS,
  type Sea,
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

export function barrelPoints(radius: number, sea: Sea = SEAS.old): number {
  if (radius === sea.barrels[0]) {
    return ASTEROID_POINTS_LARGE;
  }
  if (radius === sea.barrels[1]) {
    return ASTEROID_POINTS_MEDIUM;
  }
  return ASTEROID_POINTS_SMALL;
}

export function createBarrel(
  chance: Chance,
  x: number,
  y: number,
  radius: number = SEAS.old.barrels[0],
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

export function updateBarrel(
  barrel: Barrel,
  dt: number,
  sea: Sea = SEAS.old,
): void {
  barrel.x += barrel.vx * sea.pace * dt;
  barrel.y += barrel.vy * sea.pace * dt;
  barrel.rotation += barrel.spin * dt;

  if (sea.shore) {
    const r = barrel.radius;
    if (barrel.y < r) {
      barrel.y = r;
      if (barrel.vy < 0) {
        barrel.vy = -barrel.vy;
      }
    } else if (barrel.y > sea.height - r) {
      barrel.y = sea.height - r;
      if (barrel.vy > 0) {
        barrel.vy = -barrel.vy;
      }
    }
    const middle = sea.width / 2;
    const limit = Math.max(0, halfWidth(sea, barrel.y) - r);
    if (barrel.x < middle - limit) {
      barrel.x = middle - limit;
      if (barrel.vx < 0) {
        barrel.vx = -barrel.vx;
      }
    } else if (barrel.x > middle + limit) {
      barrel.x = middle + limit;
      if (barrel.vx > 0) {
        barrel.vx = -barrel.vx;
      }
    }
    return;
  }

  const margin = barrel.radius + 10;
  if (barrel.x < -margin) {
    barrel.x = sea.width + margin;
  } else if (barrel.x > sea.width + margin) {
    barrel.x = -margin;
  }
  if (barrel.y < -margin) {
    barrel.y = sea.height + margin;
  } else if (barrel.y > sea.height + margin) {
    barrel.y = -margin;
  }
}

export function splitBarrel(
  barrel: Barrel,
  chance: Chance,
  sea: Sea = SEAS.old,
): Barrel[] {
  if (barrel.radius === sea.barrels[2]) {
    return [];
  }
  const newRadius =
    barrel.radius === sea.barrels[0] ? sea.barrels[1] : sea.barrels[2];
  const count = barrel.radius === sea.barrels[0] ? 2 : 3;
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
