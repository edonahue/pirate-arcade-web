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

export type Barrel = { s: number; x: number };

export type RaceState = {
  me: Boat;
  rival: Boat;
  time: number;
  over: null | "won" | "lost";
  barrels: Barrel[];
  warn: number;
  rams: number;
  rammed: number;
  barrelHits: number;
};

export type Race = {
  readonly course: Course;
  state: RaceState;
  step(dt: number, input: BoatInput): void;
};

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

export function createRace(seed: number, level = 1): Race {
  const course = createCourse(seed);
  const me = createBoat(0, -4);
  const rival = createBoat(TUNING.lead, 4);
  const decideRival = createRival(seed, course, level);
  const state: RaceState = {
    me,
    rival,
    time: 0,
    over: null,
    barrels: [],
    warn: 0,
    rams: 0,
    rammed: 0,
    barrelHits: 0,
  };

  let bumpRest = 0;
  let barrelRest = 3;
  let dropped = 0;

  function bump(dt: number): void {
    bumpRest = Math.max(0, bumpRest - dt);
    const ahead = rival.s - me.s;
    const apart = rival.x - me.x;
    if (
      Math.abs(ahead) >= TUNING.hullLength ||
      Math.abs(apart) >= TUNING.hullWidth
    ) {
      return;
    }
    if (Math.abs(ahead) > TUNING.hullLength - 1.5) {
      if (ahead > 0) {
        me.s = rival.s - TUNING.hullLength;
      } else {
        rival.s = me.s - TUNING.hullLength;
      }
      return;
    }

    const side = apart < 0 ? -1 : 1;
    const middle = clamp(
      (me.x + rival.x) / 2,
      -(TUNING.half - TUNING.hullWidth),
      TUNING.half - TUNING.hullWidth,
    );
    me.x = middle - (side * TUNING.hullWidth) / 2;
    rival.x = middle + (side * TUNING.hullWidth) / 2;

    const mine = me.vx * side;
    const his = -rival.vx * side;
    if (bumpRest > 0 || Math.abs(mine - his) < TUNING.bumpFrom) {
      return;
    }

    let hit: Boat;
    let way: number;
    if (mine > his) {
      hit = rival;
      way = side;
      state.rams += 1;
    } else {
      hit = me;
      way = -side;
      state.rammed += 1;
    }
    hit.vx = way * TUNING.knockSide;
    hit.knock = TUNING.knock;
    hit.stun = Math.max(hit.stun, TUNING.knock);
    hit.wind = Math.max(0, hit.wind - TUNING.bumpWind);
    bumpRest = TUNING.bumpRest;
  }

  function barrels(dt: number): void {
    barrelRest = Math.max(0, barrelRest - dt);

    if (state.warn > 0) {
      state.warn = Math.max(0, state.warn - dt);
      if (state.warn === 0) {
        state.barrels.push({ s: rival.s - 4, x: rival.x });
        dropped += 1;
        barrelRest = TUNING.barrelRest;
      }
    } else {
      const gap = rival.s - me.s;
      const noGateAhead = !course.gates.some(
        (gate) => gate.at > me.s - 5 && gate.at < rival.s + 70,
      );
      if (
        barrelRest === 0 &&
        dropped < TUNING.barrelMax &&
        gap > TUNING.hullLength + 3 &&
        gap < 45 &&
        Math.abs(rival.x - me.x) < 6 &&
        noGateAhead
      ) {
        state.warn = TUNING.barrelWarn;
      }
    }

    const kept: Barrel[] = [];
    for (const b of state.barrels) {
      b.s += TUNING.barrelDrift * dt;
      const hit =
        Math.abs(b.s - me.s) < TUNING.hullLength / 2 + 1 &&
        Math.abs(b.x - me.x) < (TUNING.hullWidth + TUNING.barrelWidth) / 2;
      if (hit) {
        me.stun = Math.max(me.stun, TUNING.barrelStun);
        me.wind = Math.max(0, me.wind - TUNING.barrelWind);
        state.barrelHits += 1;
        continue;
      }
      if (b.s < me.s - 30) {
        continue;
      }
      kept.push(b);
    }
    state.barrels = kept;
  }

  function step(dt: number, input: BoatInput): void {
    if (state.over !== null) {
      return;
    }

    const rivalInput = decideRival.decide(rival, me);
    stepBoat(me, input, course, dt, rival);
    stepBoat(rival, rivalInput, course, dt, me);
    bump(dt);
    barrels(dt);
    if (me.wind <= 0) me.locked = true;
    if (rival.wind <= 0) rival.locked = true;
    state.time += dt;

    if (me.s >= course.length) {
      state.over = "won";
    } else if (rival.s >= course.length) {
      state.over = "lost";
    }
  }

  return { course, state, step };
}
