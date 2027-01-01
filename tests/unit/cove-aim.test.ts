import { describe, expect, it } from "vitest";
import { chance } from "../../src/games/cannonball-clash/core/chance";
import { createMatch } from "../../src/games/treasure-cove/core/match";

const dt = 1 / 60;
const seeds = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const holdSpot = 450;

function input(match: { state: { balls: readonly { x: number }[] } }) {
  const ball = match.state.balls[0];
  return {
    left: false,
    right: false,
    launch: true,
    target: ball ? ball.x : holdSpot,
  };
}

function aimedMatch(seed: number) {
  return createMatch({
    chance: chance(seed),
    bounce: "aimed",
    shape: "tall",
    start: { stage: 1, few: 2 },
  });
}

describe("treasure cove aimed boat help", () => {
  it("clears the last two stones within 60 seconds for ten seeds when aimed", () => {
    for (const seed of seeds) {
      const match = aimedMatch(seed);
      let cleared = false;
      const steps = Math.round(60 / dt);
      for (let i = 0; i < steps; i += 1) {
        match.step(dt, input(match));
        if (match.state.bricks.length === 0 || match.state.stage > 1) {
          cleared = true;
        }
      }
      expect(cleared).toBe(true);
    }
  });

  it("keeps old bounce snapshots the same for the same seed", () => {
    for (const seed of seeds) {
      const a = createMatch({
        chance: chance(seed),
        bounce: "old",
        shape: "tall",
        start: { stage: 1, few: 2 },
      });
      const b = createMatch({
        chance: chance(seed),
        bounce: "old",
        shape: "tall",
        start: { stage: 1, few: 2 },
      });

      const steps = Math.round(20 / dt);
      for (let i = 0; i < steps; i += 1) {
        const move = input(a);
        a.step(dt, move);
        b.step(dt, move);
        expect(a.snapshot()).toEqual(b.snapshot());
      }
    }
  });

  it("does not throw when the last stone is gone", () => {
    for (const seed of seeds) {
      const match = aimedMatch(seed);
      let gone = false;
      const steps = Math.round(60 / dt);
      for (let i = 0; i < steps; i += 1) {
        match.step(dt, input(match));
        if (match.state.bricks.length === 0 || match.state.stage > 1) {
          gone = true;
        }
      }
      expect(gone).toBe(true);
      expect(() => {
        for (let i = 0; i < 120; i += 1) {
          match.step(dt, input(match));
        }
      }).not.toThrow();
    }
  });
});
