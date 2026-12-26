import { describe, expect, it } from "vitest";
import {
  POINT_PAUSE_DURATION,
  WINDOW_HEIGHT,
  WINDOW_WIDTH,
} from "../../src/games/cannonball-clash/core/constants";
import { createMatch } from "../../src/games/cannonball-clash/core/match";
import { chance } from "../../src/games/cannonball-clash/core/chance";
import { createMoments } from "../../src/games/cannonball-clash/view/moments";
import type { MatchState } from "../../src/games/cannonball-clash/core/match";

function makeState(overrides: Partial<MatchState> = {}): MatchState {
  return {
    ball: { x: 700, y: 450, vx: 0, vy: 0, speed: 0 },
    player: { x: 40, y: 300, vy: 0, width: 16, height: 100 },
    ai: { x: 1560, y: 600, vy: 0, width: 16, height: 100 },
    scores: { player: 0, ai: 0 },
    rally: { count: 0, tier: 0, longest: 0 },
    powerup: null,
    pointPause: 0,
    ...overrides,
  };
}

describe("cannonball moments", () => {
  it("glides boats back to middle during the point pause", () => {
    const moments = createMoments();
    const beforePoint = makeState({
      ball: { x: 20, y: 300, vx: -650, vy: 0, speed: 650 },
      player: { x: 40, y: 200, vy: 0, width: 16, height: 100 },
      ai: { x: 1560, y: 700, vy: 0, width: 16, height: 100 },
      scores: { player: 0, ai: 0 },
      pointPause: 0,
    });
    const afterPoint = makeState({
      ball: { x: -16, y: 300, vx: -650, vy: 0, speed: 650 },
      player: { x: 40, y: 200, vy: 0, width: 16, height: 100 },
      ai: { x: 1560, y: 700, vy: 0, width: 16, height: 100 },
      scores: { player: 0, ai: 1 },
      pointPause: POINT_PAUSE_DURATION,
    });

    const first = moments.update(beforePoint, 1 / 60);
    expect(first.playerY).toBe(200);
    expect(first.aiY).toBe(700);
    expect(first.ballVisible).toBe(true);
    expect(first.fuse).toBe(0);

    const start = moments.update(afterPoint, 1 / 60);
    expect(start.ballVisible).toBe(false);
    expect(start.fuse).toBe(0);
    expect(start.playerY).toBeCloseTo(200, 5);
    expect(start.aiY).toBeCloseTo(700, 5);

    const mid = moments.update(
      makeState({
        ...afterPoint,
        pointPause: POINT_PAUSE_DURATION / 2,
      }),
      1 / 60,
    );
    expect(mid.playerY).toBeCloseTo(325, 3);
    expect(mid.aiY).toBeCloseTo(575, 3);
    expect(mid.ballVisible).toBe(false);

    const late = moments.update(
      makeState({
        ...afterPoint,
        pointPause: 0.05,
      }),
      1 / 60,
    );
    expect(late.fuse).toBeGreaterThan(0.6);
    expect(late.ballVisible).toBe(false);

    const done = moments.update(
      makeState({
        ball: {
          x: WINDOW_WIDTH / 2,
          y: WINDOW_HEIGHT / 2,
          vx: 650,
          vy: 0,
          speed: 650,
        },
        player: { x: 40, y: WINDOW_HEIGHT / 2, vy: 0, width: 16, height: 100 },
        ai: { x: 1560, y: WINDOW_HEIGHT / 2, vy: 0, width: 16, height: 100 },
        scores: { player: 0, ai: 1 },
        pointPause: 0,
      }),
      1 / 60,
    );
    expect(done.playerY).toBe(WINDOW_HEIGHT / 2);
    expect(done.aiY).toBe(WINDOW_HEIGHT / 2);
    expect(done.ballVisible).toBe(true);
    expect(done.fuse).toBe(0);
  });

  it("starts a splash when the score rises and ages it out", () => {
    const moments = createMoments();
    moments.update(
      makeState({
        ball: { x: 20, y: 300, vx: -650, vy: 0, speed: 650 },
      }),
      0,
    );

    const scored = moments.update(
      makeState({
        ball: { x: -16, y: 300, vx: -650, vy: 0, speed: 650 },
        scores: { player: 0, ai: 1 },
        pointPause: POINT_PAUSE_DURATION,
      }),
      1 / 60,
    );
    expect(scored.splash).not.toBeNull();
    expect(scored.splash?.x).toBe(-16);
    expect(scored.splash?.y).toBe(300);
    expect(scored.splash?.age).toBeCloseTo(1 / 60, 5);

    const later = moments.update(
      makeState({
        ball: { x: -16, y: 300, vx: -650, vy: 0, speed: 650 },
        scores: { player: 0, ai: 1 },
        pointPause: 0.4,
      }),
      0.5,
    );
    expect(later.splash).not.toBeNull();
    expect((later.splash?.age ?? 0) > (scored.splash?.age ?? 0)).toBe(true);

    const gone = moments.update(
      makeState({
        ball: {
          x: WINDOW_WIDTH / 2,
          y: WINDOW_HEIGHT / 2,
          vx: 650,
          vy: 0,
          speed: 650,
        },
        scores: { player: 0, ai: 1 },
        pointPause: 0,
      }),
      1,
    );
    expect(gone.splash).toBeNull();
  });

  it("starts a shot when the ball leaves the middle or bounces off a boat", () => {
    const moments = createMoments();
    moments.update(
      makeState({
        ball: { x: -16, y: 300, vx: -650, vy: 0, speed: 650 },
        pointPause: 0.02,
      }),
      0,
    );
    moments.update(
      makeState({
        ball: {
          x: WINDOW_WIDTH / 2,
          y: WINDOW_HEIGHT / 2,
          vx: 650,
          vy: 0,
          speed: 650,
        },
        pointPause: 0,
      }),
      1 / 60,
    );
    const launched = moments.update(
      makeState({
        ball: {
          x: WINDOW_WIDTH / 2 + 10.8,
          y: WINDOW_HEIGHT / 2,
          vx: 650,
          vy: 0,
          speed: 650,
        },
        pointPause: 0,
      }),
      1 / 60,
    );
    expect(launched.shot).not.toBeNull();
    expect(launched.shot?.dx).toBeCloseTo(1, 5);
    expect(launched.shot?.dy).toBeCloseTo(0, 5);
    expect(launched.shot?.age).toBeCloseTo(1 / 60, 5);

    const bounceMoments = createMoments();
    bounceMoments.update(
      makeState({
        ball: { x: 70, y: 450, vx: -650, vy: 0, speed: 650 },
      }),
      0,
    );
    const bounced = bounceMoments.update(
      makeState({
        ball: { x: 63, y: 450, vx: 650, vy: 0, speed: 650 },
      }),
      1 / 60,
    );
    expect(bounced.shot).not.toBeNull();
    expect(bounced.shot?.dx).toBeCloseTo(1, 5);
    expect(bounced.shot?.dy).toBeCloseTo(0, 5);

    const expired = bounceMoments.update(
      makeState({
        ball: { x: 200, y: 450, vx: 650, vy: 0, speed: 650 },
      }),
      1,
    );
    expect(expired.shot).toBeNull();
  });

  it("produces the same moments at two frame rates", () => {
    for (const seed of [1, 2, 3]) {
      const run = (stepsPerFrame: number): string[] => {
        const match = createMatch({
          difficulty: "medium",
          chance: chance(seed),
        });
        match.begin();
        const moments = createMoments();
        const seen: string[] = [];
        let wasPointPause = 0;

        moments.update(match.state, 0);
        for (let i = 0; i < 60 * 20; i += 1) {
          const beforeSum = match.state.scores.player + match.state.scores.ai;
          const beforePause = match.state.pointPause;
          match.step(1 / 60, { up: false, down: false });
          const afterSum = match.state.scores.player + match.state.scores.ai;

          for (let k = 0; k < stepsPerFrame; k += 1) {
            const m = moments.update(match.state, 1 / 60 / stepsPerFrame);
            if (afterSum > beforeSum && k === 0) {
              seen.push(`splash:${m.splash?.x}:${m.splash?.y}`);
            }
            if (beforePause <= 0 && match.state.pointPause > 0 && k === 0) {
              seen.push(`pause:${m.ballVisible}:${m.playerY.toFixed(3)}`);
            }
            if (wasPointPause > 0 && match.state.pointPause === 0 && k === 0) {
              seen.push(`resume:${m.ballVisible}:${m.fuse}`);
            }
            if (m.shot && k === 0 && m.shot.age <= 0.02) {
              seen.push(`shot:${m.shot.dx.toFixed(2)}:${m.shot.dy.toFixed(2)}`);
            }
          }
          wasPointPause = match.state.pointPause;
        }
        return seen;
      };

      expect(run(1)).toEqual(run(2));
    }
  });
});
