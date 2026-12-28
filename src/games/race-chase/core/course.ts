// Race Chase: the course the boat sailed across.
//
// Three gates (the rocks) at 380, 740 and 1080, each with a fast
// gap and a clean gap, and three gusts from 160, 520 and 860.
// Everything that depends on a seed comes from chance(seed).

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

  const gates = [380, 740, 1080].map((at) => {
    const side = c.choice([-1, 1]);
    return { at, fast: 5 * side, clean: -9 * side };
  });

  const gusts = [160, 520, 860].map((from) => ({
    from,
    to: from + 120,
    x: c.uniform(-11, 11),
    width: 11,
  }));

  return { length: TUNING.length, gates, gusts };
}
