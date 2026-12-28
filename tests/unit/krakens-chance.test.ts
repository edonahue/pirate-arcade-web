import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { chance } from "../../src/games/cannonball-clash/core/chance";

const script = resolve(__dirname, "../../scripts/port-referee/krakens-wake.py");

function pythonChance(seed: number): number[] {
  const result = spawnSync(
    "python3",
    [script, "--seed", String(seed), "--chance", "1000"],
    { encoding: "utf-8", timeout: 15000 },
  );
  expect(result.status, result.stderr).toBe(0);
  return JSON.parse(result.stdout) as number[];
}

describe("kraken's wake chance", () => {
  it("matches the Python generator for 1000 numbers across three seeds", () => {
    const seeds = [1, 7, 424242];
    for (const seed of seeds) {
      const expected = pythonChance(seed);
      const rng = chance(seed);
      const actual = Array.from({ length: 1000 }, () => rng.random());
      expect(actual).toHaveLength(expected.length);
      for (let i = 0; i < expected.length; i++) {
        expect(Math.abs(actual[i] - expected[i])).toBeLessThanOrEqual(1e-12);
      }
    }
  });

  it("handles uniform at a == b and at both ends", () => {
    const rng = chance(5);
    expect(rng.uniform(4, 4)).toBe(4);
    expect(rng.uniform(-7.5, -7.5)).toBe(-7.5);

    const seed = 99;
    const r1 = chance(seed);
    const raw = r1.random();
    const r2 = chance(seed);
    const low = -3;
    const high = 11;
    const value = r2.uniform(low, high);
    expect(value).toBe(low + (high - low) * raw);
    expect(value).toBeGreaterThanOrEqual(low);
    expect(value).toBeLessThanOrEqual(high);
  });

  it("handles choice on a one-item list and picks the right index for a known generated number", () => {
    const rng = chance(12);
    expect(rng.choice(["only"])).toBe("only");
    expect(rng.choice([42])).toBe(42);

    const seed = 77;
    const r1 = chance(seed);
    const raw = r1.random();
    const items = ["north", "east", "south", "west"];
    const expectedIndex = Math.floor(raw * items.length);
    const r2 = chance(seed);
    expect(r2.choice(items)).toBe(items[expectedIndex]);
  });

  it("handles randint at a == b, at a == b - 1, and repeated calls stay within both ends", () => {
    const rng = chance(33);
    expect(rng.randint(6, 6)).toBe(6);

    const rng2 = chance(34);
    const pair = rng2.randint(9, 10);
    expect([9, 10]).toContain(pair);

    const rng3 = chance(35);
    for (let i = 0; i < 200; i++) {
      const n = rng3.randint(-4, 8);
      expect(n).toBeGreaterThanOrEqual(-4);
      expect(n).toBeLessThanOrEqual(8);
      expect(Number.isInteger(n)).toBe(true);
    }
  });
});
