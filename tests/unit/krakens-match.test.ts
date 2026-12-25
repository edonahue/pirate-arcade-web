import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { chance } from "../../src/games/cannonball-clash/core/chance";
import { createMatch } from "../../src/games/krakens-wake/core/match";

const script = resolve(__dirname, "../../scripts/port-referee/krakens-wake.py");

const seeds = [1, 2, 3];
const players = ["auto", "fixed"] as const;
const frameCount = 3600;
const dt = 1 / 60;

// One frame of the referee output, in the same order as
// scripts/port-referee/krakens-wake.py (seen()).
const names = [
  "ship.x",
  "ship.y",
  "ship.vx",
  "ship.vy",
  "ship.angle",
  "ship.invulnerable",
  "ship.alive",
  "cooldown",
  "score",
  "lives",
  "wave",
  "transition kind",
  "transition time",
  "flash",
  "cannonballs",
  "barrels",
  "treasures",
  "boss",
];

interface RefereeOutput {
  seed: number;
  mode: string;
  player: string;
  frames: unknown[][];
}

function runReferee(
  seed: number,
  player: (typeof players)[number],
): RefereeOutput {
  const result = execFileSync(
    "python3",
    [
      script,
      "--seed",
      String(seed),
      "--frames",
      String(frameCount),
      "--mode",
      "full",
      "--player",
      player,
    ],
    { encoding: "utf-8", maxBuffer: 1 << 28 },
  );
  return JSON.parse(result) as RefereeOutput;
}

function compareValues(
  actual: unknown,
  expected: unknown,
  path: string,
): string | null {
  if (Array.isArray(actual) && Array.isArray(expected)) {
    if (actual.length !== expected.length) {
      return `${path}: ${JSON.stringify(actual)} where the old game has ${JSON.stringify(expected)}`;
    }
    for (let i = 0; i < actual.length; i += 1) {
      const problem = compareValues(actual[i], expected[i], `${path}[${i}]`);
      if (problem !== null) {
        return problem;
      }
    }
    return null;
  }
  if (typeof actual === "number" && typeof expected === "number") {
    return Math.abs(actual - expected) < 1e-6
      ? null
      : `${path}: ${actual} where the old game has ${expected}`;
  }
  return actual === expected
    ? null
    : `${path}: ${JSON.stringify(actual)} where the old game has ${JSON.stringify(expected)}`;
}

describe("kraken's wake full match rules", () => {
  it("matches the Python referee, frame by frame, for every seed and player", () => {
    let lostLife = false;
    let sunkKraken = false;
    let waveTwo = false;
    let gameOver = false;

    for (const seed of seeds) {
      for (const player of players) {
        const referee = runReferee(seed, player);
        expect(referee.frames).toHaveLength(frameCount);

        // The keys come straight from the recording; they are never
        // recomputed in TypeScript.
        const match = createMatch({ chance: chance(seed), mode: "full" });
        match.begin();
        let bossSeen = false;

        for (let frame = 0; frame < frameCount; frame += 1) {
          const recorded = referee.frames[frame];
          const keys = recorded[18] as number[];
          match.step(dt, {
            left: Boolean(keys[0]),
            right: Boolean(keys[1]),
            thrust: Boolean(keys[2]),
            fire: Boolean(keys[3]),
          });
          const actual = match.snapshot();
          for (let k = 0; k < names.length; k += 1) {
            const problem = compareValues(actual[k], recorded[k], names[k]);
            expect(
              problem,
              `seed ${seed}, player ${player}, frame ${frame}: ${names[k]}`,
            ).toBeNull();
          }

          if ((recorded[9] as number) < 3) {
            lostLife = true;
          }
          if ((recorded[10] as number) >= 2) {
            waveTwo = true;
          }
          if (recorded[6] === 0) {
            gameOver = true;
          }
          if (recorded[17] !== null) {
            bossSeen = true;
          } else if (bossSeen) {
            sunkKraken = true;
          }
        }
      }
    }

    expect(lostLife, "a life was lost").toBe(true);
    expect(sunkKraken, "a kraken was sunk").toBe(true);
    expect(waveTwo, "wave 2 was reached").toBe(true);
    expect(gameOver, "a game over happened").toBe(true);
  }, 300000);
});
