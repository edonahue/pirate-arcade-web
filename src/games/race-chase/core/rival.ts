// Race Chase: Long John, the rival boat.
//
// Units: meters and seconds. Nothing in this file touches the
// browser, the clock or Math.random.

import { chance } from "../../cannonball-clash/core/chance";
import type { Boat, BoatInput } from "./boat";
import type { Course } from "./course";
import { TUNING } from "./tuning";

type Mood = {
  gust: number;
  fast: number;
  keep: number;
  from: number;
};

const MOODS: { pressed: Mood; even: Mood; easy: Mood } = {
  pressed: { gust: 0.8, fast: 0.5, keep: 15, from: 60 },
  even: { gust: 0.4, fast: 0.3, keep: 40, from: 90 },
  easy: { gust: 0, fast: 0, keep: 75, from: 100 },
};

function moodOf(lead: number): Mood {
  if (lead < -8) {
    return MOODS.pressed;
  }
  if (lead > 4) {
    return MOODS.easy;
  }
  return MOODS.even;
}

export function createRival(seed: number, course: Course) {
  const c = chance(seed);
  const gateNumbers = course.gates.map(() => c.random());
  const gustNumbers = course.gusts.map(() => c.random());
  const gatePicked = course.gates.map(() => false);
  const gateFast = course.gates.map(() => false);
  const gustDecided = course.gusts.map(() => false);
  const gustTake = course.gusts.map(() => false);
  let boosting = false;

  function decide(boat: Boat, player: Boat): BoatInput {
    const mood = moodOf(boat.s - player.s);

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
