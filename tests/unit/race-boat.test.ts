import { describe, expect, it } from "vitest";
import {
  createBoat,
  stepBoat,
} from "../../src/games/race-to-treasure-island/core/boat";
import {
  bend,
  createCourse,
} from "../../src/games/race-to-treasure-island/core/course";
import { TUNING } from "../../src/games/race-to-treasure-island/core/tuning";
import type { Course } from "../../src/games/race-to-treasure-island/core/course";
import type { Boat } from "../../src/games/race-to-treasure-island/core/boat";

const halfHull = TUNING.hullWidth / 2;

function course(): Course {
  return { length: TUNING.length, gates: [], gusts: [] };
}

function gustCourse(): Course {
  return {
    length: TUNING.length,
    gates: [],
    gusts: [{ from: 100, to: 200, x: 0, width: 11 }],
  };
}

function gateCourse(): Course {
  return {
    length: TUNING.length,
    gates: [{ at: 380, fast: 5, clean: -9 }],
    gusts: [],
  };
}

function boatAtGate(x: number): Boat {
  return createBoat(380 - TUNING.hullLength / 2, x);
}

function waitForUnlock(boat: Boat, courseArg: Course): void {
  for (let i = 0; i < 100 && boat.locked; i += 1) {
    stepBoat(boat, { x: 0, boost: true }, courseArg, 0.1);
  }
}

describe("race chase course", () => {
  it("gives the same course for the same seed", () => {
    expect(createCourse(42)).toEqual(createCourse(42));
    expect(JSON.stringify(createCourse(7))).toBe(
      JSON.stringify(createCourse(7)),
    );
  });

  it("gives different courses for seeds next to each other", () => {
    for (let seed = 1; seed <= 19; seed += 1) {
      expect(JSON.stringify(createCourse(seed))).not.toBe(
        JSON.stringify(createCourse(seed + 1)),
      );
    }
  });

  it("has the six gates, five gusts and the course length", () => {
    const c = createCourse(3);
    expect(c.length).toBe(TUNING.length);

    expect(c.gates.map((gate) => gate.at)).toEqual([
      380, 760, 1140, 1500, 1860, 2240,
    ]);
    for (const gate of c.gates) {
      expect(Math.abs(gate.fast)).toBe(5);
      expect(Math.abs(gate.clean)).toBe(9);
      expect(gate.fast * gate.clean).toBe(-45);
    }

    expect(c.gusts.map((gust) => gust.from)).toEqual([
      160, 540, 920, 1640, 2020,
    ]);
    for (const gust of c.gusts) {
      expect(gust.to - gust.from).toBe(120);
      expect(gust.width).toBe(11);
      expect(gust.x).toBeGreaterThanOrEqual(-11);
      expect(gust.x).toBeLessThanOrEqual(11);
    }
  });

  it("bends the channel smoothly and then holds", () => {
    expect(bend(0)).toBe(0);
    expect(bend(780)).toBe(0);
    expect(bend(950)).toBeCloseTo(30, 9);
    expect(bend(1120)).toBe(60);
    expect(bend(1400)).toBe(60);
    expect(bend(1750)).toBeCloseTo(5, 9);
    expect(bend(1980)).toBe(-50);
    expect(bend(2600)).toBe(-50);
  });
});

