import { describe, expect, it } from "vitest";
import { chance } from "../../src/games/cannonball-clash/core/chance";
import { createMatch } from "../../src/games/treasure-cove/core/match";
import { recorded } from "../helpers/recorded";

const seeds = [1, 2];
const stages = [1, 2, 3];
const dt = 1 / 60;

function asNumber(value: unknown): number {
  if (typeof value !== "number") {
    throw new Error(`Expected number, got ${typeof value}`);
  }
  return value;
}

function compareValue(
  actual: unknown,
  expected: unknown,
  path: string,
  seed: number,
  stage: number,
  frame: number,
): void {
  if (typeof expected === "number") {
    const actualNumber = asNumber(actual);
    expect(
      Math.abs(actualNumber - expected),
      `seed ${seed}, stage ${stage}: frame ${frame}, number ${path} (expected ${expected}, got ${actualNumber})`,
    ).toBeLessThanOrEqual(1e-6);
    return;
  }

  if (typeof expected === "string") {
    expect(
      actual,
      `seed ${seed}, stage ${stage}: frame ${frame}, number ${path} (expected ${expected}, got ${String(actual)})`,
    ).toBe(expected);
    return;
  }

  if (expected === null) {
    expect(
      actual,
      `seed ${seed}, stage ${stage}: frame ${frame}, number ${path}`,
    ).toBeNull();
    return;
  }

  if (Array.isArray(expected)) {
    expect(
      Array.isArray(actual),
      `seed ${seed}, stage ${stage}: frame ${frame}, number ${path}`,
    ).toBe(true);
    const actualArray = actual as unknown[];
    expect(
      actualArray.length,
      `seed ${seed}, stage ${stage}: frame ${frame}, number ${path} length`,
    ).toBe(expected.length);
    for (let i = 0; i < expected.length; i += 1) {
      compareValue(
        actualArray[i],
        expected[i],
        `${path}[${i}]`,
        seed,
        stage,
        frame,
      );
    }
    return;
  }

  throw new Error(`Unsupported value type at ${path}`);
}

describe("treasure cove wall mode", () => {
  it("matches the recording of the old game for two seeds and all three stages", () => {
    for (const seed of seeds) {
      for (const stage of stages) {
        const referee = recorded<[number, number, number, number | null]>(
          "treasure-cove",
          `wall ${seed} ${stage}`,
        );
        const match = createMatch({
          chance: chance(seed),
          mode: "wall",
          start: { stage },
        });

        expect(referee.frames).toBeGreaterThan(0);

        for (let frame = 0; frame < referee.frames; frame += 1) {
          const input = referee.keysAt(frame);
          match.step(dt, {
            left: input[0] === 1,
            right: input[1] === 1,
            launch: input[2] === 1,
            target: input[3] === null ? undefined : input[3],
          });

          const expected = referee.stateAt(frame);
          if (expected === null) continue;
          const snap = match.snapshot();
          for (let i = 0; i < 16; i += 1) {
            compareValue(snap[i], expected[i], String(i), seed, stage, frame);
          }
        }
      }
    }
  }, 120000);
});
