import { describe, it, expect } from "vitest";
import { readRecording } from "../helpers/recorded";
import { chance } from "../../src/games/cannonball-clash/core/chance";

interface ChanceRecording {
  first: Record<string, number[]>;
  uniform: number[];
  choice: string[];
  randint: number[];
}

const recording = readRecording<ChanceRecording>("chance");

describe("cannonball chance", () => {
  it("matches the recorded generator for 1000 numbers across three seeds", () => {
    const seeds = [1, 7, 424242];
    seeds.forEach((seed) => {
      const rng = chance(seed);
      const actual = Array.from({ length: 1000 }, () => rng.random());
      expect(actual).toEqual(recording.first[String(seed)]);
    });
  });

  it("matches uniform, choice and randint at their ends", () => {
    const seed = 13;
    const rng = chance(seed);

    expect([rng.uniform(5, 5), rng.uniform(-1, 1)]).toEqual(recording.uniform);
    expect([rng.choice(["only"]), rng.choice(["a", "b", "c"])]).toEqual(
      recording.choice,
    );
    expect([rng.randint(5, 5), rng.randint(-3, 3), rng.randint(0, 1)]).toEqual(
      recording.randint,
    );
  });
});
