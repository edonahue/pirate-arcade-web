// Race Chase: the rules for one boat on the course.
//
// Units: meters and seconds. Nothing in this file touches the
// browser, the clock or Math.random.

import type { Course } from "./course";
import { TUNING } from "./tuning";

export type Boat = {
  s: number;
  x: number;
  vx: number;
  wind: number;
  locked: boolean;
  boosting: boolean;
  stun: number;
  fast: number;
  hits: number;
  knock: number;
  drafting: boolean;
};

export type BoatInput = { x: number; boost: boolean };

export function createBoat(s: number, x: number): Boat {
  return {
    s,
    x,
    vx: 0,
    wind: TUNING.wind,
    locked: false,
    boosting: false,
    stun: 0,
    fast: 0,
    hits: 0,
    knock: 0,
    drafting: false,
  };
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

export function stepBoat(
  boat: Boat,
  input: BoatInput,
  course: Course,
  dt: number,
  other?: Boat,
): void {
  const maxX = TUNING.half - TUNING.hullWidth / 2;

  // 1. Steering: the middle of the hull stays within half - hullWidth / 2.
  const knocked = boat.knock > 0;
  boat.knock = Math.max(0, boat.knock - dt);
  if (!knocked) {
    const limit = TUNING.side * (boat.stun > 0 ? TUNING.stunSteer : 1);
    const target = clamp(input.x, -maxX, maxX);
    const wanted = clamp((target - boat.x) / TUNING.smooth, -limit, limit);
    boat.vx += (wanted - boat.vx) * Math.min(1, (2 * dt) / TUNING.smooth);
    const oldX = boat.x;
    boat.x = clamp(boat.x + boat.vx * dt, -maxX, maxX);
    // The boat must not shoot past the place it steers for.
    if (
      (oldX < target && boat.x > target) ||
      (oldX > target && boat.x < target)
    ) {
      boat.x = target;
    }
  } else {
    boat.x = clamp(boat.x + boat.vx * dt, -maxX, maxX);
  }

  // 2. Wind: gusts, drafting and the boost lock.
  const inGust = course.gusts.some(
    (gust) =>
      boat.s >= gust.from &&
      boat.s <= gust.to &&
      Math.abs(boat.x - gust.x) <= gust.width / 2,
  );
  const drafting =
    other !== undefined &&
    other.s - boat.s > TUNING.hullLength / 2 &&
    other.s - boat.s < TUNING.draftLength + TUNING.hullLength &&
    Math.abs(other.x - boat.x) < TUNING.draftSide;
  boat.drafting = drafting;

  boat.boosting =
    input.boost && !boat.locked && boat.stun <= 0 && boat.wind > 0;

  if (boat.boosting) {
    const drain =
      TUNING.drain *
      (inGust ? TUNING.gustDrain : 1) *
      (drafting ? TUNING.draftDrain : 1);
    boat.wind = clamp(boat.wind - drain * dt, 0, TUNING.wind);
  } else {
    boat.wind = clamp(
      boat.wind + TUNING.refill * (drafting ? TUNING.draftRefill : 1) * dt,
      0,
      TUNING.wind,
    );
  }

  // 3. Speed: boost or base, times gust, fast and stun factors.
  const prevBow = boat.s + TUNING.hullLength / 2;
  const speed =
    (boat.boosting ? TUNING.boost : TUNING.base) *
    (inGust ? TUNING.gustSpeed : 1) *
    (boat.fast > 0 ? TUNING.fastSpeed : 1) *
    (boat.stun > 0 ? TUNING.stunSpeed : 1);
  const sailed = speed * dt;
  boat.fast = Math.max(0, boat.fast - sailed);
  boat.stun = Math.max(0, boat.stun - dt);
  boat.s += sailed;
  const newBow = boat.s + TUNING.hullLength / 2;

  // 4. Rocks: the bow passes a gate this step.
  for (const gate of course.gates) {
    if (prevBow <= gate.at && newBow > gate.at) {
      const through = (middle: number, gap: number): boolean =>
        Math.abs(boat.x - middle) <= (gap - TUNING.hullWidth) / 2;
      if (through(gate.fast, TUNING.gapFast)) {
        boat.fast = TUNING.fastFor;
      } else if (!through(gate.clean, TUNING.gapClean)) {
        boat.stun = TUNING.stun;
        boat.hits += 1;
        boat.wind = Math.max(0, boat.wind - TUNING.hitWind);
        boat.fast = 0;
      }
    }
  }

  // The boost locks at 0 wind and unlocks once relock is back.
  if (boat.wind <= 0) boat.locked = true;
  if (boat.locked && boat.wind >= TUNING.relock) boat.locked = false;
}
