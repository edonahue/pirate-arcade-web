import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { chance } from "../../src/games/cannonball-clash/core/chance";

const refereeDir = resolve(__dirname, "../../scripts/port-referee");

function runPython<T>(code: string): T {
  const result = spawnSync("python3", ["-c", code], {
    encoding: "utf-8",
    timeout: 15000,
  });
  expect(result.status, result.stderr).toBe(0);
  return JSON.parse(result.stdout) as T;
}

const preamble = [
  "import json, sys",
  `sys.path.insert(0, ${JSON.stringify(refereeDir)})`,
  "import cannonball",
].join("\n");

function pythonSequences(seeds: number[]): number[][] {
  const code = [
    preamble,
    "out = []",
    `for seed in ${JSON.stringify(seeds)}:`,
    "    rng = cannonball.ReplayRandom(seed)",
    "    out.append([rng.random() for _ in range(1000)])",
    "print(json.dumps(out))",
  ].join("\n");
  return runPython<number[][]>(code);
}

interface PythonOps {
  uniform: number[];
  choice: string[];
  randint: number[];
}

function pythonOps(seed: number): PythonOps {
  const code = [
    preamble,
    `rng = cannonball.ReplayRandom(${seed})`,
    "out = {}",
    "out['uniform'] = [rng.uniform(5, 5), rng.uniform(-1, 1)]",
    'items = ["only"]',
    'out["choice"] = [rng.choice(items), rng.choice(["a", "b", "c"])]',
    "out['randint'] = [rng.randint(5, 5), rng.randint(-3, 3), rng.randint(0, 1)]",
    "print(json.dumps(out))",
  ].join("\n");
  return runPython<PythonOps>(code);
}

describe("cannonball chance", () => {
  it("matches the Python generator for 1000 numbers across three seeds", () => {
    const seeds = [1, 7, 424242];
    const expected = pythonSequences(seeds);
    seeds.forEach((seed, index) => {
      const rng = chance(seed);
      const actual = Array.from({ length: 1000 }, () => rng.random());
      expect(actual).toEqual(expected[index]);
    });
  });

  it("matches uniform, choice and randint at their ends", () => {
    const seed = 13;
    const expected = pythonOps(seed);
    const rng = chance(seed);

    expect([rng.uniform(5, 5), rng.uniform(-1, 1)]).toEqual(expected.uniform);
    expect([rng.choice(["only"]), rng.choice(["a", "b", "c"])]).toEqual(
      expected.choice,
    );
    expect([rng.randint(5, 5), rng.randint(-3, 3), rng.randint(0, 1)]).toEqual(
      expected.randint,
    );
  });
});
