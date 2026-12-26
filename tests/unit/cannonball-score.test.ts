import { describe, expect, it } from "vitest";
import { leftToWin } from "../../src/games/cannonball-clash/view/score";

describe("cannonball score", () => {
  it("returns points left to win", () => {
    expect(leftToWin(0, 0)).toBe(11);
    expect(leftToWin(10, 3)).toBe(1);
    expect(leftToWin(10, 10)).toBe(2);
    expect(leftToWin(11, 10)).toBe(1);
    expect(leftToWin(12, 12)).toBe(2);
  });
});
