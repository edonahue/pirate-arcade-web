import { describe, it, expect } from "vitest";
import { chance } from "../../src/games/cannonball-clash/core/chance";
import { createMatch } from "../../src/games/cannonball-clash/core/match";
import type { Difficulty } from "../../src/games/cannonball-clash/core/constants";
import { recorded } from "../helpers/recorded";

const difficulties: Difficulty[] = ["easy", "medium", "hard"];
const seeds = [1, 2, 3, 4, 5, 6];
const frames = 3600;
const dt = 1 / 60;

function play(seed: number, difficulty: Difficulty): number[][] {
  const match = createMatch({ difficulty, chance: chance(seed) });
  match.begin();
  const output: number[][] = [];

  for (let i = 0; i < frames; i += 1) {
    const phase = Math.floor(i / 40) % 3;
    match.step(dt, {
      up: phase === 0,
      down: phase === 1,
    });
    const state = match.state;
    output.push([
      state.ball.x,
      state.ball.y,
      state.ball.vx,
      state.ball.vy,
      state.ball.speed,
      state.player.y,
      state.player.height,
      state.ai.y,
      state.ai.height,
      state.scores.player,
      state.scores.ai,
      state.rally.count,
      state.rally.tier,
      state.powerup ? state.powerup.x : -1,
      state.powerup ? state.powerup.y : -1,
      state.pointPause,
    ]);
  }

  return output;
}

describe("cannonball match", () => {
  it("matches the recording of the old game for every seed, difficulty and frame", () => {
    for (const difficulty of difficulties) {
      for (const seed of seeds) {
        const referee = recorded("cannonball-clash", `${difficulty} ${seed}`);
        const actual = play(seed, difficulty);
        expect(referee.frames).toBe(3600);
        expect(actual).toHaveLength(frames);

        let compared = 0;
        for (let frame = 0; frame < frames; frame += 1) {
          const expected = referee.stateAt(frame);
          if (expected === null) continue;
          compared += 1;
          for (let number = 0; number < 16; number += 1) {
            const expectedValue = expected[number] as number;
            const actualValue = actual[frame][number];
            expect(
              Math.abs(actualValue - expectedValue),
              `${difficulty} seed ${seed}: frame ${frame}, number ${number} (expected ${expectedValue}, got ${actualValue})`,
            ).toBeLessThanOrEqual(1e-6);
          }
        }
        expect(
          compared,
          `${difficulty} seed ${seed}: compared frames`,
        ).toBeGreaterThanOrEqual(31);
      }
    }
  }, 120000);
});
