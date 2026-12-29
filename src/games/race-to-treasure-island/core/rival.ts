// Race Chase: Long John, the rival boat.
//
// Units: meters and seconds. Nothing in this file touches the
// browser, the clock or Math.random.

import { chance } from "../../cannonball-clash/core/chance";
import type { Boat, BoatInput } from "./boat";
import type { Course } from "./course";
import { TUNING } from "./tuning";

export type Mood = {
  gust: number;
  fast: number;
  keep: number;
  from: number;
};

export type Level = {
  hunts: number;
  huntFrom: number;
  pressed: Mood;
  even: Mood;
  easy: Mood;
};

export const LEVELS: readonly Level[] = [
  {
    hunts: 0.3,
    huntFrom: 2240,
    pressed: { gust: 1, fast: 0.7, keep: 5, from: 45 },
    even: { gust: 0.35, fast: 0.25, keep: 45, from: 90 },
    easy: { gust: 0.1, fast: 0.1, keep: 70, from: 100 },
  },
  {
    hunts: 0.7,
    huntFrom: 1880,
    pressed: { gust: 1, fast: 0.7, keep: 5, from: 45 },
    even: { gust: 0.5, fast: 0.4, keep: 35, from: 80 },
    easy: { gust: 0.3, fast: 0.2, keep: 55, from: 95 },
  },
  {
    hunts: 1,
    huntFrom: 1140,
    pressed: { gust: 1, fast: 0.7, keep: 5, from: 45 },
    even: { gust: 0.65, fast: 0.5, keep: 30, from: 75 },
    easy: { gust: 0.45, fast: 0.3, keep: 45, from: 90 },
  },
  {
    hunts: 0.9,
    huntFrom: 1140,
    pressed: { gust: 1, fast: 0.7, keep: 5, from: 45 },
    even: { gust: 0.8, fast: 0.6, keep: 25, from: 70 },
    easy: { gust: 0.6, fast: 0.4, keep: 40, from: 80 },
  },
  {
    hunts: 1,
    huntFrom: 400,
    pressed: { gust: 1, fast: 0.9, keep: 5, from: 40 },
    even: { gust: 0.95, fast: 0.7, keep: 15, from: 55 },
    easy: { gust: 0.8, fast: 0.6, keep: 25, from: 65 },
  },
  {
    hunts: 1,
    huntFrom: 400,
    pressed: { gust: 1, fast: 0.9, keep: 5, from: 40 },
    even: { gust: 0.97, fast: 0.78, keep: 11, from: 49 },
    easy: { gust: 0.92, fast: 0.78, keep: 13, from: 50 },
  },
];

function moodOf(lead: number, level: Level): Mood {
  if (lead < -8) {
    return level.pressed;
  }
  if (lead > 4) {
    return level.easy;
  }
  return level.even;
}

export function createRival(seed: number, course: Course, number = 1) {
  const held = Math.min(LEVELS.length, Math.max(1, Math.round(number)));
  const level = LEVELS[held - 1];
  const c = chance(seed);
  const gateNumbers = course.gates.map(() => c.random());
  const gustNumbers = course.gusts.map(() => c.random());
  const hunts = c.random() < level.hunts;
  const gatePicked = course.gates.map(() => false);
  const gateFast = course.gates.map(() => false);
  const gustDecided = course.gusts.map(() => false);
  const gustTake = course.gusts.map(() => false);
  let boosting = false;

  function decide(boat: Boat, player: Boat): BoatInput {
    const mood = moodOf(boat.s - player.s, level);

    // Steer for a gate gap once close enough, or for a gust he took,
    // or keep his current x otherwise.
    let x = boat.x;

    const nextGateIndex = course.gates.findIndex((gate) => gate.at > boat.s);
    const nextGate =
      nextGateIndex === -1 ? undefined : course.gates[nextGateIndex];

    if (nextGate !== undefined && nextGate.at - boat.s < TUNING.lean + 10) {
      const gi = nextGateIndex;
      if (!gatePicked[gi]) {
        gatePicked[gi] = true;
        gateFast[gi] = gateNumbers[gi] < mood.fast;
      }
      x = gateFast[gi] ? nextGate.fast : nextGate.clean;
    } else {
      const nextGustIndex = course.gusts.findIndex((gust) => gust.to > boat.s);
      if (nextGustIndex !== -1) {
        const gust = course.gusts[nextGustIndex];
        const counts = nextGate === undefined || gust.from < nextGate.at;
        if (counts && gust.from - boat.s < 60) {
          const gi = nextGustIndex;
          if (!gustDecided[gi]) {
            gustDecided[gi] = true;
            gustTake[gi] = gustNumbers[gi] < mood.gust;
          }
          if (gustTake[gi]) {
            x = gust.x;
          }
        }
      }
    }

    if (
      hunts &&
      boat.s > level.huntFrom &&
      x === boat.x &&
      (nextGate === undefined || nextGate.at - boat.s >= TUNING.lean + 10)
    ) {
      x = boat.x;
      const behind = player.s - boat.s;
      if (behind > 0 && behind < 45) {
        x = player.x;
        if (behind < 8 && boat.wind > 50) {
          x = player.x > 0 ? player.x - 4 : player.x + 4;
        }
      }
    }

    const last60 = course.length - boat.s < 60;
    const inTakenGust = course.gusts.some(
      (gust, gi) =>
        gustTake[gi] &&
        boat.s >= gust.from &&
        boat.s <= gust.to &&
        Math.abs(boat.x - gust.x) <= gust.width / 2,
    );
    if (last60 || inTakenGust) {
      boosting = true;
    } else if (boosting) {
      boosting = boat.wind > mood.keep;
    } else {
      boosting = boat.wind > mood.from;
    }

    return { x, boost: boosting };
  }

  return { decide };
}
