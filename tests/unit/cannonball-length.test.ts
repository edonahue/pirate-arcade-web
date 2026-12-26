import { describe, it, expect } from "vitest";
import { chance } from "../../src/games/cannonball-clash/core/chance";
import { createMatch } from "../../src/games/cannonball-clash/core/match";

const dt = 1 / 60;

describe("cannonball boat length", () => {
  it("starts both boats at 150 with the option and 100 without", () => {
    const long = createMatch({
      difficulty: "medium",
      chance: chance(1),
      boatLength: 150,
    });
    long.begin();
    expect(long.state.player.height).toBe(150);
    expect(long.state.ai.height).toBe(150);

    const plain = createMatch({ difficulty: "medium", chance: chance(1) });
    plain.begin();
    expect(plain.state.player.height).toBe(100);
    expect(plain.state.ai.height).toBe(100);
  });

  it("matches a boatLength 100 match step by step", () => {
    const plain = createMatch({ difficulty: "medium", chance: chance(7) });
    const explicit = createMatch({
      difficulty: "medium",
      chance: chance(7),
      boatLength: 100,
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
