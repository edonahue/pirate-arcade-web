import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { chance } from "../../src/games/cannonball-clash/core/chance";
import { createMatch } from "../../src/games/treasure-cove/core/match";

const script = resolve(
  __dirname,
  "../../scripts/port-referee/treasure-cove.py",
);
const seeds = [1, 2];
const dt = 1 / 60;

type RefereeFrame = unknown[];

interface RefereeOutput {
  seed: number;
  mode: string;
  frames: RefereeFrame[];
}

function runReferee(seed: number): RefereeOutput {
  const stdout = execFileSync(
    "python3",
    [script, "--seed", String(seed), "--mode", "boat"],
    {
      encoding: "utf-8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["pipe", "pipe", "ignore"],
    },
  );
  return JSON.parse(stdout) as RefereeOutput;
}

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
  frame: number,
): void {
  if (typeof expected === "number") {
    const actualNumber = asNumber(actual);
    expect(
      Math.abs(actualNumber - expected),
      `seed ${seed}: frame ${frame}, number ${path} (expected ${expected}, got ${actualNumber})`,
    ).toBeLessThanOrEqual(1e-6);
    return;
  }

  if (typeof expected === "string") {
    expect(
      actual,
      `seed ${seed}: frame ${frame}, number ${path} (expected ${expected}, got ${String(actual)})`,
    ).toBe(expected);
    return;
  }

  if (expected === null) {
    expect(actual, `seed ${seed}: frame ${frame}, number ${path}`).toBeNull();
    return;
  }

  if (Array.isArray(expected)) {
    expect(
      Array.isArray(actual),
      `seed ${seed}: frame ${frame}, number ${path}`,
    ).toBe(true);
    const actualArray = actual as unknown[];
    expect(
      actualArray.length,
      `seed ${seed}: frame ${frame}, number ${path} length`,
    ).toBe(expected.length);
    for (let i = 0; i < expected.length; i += 1) {
      compareValue(actualArray[i], expected[i], `${path}[${i}]`, seed, frame);
    }
    return;
  }

  throw new Error(`Unsupported value type at ${path}`);
}

describe("treasure cove boat mode", () => {
  it("matches the Python referee for two seeds", () => {
    for (const seed of seeds) {
      const referee = runReferee(seed);
      const match = createMatch({ chance: chance(seed), mode: "boat" });

      expect(referee.frames.length).toBeGreaterThan(0);

      for (let frame = 0; frame < referee.frames.length; frame += 1) {
        const recorded = referee.frames[frame];
        const input = recorded[16] as [number, number, number, number | null];
        match.step(dt, {
          left: input[0] === 1,
          right: input[1] === 1,
          launch: input[2] === 1,
          target: input[3] === null ? undefined : input[3],
        });

        const snap = match.snapshot();
        for (let i = 0; i < 16; i += 1) {
          compareValue(snap[i], recorded[i], String(i), seed, frame);
        }
      }
    }
  }, 120000);
});
