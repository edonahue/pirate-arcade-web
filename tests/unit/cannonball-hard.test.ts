import { describe, it, expect } from "vitest";
import { chance } from "../../src/games/cannonball-clash/core/chance";
import { createMatch } from "../../src/games/cannonball-clash/core/match";

const dt = 1 / 60;

describe("cannonball hard AI reaction", () => {
  it("Hard with sharperHard plays differently from Hard without it", () => {
    const normal = createMatch({
      difficulty: "hard",
      chance: chance(42),
      sharperHard: false,
    });
    const sharp = createMatch({
      difficulty: "hard",
      chance: chance(42),
      sharperHard: true,
    });
    normal.begin();
    sharp.begin();

    let differed = false;
    for (let frame = 0; frame < 3600; frame += 1) {
      const input = { up: false, down: false };
      normal.step(dt, input);
      sharp.step(dt, input);
      if (JSON.stringify(normal.state) !== JSON.stringify(sharp.state)) {
        differed = true;
        break;
      }
    }
    expect(differed).toBe(true);
  });

  it("Easy and Medium play exactly the same with and without sharperHard", () => {
    for (const difficulty of ["easy", "medium"] as const) {
      const normal = createMatch({ difficulty, chance: chance(42) });
      const sharp = createMatch({
        difficulty,
        chance: chance(42),
        sharperHard: true,
      });
      normal.begin();
      sharp.begin();

      for (let frame = 0; frame < 3600; frame += 1) {
        const input = { up: false, down: false };
        expect(normal.step(dt, input)).toEqual(sharp.step(dt, input));
        expect(JSON.stringify(normal.state)).toBe(JSON.stringify(sharp.state));
      }
    }
  });
});
