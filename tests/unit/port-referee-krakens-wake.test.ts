import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const script = resolve(__dirname, "../../scripts/port-referee/krakens-wake.py");

type Frame = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  unknown[],
  unknown[],
  unknown[],
  unknown[] | null,
  number[],
];

interface RefereeOutput {
  seed: number;
  mode: string;
  player: string;
  frames: Frame[];
}

function run(
  seed: number,
  mode: string,
  frames: number,
  player = "auto",
): RefereeOutput {
  const result = spawnSync(
    "python3",
    [
      script,
      "--seed",
      String(seed),
      "--frames",
      String(frames),
      "--mode",
      mode,
      "--player",
      player,
    ],
    { encoding: "utf-8", timeout: 30000, maxBuffer: 10 * 1024 * 1024 },
  );
  expect(result.status, result.stderr || result.stdout).toBe(0);
  return JSON.parse(result.stdout) as RefereeOutput;
}

const modes = ["ship", "barrels", "kraken", "full"] as const;
const seeds = [1, 2] as const;

describe("kraken's wake port referee", () => {
  it("is deterministic for the same seed in every mode", () => {
    for (const mode of modes) {
      for (const seed of seeds) {
        const a = run(seed, mode, 240);
        const b = run(seed, mode, 240);
        expect(b).toEqual(a);
      }
    }
  });

  it("gives different output for two seeds in full mode", () => {
    const a = run(seeds[0], "full", 240);
    const b = run(seeds[1], "full", 240);
    expect(b).not.toEqual(a);
  });

  it("returns the requested number of frames", () => {
    for (const mode of modes) {
      for (const seed of seeds) {
        const out = run(seed, mode, 123);
        expect(out.seed).toBe(seed);
        expect(out.mode).toBe(mode);
        expect(out.frames).toHaveLength(123);
        expect(out.frames.every((f) => f.length === 19)).toBe(true);
      }
    }
  });

  it("moves the ship", () => {
    const out = run(1, "ship", 300, "fixed");
    const positions = new Set(out.frames.map((f) => `${f[0]},${f[1]}`));
    expect(positions.size).toBeGreaterThan(1);
  });

  it("fires shots", () => {
    const out = run(1, "barrels", 300);
    const sawShot = out.frames.some((f) => (f[14] as unknown[]).length > 0);
    expect(sawShot).toBe(true);
  });

  it("splits barrels", () => {
    const out = run(1, "barrels", 1200);
    const sawSmall = out.frames.some((f) =>
      (f[15] as number[][]).some((b) => b[4] < 45),
    );
    expect(sawSmall).toBe(true);
  });

  it("changes boss phase in kraken mode", () => {
    const out = run(1, "kraken", 600);
    const phases = new Set(
      out.frames
        .map((f) => f[17] as number[] | null)
        .filter((b): b is number[] => b !== null)
        .map((b) => b[4]),
    );
    expect(phases.size).toBeGreaterThan(1);
  });

  it("reaches wave 1 or later with --player auto in full mode", () => {
    const out = run(1, "full", 1800, "auto");
    const maxWave = Math.max(...out.frames.map((f) => f[10] as number));
    expect(maxWave).toBeGreaterThanOrEqual(1);
  });
});
