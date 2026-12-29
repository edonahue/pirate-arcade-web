// Race Chase: the course the boat sailed across.
//
// Six gates (the rocks) at 380, 760, 1140, 1500, 1860 and 2240,
// each with a fast gap and a clean gap, and five gusts from 160,
// 540, 920, 1640 and 2020. Everything that depends on a seed comes
// from chance(seed).

import { chance } from "../../cannonball-clash/core/chance";
import { TUNING } from "./tuning";

export type Gate = { at: number; fast: number; clean: number };
export type Gust = { from: number; to: number; x: number; width: number };
export type Course = { length: number; gates: Gate[]; gusts: Gust[] };

export function createCourse(seed: number): Course {
  const c = chance(seed);
  // Throw away the first few numbers: seeds next to each other
  // must hand out different courses.
  for (let i = 0; i < 3; i += 1) c.random();

  const gates = [380, 760, 1140, 1500, 1860, 2240].map((at) => {
    const side = c.choice([-1, 1]);
    return { at, fast: 5 * side, clean: -9 * side };
  });

  const gusts = [160, 540, 920, 1640, 2020].map((from) => ({
    from,
    to: from + 120,
    x: c.uniform(-11, 11),
    width: 11,
  }));

  return { length: TUNING.length, gates, gusts };
}

// How far the middle of the channel has turned to the side at s.
// Only the drawing uses it, the rules sail a straight course.
export function bend(s: number): number {
  const turn = (from: number, to: number, by: number): number => {
    const t = Math.min(1, Math.max(0, (s - from) / (to - from)));
    return by * t * t * (3 - 2 * t);
  };
  return turn(780, 1120, 60) + turn(1520, 1980, -110);
}
