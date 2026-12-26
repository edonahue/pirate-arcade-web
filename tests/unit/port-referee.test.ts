import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const script = resolve(__dirname, "../../scripts/port-referee/cannonball.py");

interface RefereeOutput {
  seed: number;
  difficulty: string;
  frames: number[][];
}

function runReferee(seed: number, frames: number): string {
  const result = spawnSync(
    "python3",
    [script, "--seed", String(seed), "--frames", String(frames)],
    { encoding: "utf-8", timeout: 15000 },
  );
  expect(result.status, result.stderr).toBe(0);
  return result.stdout;
}

function parse(output: string): RefereeOutput {
  return JSON.parse(output) as RefereeOutput;
}

describe("port referee cannonball", () => {
  it("is deterministic for the same seed", () => {
    const first = runReferee(7, 120);
    const second = runReferee(7, 120);
    expect(parse(second)).toEqual(parse(first));
  });

  it("gives different output for different seeds", () => {
    const first = runReferee(7, 120);
    const second = runReferee(11, 120);
    expect(parse(second)).not.toEqual(parse(first));
  });

  it("returns the requested number of frames", () => {
    const output = parse(runReferee(7, 90));
    expect(output.frames).toHaveLength(90);
    expect(output.frames.every((frame) => frame.length === 16)).toBe(true);
  });

  it("moves the ball", () => {
    const output = parse(runReferee(7, 120));
    const positions = new Set(
      output.frames.map((frame) => `${frame[0]},${frame[1]}`),
    );
    expect(positions.size).toBeGreaterThan(1);
  });
});
