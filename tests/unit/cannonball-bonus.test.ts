import { describe, expect, it } from "vitest";
import { chance } from "../../src/games/cannonball-clash/core/chance";
import { createMatch } from "../../src/games/cannonball-clash/core/match";

const dt = 1 / 60;

function playUntilCaught(
  seed: number,
  wantedType: 0 | 1,
): { throughPoint: boolean; resetClean: boolean } {
  const match = createMatch({
    difficulty: "medium",
    chance: chance(seed),
    boatLength: 150,
    clearBonuses: true,
  });
  match.begin();

  let caught = false;
  let sawPointAfterCatch = false;
  let throughPoint = false;
  let resetClean = false;

  for (let frame = 0; frame < 60 * 120; frame += 1) {
    const state = match.state;
    const powerup = state.powerup;
    const target = powerup ? powerup.y : state.ball.y;
    const beforePause = state.pointPause;
    const playerBonusBefore = state.bonus?.player ?? 0;
    const aiBonusBefore = state.bonus?.ai ?? 0;
    const events = match.step(dt, { up: false, down: false, target });

    if (
      !caught &&
      events.includes("powerup") &&
      powerup &&
      powerup.type === wantedType
    ) {
      caught = true;
      if (wantedType === 0) {
        expect(state.bonus?.player ?? 0).toBeGreaterThan(7.5);
        expect(state.player.height).toBe(225);
      } else {
        expect(state.bonus?.ai ?? 0).toBeGreaterThan(6.5);
        expect(state.ai.height).toBe(97);
      }
    }

    if (caught && !sawPointAfterCatch && events.includes("point")) {
      sawPointAfterCatch = true;
    }

    if (
      sawPointAfterCatch &&
      beforePause > 0 &&
      state.pointPause <= 0 &&
      !throughPoint
    ) {
      if (wantedType === 0 && playerBonusBefore > 1) {
        expect(state.player.height).toBe(225);
        expect(state.bonus?.player ?? 0).toBeGreaterThan(0);
        expect(state.bonus?.player ?? 0).toBeLessThanOrEqual(playerBonusBefore);
        throughPoint = true;
      }
      if (wantedType === 1 && aiBonusBefore > 1) {
        expect(state.ai.height).toBe(97);
        expect(state.bonus?.ai ?? 0).toBeGreaterThan(0);
        expect(state.bonus?.ai ?? 0).toBeLessThanOrEqual(aiBonusBefore);
        throughPoint = true;
      }
    }

    if (caught && throughPoint) {
      break;
    }
  }

  match.begin();
  resetClean =
    (match.state.bonus?.player ?? -1) === 0 &&
    (match.state.bonus?.ai ?? -1) === 0 &&
    match.state.player.height === 150 &&
    match.state.ai.height === 150 &&
    match.state.powerup === null;

  return { throughPoint: caught && throughPoint, resetClean };
}

describe("cannonball bonuses", () => {
  it("keeps a caught big-ship bonus through a point and resets on a new match", () => {
    let found = false;
    let resetClean = false;
    for (let seed = 1; seed <= 80; seed += 1) {
      const result = playUntilCaught(seed, 0);
      if (result.throughPoint) {
        found = true;
        resetClean = result.resetClean;
        break;
      }
    }
    expect(found).toBe(true);
    expect(resetClean).toBe(true);
  });

  it("keeps a caught cursed-powder bonus through a point and resets on a new match", () => {
    let found = false;
    let resetClean = false;
    for (let seed = 1; seed <= 80; seed += 1) {
      const result = playUntilCaught(seed, 1);
      if (result.throughPoint) {
        found = true;
        resetClean = result.resetClean;
        break;
      }
    }
    expect(found).toBe(true);
    expect(resetClean).toBe(true);
  });

  it("matches a match without the option to clearBonuses false step by step", () => {
    const plain = createMatch({ difficulty: "medium", chance: chance(7) });
    const explicit = createMatch({
      difficulty: "medium",
      chance: chance(7),
      clearBonuses: false,
    });
    plain.begin();
    explicit.begin();

    expect(JSON.stringify(plain.state)).toBe(JSON.stringify(explicit.state));

    for (let frame = 0; frame < 1800; frame += 1) {
      const phase = Math.floor(frame / 40) % 3;
      const input = { up: phase === 0, down: phase === 1 };
      const plainEvents = plain.step(dt, input);
      const explicitEvents = explicit.step(dt, input);
      expect(plainEvents).toEqual(explicitEvents);
      expect(JSON.stringify(plain.state)).toBe(JSON.stringify(explicit.state));
    }
  });
});
