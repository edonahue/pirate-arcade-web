import { describe, expect, it } from "vitest";
import { chance } from "../../src/games/cannonball-clash/core/chance";
import {
  halfWidth,
  SEAS,
  type Sea,
} from "../../src/games/krakens-wake/core/constants";
import { createMatch } from "../../src/games/krakens-wake/core/match";

const dt = 1 / 60;

function expectInside(
  sea: Sea,
  label: string,
  x: number,
  y: number,
  radius: number,
): void {
  const middle = sea.width / 2;
  expect(y, `${label} y`).toBeGreaterThanOrEqual(radius - 1e-6);
  expect(y, `${label} y`).toBeLessThanOrEqual(sea.height - radius + 1e-6);
  expect(Math.abs(x - middle), `${label} x`).toBeLessThanOrEqual(
    halfWidth(sea, y) - radius + 1e-6,
  );
}

describe("kraken's wake feel", () => {
  it("turns the short way round toward heading 200", () => {
    const match = createMatch({ chance: chance(1), mode: "ship" });
    match.begin();
    const start = match.state.ship;

    match.step(dt, {
      left: false,
      right: false,
      thrust: false,
      fire: false,
      heading: 200,
    });
    expect(match.state.ship.angle).toBeLessThan(0);
    expect(match.state.ship.angle).toBeCloseTo(-(220 * dt), 6);
    expect(match.state.ship.x).toBe(start.x);
    expect(match.state.ship.y).toBe(start.y);

    for (let frame = 0; frame < 300; frame += 1) {
      match.step(dt, {
        left: false,
        right: false,
        thrust: false,
        fire: false,
        heading: 200,
      });
    }
    expect(match.state.ship.angle).toBeCloseTo(-160, 6);
  });

  it("starts the requested wave with the kraken on its waves", () => {
    const match = createMatch({
      chance: chance(3),
      sea: "wide",
      start: { wave: 2 },
    });
    match.begin();

    expect(match.state.sea).toBe(SEAS.wide);
    expect(match.state.boss).not.toBeNull();
    expect(match.state.barrels).toHaveLength(0);
  });

  it("keeps everything inside the shore on both new seas", () => {
    for (const name of ["wide", "tall"] as const) {
      const sea = SEAS[name];
      const match = createMatch({ chance: chance(7), sea: name });
      match.begin();

      for (let frame = 0; frame < 1200; frame += 1) {
        match.step(dt, {
          left: false,
          right: false,
          thrust: true,
          fire: true,
          heading: (frame * 0.7) % 360,
        });
        const state = match.state;
        expectInside(sea, `${name} ship`, state.ship.x, state.ship.y, sea.ship);
        for (const barrel of state.barrels) {
          expectInside(
            sea,
            `${name} barrel`,
            barrel.x,
            barrel.y,
            barrel.radius,
          );
        }
        for (const treasure of state.treasures) {
          expectInside(
            sea,
            `${name} treasure`,
            treasure.x,
            treasure.y,
            sea.treasure,
          );
        }
        for (const ball of state.cannonballs) {
          expect(ball.y).toBeGreaterThanOrEqual(0);
          expect(ball.y).toBeLessThanOrEqual(sea.height);
          expect(Math.abs(ball.x - sea.width / 2)).toBeLessThanOrEqual(
            halfWidth(sea, ball.y) + 1e-6,
          );
        }
      }

      const bossMatch = createMatch({
        chance: chance(9),
        sea: name,
        start: { wave: 2 },
      });
      bossMatch.begin();
      for (let frame = 0; frame < 1200; frame += 1) {
        bossMatch.step(dt, {
          left: false,
          right: false,
          thrust: true,
          fire: true,
          heading: (frame * 0.5) % 360,
        });
        const boss = bossMatch.state.boss;
        if (
          boss !== null &&
          (boss.phase === "tracking" || boss.phase === "lunge")
        ) {
          expectInside(sea, `${name} kraken`, boss.x, boss.y, sea.kraken);
        }
      }
    }
  });

  it("keeps the old turn and wrap without options", () => {
    const turn = createMatch({ chance: chance(1), mode: "ship" });
    turn.begin();
    turn.step(dt, { left: false, right: true, thrust: false, fire: false });
    expect(turn.state.sea).toBe(SEAS.old);
    expect(turn.state.ship.angle).toBeCloseTo(220 * dt, 6);

    const jump = createMatch({ chance: chance(1), mode: "ship" });
    jump.begin();
    let wrapped = false;
    for (let frame = 0; frame < 600; frame += 1) {
      jump.step(dt, {
        left: false,
        right: false,
        thrust: true,
        fire: false,
      });
      if (jump.state.ship.y > SEAS.old.height) {
        wrapped = true;
      }
    }
    expect(wrapped).toBe(true);
  });
});
