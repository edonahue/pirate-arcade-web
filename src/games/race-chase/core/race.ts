// Race Chase: one race between the player and Long John.
//
// Units: meters and seconds. Nothing in this file touches the
// browser, the clock or Math.random.

import { createBoat, stepBoat } from "./boat";
import { createCourse } from "./course";
import { createRival } from "./rival";
import { TUNING } from "./tuning";
import type { Boat, BoatInput } from "./boat";
import type { Course } from "./course";

export type RaceState = {
  me: Boat;
  rival: Boat;
  time: number;
  over: null | "won" | "lost";
};

export type Race = {
  readonly course: Course;
  state: RaceState;
  step(dt: number, input: BoatInput): void;
};

export function createRace(seed: number): Race {
  const course = createCourse(seed);
  const me = createBoat(0, -4);
  const rival = createBoat(TUNING.lead, 4);
  const decideRival = createRival(seed, course);
  const state: RaceState = { me, rival, time: 0, over: null };

  function step(dt: number, input: BoatInput): void {
    if (state.over !== null) {
      return;
    }

    const rivalInput = decideRival.decide(rival, me);
    stepBoat(me, input, course, dt, rival);
    stepBoat(rival, rivalInput, course, dt, me);
    state.time += dt;

    if (me.s >= course.length) {
      state.over = "won";
    } else if (rival.s >= course.length) {
      state.over = "lost";
    }
  }

  return { course, state, step };
}