describe("race chase speed", () => {
  it("sails at base speed without boost", () => {
    const boat = createBoat(0, 0);
    stepBoat(boat, { x: 0, boost: false }, course(), 1 / 60);
    expect(boat.s).toBeCloseTo(TUNING.base / 60, 9);
    expect(boat.boosting).toBe(false);
    expect(boat.wind).toBeCloseTo(TUNING.wind, 9);
  });

  it("sails at boost speed with boost", () => {
    const boat = createBoat(0, 0);
    stepBoat(boat, { x: 0, boost: true }, course(), 1 / 60);
    expect(boat.boosting).toBe(true);
    expect(boat.s).toBeCloseTo(TUNING.boost / 60, 9);
    expect(boat.wind).toBeCloseTo(TUNING.wind - TUNING.drain / 60, 9);
  });

  it("sails faster in a gust and refills wind when not boosting", () => {
    const boat = createBoat(150, 3);
    stepBoat(boat, { x: 0, boost: false }, gustCourse(), 1 / 60);
    expect(boat.s).toBeCloseTo(150 + (TUNING.base * TUNING.gustSpeed) / 60, 9);
  });

  it("drains wind slower in a gust while boosting", () => {
    const boat = createBoat(150, 0);
    stepBoat(boat, { x: 0, boost: true }, gustCourse(), 1 / 60);
    expect(boat.s).toBeCloseTo(150 + (TUNING.boost * TUNING.gustSpeed) / 60, 9);
    expect(boat.wind).toBeCloseTo(
      TUNING.wind - (TUNING.drain * TUNING.gustDrain) / 60,
      9,
    );
  });

  it("drains wind slower in the wake of another boat", () => {
    const boat = createBoat(100, 0);
    const other = createBoat(100 + 10, 0); // 10 m ahead, straight behind them
    stepBoat(boat, { x: 0, boost: true }, course(), 1 / 60, other);
    expect(boat.wind).toBeCloseTo(
      TUNING.wind - (TUNING.drain * TUNING.draftDrain) / 60,
      9,
    );
  });

  it("refills wind faster in the wake of another boat", () => {
    const boat = createBoat(100, 0);
    const other = createBoat(100 + 10, 0);
    boat.wind = 50;
    stepBoat(boat, { x: 0, boost: false }, course(), 1 / 60, other);
    expect(boat.drafting).toBe(true);
    expect(boat.wind).toBeCloseTo(
      50 + (TUNING.refill * TUNING.draftRefill) / 60,
      9,
    );
  });

  it("does not draft a boat far ahead or off to the side", () => {
    const far = createBoat(100 + 20, 0);
    const off = createBoat(100 + 10, 3);
    const boatFar = createBoat(100, 0);
    const boatOff = createBoat(100, 0);
    stepBoat(boatFar, { x: 0, boost: true }, course(), 1 / 60, far);
    stepBoat(boatOff, { x: 0, boost: true }, course(), 1 / 60, off);
    expect(boatFar.wind).toBeCloseTo(TUNING.wind - TUNING.drain / 60, 9);
    expect(boatOff.wind).toBeCloseTo(TUNING.wind - TUNING.drain / 60, 9);
  });

  it("falls back to base speed once the fast bonus runs out", () => {
    const boat = createBoat(0, 0);
    boat.fast = 0.2;
    stepBoat(boat, { x: 0, boost: false }, course(), 1 / 60);
    expect(boat.s).toBeCloseTo((TUNING.base * TUNING.fastSpeed) / 60, 9);
    expect(boat.fast).toBe(0);

    const sBefore = boat.s;
    stepBoat(boat, { x: 0, boost: false }, course(), 1 / 60);
    expect(boat.s - sBefore).toBeCloseTo(TUNING.base / 60, 9);
  });
});

describe("race chase lock", () => {
  it("locks at 0 wind and unlocks once relock is back", () => {
    const boat = createBoat(0, 0);
    boat.wind = 5;

    for (let i = 0; i < 10 && !boat.locked; i += 1) {
      stepBoat(boat, { x: 0, boost: true }, course(), 0.1);
    }
    expect(boat.wind).toBe(0);
    expect(boat.locked).toBe(true);

    stepBoat(boat, { x: 0, boost: true }, course(), 0.1);
    expect(boat.boosting).toBe(false);
    expect(boat.wind).toBeCloseTo(1, 9);

    waitForUnlock(boat, course());
    expect(boat.locked).toBe(false);
    expect(boat.wind).toBeGreaterThanOrEqual(TUNING.relock);
  });
});

