import { describe, expect, it } from "vitest";
import { createRace } from "../../src/games/race-to-treasure-island/core/race";
import type { BoatInput } from "../../src/games/race-to-treasure-island/core/boat";
import type {
  Race,
  RaceState,
} from "../../src/games/race-to-treasure-island/core/race";
import { TUNING } from "../../src/games/race-to-treasure-island/core/tuning";

const dt = 1 / 60;
const maxSteps = 10000;

function drive(race: Race, input: BoatInput): RaceState["over"] {
  let steps = 0;
  while (race.state.over === null && steps < maxSteps) {
    race.step(dt, input);
    steps += 1;
  }
  expect(steps).toBeLessThan(maxSteps);
  return race.state.over;
}

describe("race chase race", () => {
  it("gives the same race for the same seed and inputs", () => {
    const inputs: BoatInput[] = [
      { x: 0, boost: false },
      { x: 0, boost: true },
      { x: -8, boost: true },
      { x: 8, boost: false },
    ];
    for (const seed of [1, 7, 42, 100]) {
      const a = createRace(seed);
      const b = createRace(seed);
      let steps = 0;
      while (a.state.over === null && steps < maxSteps) {
        const input = inputs[steps % inputs.length];
        a.step(dt, input);
        b.step(dt, input);
        expect(a.state.me.s).toBeCloseTo(b.state.me.s, 9);
        expect(a.state.me.x).toBeCloseTo(b.state.me.x, 9);
        expect(a.state.rival.s).toBeCloseTo(b.state.rival.s, 9);
        expect(a.state.rival.x).toBeCloseTo(b.state.rival.x, 9);
        expect(a.state.time).toBe(b.state.time);
        steps += 1;
      }
      expect(a.state.over).toBe(b.state.over);
    }
  });

  it("runs alike with no level and level 1", () => {
    for (const seed of [1, 7, 42, 100]) {
      const a = createRace(seed);
      const b = createRace(seed, 1);
      let steps = 0;
      while (a.state.over === null && steps < maxSteps) {
        a.step(dt, { x: 0, boost: true });
        b.step(dt, { x: 0, boost: true });
        expect(a.state.me.s).toBeCloseTo(b.state.me.s, 9);
        expect(a.state.me.x).toBeCloseTo(b.state.me.x, 9);
        expect(a.state.rival.s).toBeCloseTo(b.state.rival.s, 9);
        expect(a.state.rival.x).toBeCloseTo(b.state.rival.x, 9);
        expect(a.state.time).toBe(b.state.time);
        steps += 1;
      }
      expect(a.state.over).toBe(b.state.over);
    }
  });

  it("always ends", () => {
    for (const seed of [1, 2, 3, 42, 999]) {
      expect(drive(createRace(seed), { x: 0, boost: true })).not.toBeNull();
      expect(drive(createRace(seed), { x: 0, boost: false })).not.toBeNull();
    }
  });

  it("never lets the rival sail faster than a boat can", () => {
    const limit =
      TUNING.boost * TUNING.gustSpeed * TUNING.fastSpeed * dt + 1e-9;
    for (const seed of [3, 11, 42]) {
      const race = createRace(seed);
      let previous = race.state.rival.s;
      while (race.state.over === null) {
        race.step(dt, { x: 0, boost: true });
        const sailed = race.state.rival.s - previous;
        expect(sailed).toBeGreaterThanOrEqual(0);
        expect(sailed).toBeLessThanOrEqual(limit);
        previous = race.state.rival.s;
      }
    }
  });

  it("is lined up with a gap 20 m before every gate", () => {
    const tolerance = TUNING.gapClean / 2 + TUNING.hullWidth / 2 + 1;
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
      const race = createRace(seed);
      const gates = race.course.gates;
      let gateIndex = 0;
      let previous = race.state.rival.s;
      while (gateIndex < gates.length && race.state.over === null) {
        const gate = gates[gateIndex];
        race.step(dt, { x: 0, boost: false });
        const now = race.state.rival.s;
        if (previous < gate.at - 20 && now >= gate.at - 20) {
          const toFast = Math.abs(race.state.rival.x - gate.fast);
          const toClean = Math.abs(race.state.rival.x - gate.clean);
          expect(Math.min(toFast, toClean)).toBeLessThanOrEqual(tolerance);
          gateIndex += 1;
        }
        previous = now;
      }
      expect(gateIndex).toBe(gates.length);
    }
  });

  it("bumps from the side", () => {
    const race = createRace(1);
    const { me, rival } = race.state;
    me.s = 100;
    rival.s = 100;
    me.x = 0;
    rival.x = 1.5;
    me.vx = 8;
    rival.vx = 0;
    race.step(dt, { x: 0, boost: false });
    expect(race.state.rams).toBe(1);
    expect(race.state.rammed).toBe(0);
    expect(race.state.rival.knock).toBeGreaterThan(0);
    expect(race.state.rival.stun).toBeGreaterThan(0);
  });

  it("locks a rammed boat at 0 wind", () => {
    const race = createRace(1);
    const { me, rival } = race.state;
    me.s = 100;
    rival.s = 100;
    me.x = 0;
    rival.x = 1.5;
    me.vx = 0;
    rival.vx = -10;
    me.wind = 1;
    race.step(dt, { x: 0, boost: false });
    expect(race.state.me.wind).toBe(0);
    expect(race.state.me.locked).toBe(true);
  });

  it("stays behind instead of sailing through", () => {
    const race = createRace(1);
    const { me, rival } = race.state;
    me.s = 100;
    rival.s = 104.2;
    me.x = 0;
    rival.x = 0;
    me.vx = 0;
    rival.vx = 0;
    race.step(dt, { x: 0, boost: false });
    expect(race.state.rival.s - race.state.me.s).toBeCloseTo(
      TUNING.hullLength,
      1,
    );
  });

  it("drops a barrel that can hit the player", () => {
    const race = createRace(1);
    const { me, rival } = race.state;
    me.s = 100;
    rival.s = 120;
    let hit = false;
    for (let i = 0; i < 600 && race.state.over === null; i++) {
      me.x = 0;
      rival.x = 0;
      me.vx = 0;
      rival.vx = 0;
      race.step(dt, { x: 0, boost: false });
      if (race.state.barrelHits > 0) {
        hit = true;
        break;
      }
    }
    expect(hit).toBe(true);
  });
});
