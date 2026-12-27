import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { resolve } from "node:path";

const script = resolve(
  __dirname,
  "../../scripts/port-referee/treasure-cove.py",
);

interface RefereeOutput {
  seed: number;
  mode: string;
  stage: number;
  frames: unknown[][];
}

function runReferee(args: string[]): string {
  const result = spawnSync("python3", [script, ...args], {
    encoding: "utf-8",
    timeout: 15000,
  });
  expect(result.status, result.stderr).toBe(0);
  return result.stdout;
}

function parse(output: string): RefereeOutput {
  return JSON.parse(output) as RefereeOutput;
}

describe("port referee treasure cove", () => {
  it("is deterministic for the same seed", () => {
    const args = ["--seed", "7", "--frames", "120"];
    const first = runReferee(args);
    const second = runReferee(args);
    expect(second).toBe(first);
  });

  it("gives different output for different seeds", () => {
    const first = runReferee(["--seed", "7", "--frames", "120"]);
    const second = runReferee(["--seed", "11", "--frames", "120"]);
    expect(second).not.toBe(first);
  });

  it("records seventeen things per frame", () => {
    const output = parse(runReferee(["--seed", "7", "--frames", "240"]));
    expect(output.frames.length).toBeGreaterThan(0);
    expect(output.frames.every((frame) => frame.length === 17)).toBe(true);
  });

  it("wins in full mode on stage 3 with few bricks", () => {
    const output = parse(
      runReferee([
        "--seed",
        "1",
        "--mode",
        "full",
        "--stage",
        "3",
        "--few",
        "6",
        "--frames",
        "7200",
      ]),
    );
    expect(output.frames.length).toBeGreaterThan(0);
    const last = output.frames[output.frames.length - 1];
    expect(last[14]).toBe("won");
  });
});