describe("race chase gaps", () => {
  it("sails through the fast gap and gets the fast bonus", () => {
    const boat = boatAtGate(5);
    stepBoat(boat, { x: 5, boost: false }, gateCourse(), 1 / 60);
    expect(boat.fast).toBe(TUNING.fastFor);
    expect(boat.hits).toBe(0);
    expect(boat.stun).toBe(0);
    expect(boat.wind).toBeCloseTo(TUNING.wind, 9);

    // The bonus speeds the boat up on the next steps.
    const sBefore = boat.s;
    stepBoat(boat, { x: 5, boost: false }, gateCourse(), 1 / 60);
    expect(boat.s - sBefore).toBeCloseTo(
      (TUNING.base * TUNING.fastSpeed) / 60,
      9,
    );
  });

  it("sails through the clean gap with no bonus and no hit", () => {
    const boat = boatAtGate(-9);
    stepBoat(boat, { x: -9, boost: false }, gateCourse(), 1 / 60);
    expect(boat.fast).toBe(0);
    expect(boat.hits).toBe(0);
    expect(boat.stun).toBe(0);
    expect(boat.wind).toBeCloseTo(TUNING.wind, 9);
  });

  it("hits the rocks when neither gap fits and sails on slowly", () => {
    const boat = boatAtGate(0);
    boat.fast = 30;
    stepBoat(boat, { x: 0, boost: false }, gateCourse(), 1 / 60);
    expect(boat.hits).toBe(1);
    expect(boat.stun).toBe(TUNING.stun);
    expect(boat.wind).toBeCloseTo(TUNING.wind - TUNING.hitWind, 9);
    expect(boat.fast).toBe(0);

    const sBefore = boat.s;
    stepBoat(boat, { x: 0, boost: false }, gateCourse(), 1 / 60);
    expect(boat.s - sBefore).toBeCloseTo(
      (TUNING.base * TUNING.stunSpeed) / 60,
      9,
    );
  });
});

describe("race chase steering", () => {
  it("never shoots past the place it steers for", () => {
    const boat = createBoat(0, 0);
    boat.vx = 100;
    stepBoat(boat, { x: 5, boost: false }, course(), 0.5);
    expect(boat.x).toBe(5);
  });

  it("lets a knocked boat be pushed without steering", () => {
    const boat = createBoat(0, 0);
    boat.vx = 10;
    boat.knock = 0.4;
    stepBoat(boat, { x: -5, boost: false }, course(), 1 / 60);
    expect(boat.x).toBeCloseTo(10 / 60, 9);
    expect(boat.vx).toBe(10);
    expect(boat.knock).toBeCloseTo(0.4 - 1 / 60, 9);
  });

  it("keeps a knocked boat inside the edges", () => {
    const boat = createBoat(0, TUNING.half - halfHull - 0.1);
    boat.vx = 100;
    boat.knock = 0.4;
    stepBoat(boat, { x: 0, boost: false }, course(), 1 / 60);
    expect(boat.x).toBe(TUNING.half - halfHull);
    expect(boat.vx).toBe(100);
  });

  it("steers again once the knock has passed", () => {
    const boat = createBoat(0, 0);
    boat.vx = 10;
    boat.knock = 0.01;
    stepBoat(boat, { x: 5, boost: false }, course(), 1 / 60);
    expect(boat.knock).toBe(0);
    const x = boat.x;
    stepBoat(boat, { x: 5, boost: false }, course(), 1 / 60);
    expect(boat.x).toBeGreaterThan(x);
    expect(boat.vx).not.toBe(10);
  });

  it("keeps the hull middle within the half minus half hull", () => {
    const boat = createBoat(0, 0);
    for (let i = 0; i < 200; i += 1) {
      stepBoat(boat, { x: 30, boost: false }, course(), 0.05);
      expect(Math.abs(boat.x)).toBeLessThanOrEqual(TUNING.half - halfHull);
    }
    expect(boat.x).toBeCloseTo(TUNING.half - halfHull, 9);
  });
});
