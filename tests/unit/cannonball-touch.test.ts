import { describe, expect, it } from "vitest";
import { WINDOW_HEIGHT } from "../../src/games/cannonball-clash/core/constants";
import {
  moveFor,
  targetFor,
} from "../../src/games/cannonball-clash/view/touch";

const wideBox = { left: 10, top: 20, width: 200, height: 100 };
const tallBox = { left: 10, top: 20, width: 100, height: 200 };

describe("cannonball touch target", () => {
  it("follows clientY on a wide box", () => {
    expect(targetFor(10, 20, wideBox)).toBe(0);
    expect(targetFor(999, 70, wideBox)).toBe(WINDOW_HEIGHT / 2);
    expect(targetFor(-999, 120, wideBox)).toBe(WINDOW_HEIGHT);
  });

  it("follows clientX on a tall box", () => {
    expect(targetFor(10, 999, tallBox)).toBe(0);
    expect(targetFor(60, -999, tallBox)).toBe(WINDOW_HEIGHT / 2);
    expect(targetFor(110, 20, tallBox)).toBe(WINDOW_HEIGHT);
  });

  it("uses clientY on a square box", () => {
    const box = { left: 10, top: 20, width: 100, height: 100 };

    expect(targetFor(110, 20, box)).toBe(0);
    expect(targetFor(10, 120, box)).toBe(WINDOW_HEIGHT);
  });

  it("holds the ends on both shapes", () => {
    expect(targetFor(0, -50, wideBox)).toBe(0);
    expect(targetFor(0, 9999, wideBox)).toBe(WINDOW_HEIGHT);
    expect(targetFor(-50, 0, tallBox)).toBe(0);
    expect(targetFor(9999, 0, tallBox)).toBe(WINDOW_HEIGHT);
  });

  it("returns undefined for a box without size", () => {
    const boxes = [
      { left: 0, top: 0, width: 0, height: 100 },
      { left: 0, top: 0, width: 100, height: 0 },
      { left: 0, top: 0, width: 0, height: 0 },
      { left: 0, top: 0, width: -10, height: 100 },
      { left: 0, top: 0, width: 100, height: -10 },
    ];

    for (const box of boxes) {
      expect(targetFor(50, 50, box)).toBeUndefined();
    }
  });
});

describe("cannonball touch move", () => {
  it("uses dx on an upright box", () => {
    const box = { width: 100, height: 200 };

    expect(moveFor(50, 999, box)).toBe((50 / 100) * WINDOW_HEIGHT * 1.4);
    expect(moveFor(-25, 0, box)).toBe((-25 / 100) * WINDOW_HEIGHT * 1.4);
  });

  it("uses dy on a wide box", () => {
    const box = { width: 200, height: 100 };

    expect(moveFor(999, 50, box)).toBe((50 / 100) * WINDOW_HEIGHT * 1.4);
    expect(moveFor(0, -25, box)).toBe((-25 / 100) * WINDOW_HEIGHT * 1.4);
  });

  it("uses dy on a square box", () => {
    const box = { width: 100, height: 100 };

    expect(moveFor(80, 20, box)).toBe((20 / 100) * WINDOW_HEIGHT * 1.4);
  });

  it("returns 0 for a box without size", () => {
    const boxes = [
      { width: 0, height: 100 },
      { width: 100, height: 0 },
      { width: 0, height: 0 },
      { width: -10, height: 100 },
      { width: 100, height: -10 },
    ];

    for (const box of boxes) {
      expect(moveFor(30, 40, box)).toBe(0);
    }
  });
});
