import { describe, expect, it } from "vitest";
import {
  createEvening,
  eveningOf,
} from "../../src/games/treasure-cove/view/evening";

const STAGES = 3;
const TOTAL = 40;

describe("treasure cove evening", () => {
  it("is 0 at the start of the first wall", () => {
    expect(eveningOf(1, TOTAL, TOTAL, STAGES)).toBe(0);
  });

  it("is a sixth of the way with half of the first wall left", () => {
    expect(eveningOf(1, TOTAL / 2, TOTAL, STAGES)).toBeCloseTo(1 / 6);
  });

  it("is at the start of the second and third walls", () => {
    expect(eveningOf(2, TOTAL, TOTAL, STAGES)).toBeCloseTo(1 / 3);
    expect(eveningOf(3, TOTAL, TOTAL, STAGES)).toBeCloseTo(2 / 3);
  });

  it("is 1 when the last wall is down", () => {
    expect(eveningOf(3, 0, TOTAL, STAGES)).toBe(1);
  });

  it("falls back to the stage start when total is 0", () => {
    expect(eveningOf(1, TOTAL, 0, STAGES)).toBe(0);
    expect(eveningOf(2, TOTAL, 0, STAGES)).toBeCloseTo(1 / 3);
    expect(eveningOf(3, 0, 0, STAGES)).toBeCloseTo(2 / 3);
  });

  it("falls back to the stage start when a value is NaN", () => {
    expect(eveningOf(2, TOTAL, Number.NaN, STAGES)).toBeCloseTo(1 / 3);
    expect(eveningOf(2, Number.NaN, TOTAL, STAGES)).toBeCloseTo(1 / 3);
    expect(eveningOf(3, 0, Number.NaN, STAGES)).toBeCloseTo(2 / 3);
    expect(eveningOf(Number.NaN, TOTAL, TOTAL, STAGES)).toBe(0);
  });

  it("glides towards the target without jumping", () => {
    const evening = createEvening();
    expect(evening.value).toBe(0);

    const value = evening.update(1, 1 / 60);
    expect(value).toBe(evening.value);
    expect(value).toBeGreaterThan(0);
    expect(value).toBeLessThan(0.01);
  });

  it("is more than 0.6 of the way after 2.5 seconds", () => {
    const evening = createEvening();
    for (let i = 0; i < 150; i += 1) {
      evening.update(1, 1 / 60);
    }
    expect(evening.value).toBeGreaterThan(0.6);
    expect(evening.value).toBeLessThan(0.65);
  });

  it("caps a long step at 0.1 seconds", () => {
    const evening = createEvening();
    expect(evening.update(1, 10)).toBeLessThan(0.05);
  });

  it("goes back at once for a new game", () => {
    const evening = createEvening();
    for (let i = 0; i < 150; i += 1) {
      evening.update(1, 1 / 60);
    }
    expect(evening.value).toBeGreaterThan(0.6);

    expect(evening.update(0, 1 / 60)).toBe(0);
    expect(evening.value).toBe(0);
  });

  it("ignores NaN", () => {
    const evening = createEvening();
    expect(evening.update(1, Number.NaN)).toBe(0);
    expect(evening.update(Number.NaN, 1 / 60)).toBe(0);
    expect(evening.value).toBe(0);
  });

  it("resets to the start", () => {
    const evening = createEvening();
    evening.update(1, 0.1);
    expect(evening.value).toBeGreaterThan(0);

    evening.reset();
    expect(evening.value).toBe(0);
  });
});
