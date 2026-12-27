import { describe, expect, it } from "vitest";
import { chance } from "../../src/games/cannonball-clash/core/chance";
import { buildBricks } from "../../src/games/treasure-cove/core/bricks";
import { FIELDS } from "../../src/games/treasure-cove/core/constants";
import { createMatch } from "../../src/games/treasure-cove/core/match";

const dt = 1 / 60;

type BounceResult = { vx: number; vy: number; speed: number };

function aimedBounce(offset: number): BounceResult {
  const match = createMatch({
    chance: chance(7),
    mode: "boat",
    bounce: "aimed",
  });
  match.begin();
  let hits = 0;

  for (let frame = 0; frame < 30000; frame += 1) {
    const state = match.state;
    const ball = state.balls[0];
    if (!ball.launched) {
      match.step(dt, { left: false, right: false, launch: true });
      continue;
    }

    const half = state.boat.width / 2;
    const nextX = ball.x + ball.vx * dt;
    const target = Math.max(
      half,
      Math.min(match.field.width - half, nextX - offset * half),
    );
    const events = match.step(dt, {
      left: false,
      right: false,
      launch: false,
      target,
    });

    if (events.some((event) => event.type === "boat")) {
      const after = match.state;
      const bounced = after.balls[0];
      const actual = ((bounced.x - after.boat.x) / after.boat.width) * 2;
      if (Math.abs(actual - offset) < 0.05) {
        return { vx: bounced.vx, vy: bounced.vy, speed: bounced.speed };
      }
      hits += 1;
      if (hits > 15) {
        break;
      }
    }
  }

  throw new Error(`Could not bounce at offset ${offset}`);
}

describe("treasure cove feel", () => {
  it("aims the ball where the boat points", () => {
    const left = aimedBounce(-1);
    expect(left.vx).toBeLessThan(0);
    expect(left.vy).toBeLessThan(0);

    const middle = aimedBounce(0);
    expect(Math.abs(middle.vx)).toBeLessThan(middle.speed * 0.05);
    expect(middle.vy).toBeLessThan(0);

    const right = aimedBounce(1);
    expect(right.vx).toBeGreaterThan(0);
    expect(right.vy).toBeLessThan(0);
  });

  it("keeps the tall field and its bricks inside the field", () => {
    const field = FIELDS.tall;
    expect(field.width).toBe(900);
    expect(field.height).toBe(1500);

    for (const stage of [1, 2, 3]) {
      const bricks = buildBricks(stage, field);
      expect(bricks.length).toBeGreaterThan(0);
      for (const brick of bricks) {
        expect(brick.x).toBeGreaterThanOrEqual(0);
        expect(brick.y).toBeGreaterThanOrEqual(0);
        expect(brick.x + brick.width).toBeLessThanOrEqual(field.width);
        expect(brick.y + brick.height).toBeLessThanOrEqual(field.height);
      }
    }

    const match = createMatch({
      chance: chance(5),
      mode: "boat",
      shape: "tall",
    });
    match.begin();
    expect(match.field).toEqual({ width: 900, height: 1500 });

    for (let frame = 0; frame < 240; frame += 1) {
      match.step(dt, { left: true, right: false, launch: false });
      const boat = match.state.boat;
      expect(boat.x - boat.width / 2).toBeGreaterThanOrEqual(0);
      expect(boat.x + boat.width / 2).toBeLessThanOrEqual(match.field.width);
    }

    for (let frame = 0; frame < 240; frame += 1) {
      match.step(dt, { left: false, right: true, launch: false });
      const boat = match.state.boat;
      expect(boat.x - boat.width / 2).toBeGreaterThanOrEqual(0);
      expect(boat.x + boat.width / 2).toBeLessThanOrEqual(match.field.width);
    }
  });

  it("lets a player who follows the ball win on the tall field", () => {
    const match = createMatch({
      chance: chance(11),
      mode: "full",
      shape: "tall",
    });
    match.begin();

    for (let frame = 0; frame < 400000; frame += 1) {
      const state = match.state;
      if (state.over !== "") {
        break;
      }
      const launched = state.balls.filter((ball) => ball.launched);
      const ball =
        launched.length > 0
          ? launched.reduce((a, b) => (b.y > a.y ? b : a))
          : state.balls[0];
      match.step(dt, {
        left: false,
        right: false,
        launch: true,
        target: ball.x,
      });
    }

    expect(match.state.over).toBe("won");
  }, 120000);
});
