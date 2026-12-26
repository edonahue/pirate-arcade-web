import {
  POINT_PAUSE_DURATION,
  WINDOW_HEIGHT,
  WINDOW_WIDTH,
} from "../core/constants";
import type { MatchState } from "../core/match";

export interface Moments {
  playerY: number;
  aiY: number;
  ballVisible: boolean;
  fuse: number;
  splash: { x: number; y: number; age: number } | null;
  shot: { x: number; y: number; dx: number; dy: number; age: number } | null;
}

interface PrevState {
  scoreSum: number;
  ballX: number;
  ballY: number;
  ballVx: number;
  pointPause: number;
}

interface Splash {
  x: number;
  y: number;
  age: number;
}

interface Shot {
  x: number;
  y: number;
  dx: number;
  dy: number;
  age: number;
}

function clamp(value: number, min: number, max: number): number {
  if (value < min) {
    return min;
  }
  if (value > max) {
    return max;
  }
  return value;
}

export function createMoments(): {
  update(state: MatchState, dt: number): Moments;
} {
  let prev: PrevState | null = null;
  let splash: Splash | null = null;
  let shot: Shot | null = null;
  let originPlayerY = 0;
  let originAiY = 0;
  let hasOrigin = false;

  return {
    update(state: MatchState, dt: number): Moments {
      const scoreSum = state.scores.player + state.scores.ai;

      if (prev !== null) {
        if (scoreSum > prev.scoreSum) {
          splash = { x: state.ball.x, y: state.ball.y, age: 0 };
          originPlayerY = state.player.y;
          originAiY = state.ai.y;
          hasOrigin = true;
        }

        const atMiddlePrev =
          prev.ballX === WINDOW_WIDTH / 2 && prev.ballY === WINDOW_HEIGHT / 2;
        const atMiddleNow =
          state.ball.x === WINDOW_WIDTH / 2 &&
          state.ball.y === WINDOW_HEIGHT / 2;
        const leftMiddle = atMiddlePrev && !atMiddleNow;
        const bounced =
          prev.pointPause <= 0 &&
          state.pointPause <= 0 &&
          prev.ballVx * state.ball.vx < 0 &&
          !atMiddleNow;

        if (leftMiddle || bounced) {
          const speed = Math.hypot(state.ball.vx, state.ball.vy);
          const dx = speed > 0 ? state.ball.vx / speed : 1;
          const dy = speed > 0 ? state.ball.vy / speed : 0;
          shot = { x: state.ball.x, y: state.ball.y, dx, dy, age: 0 };
        }
      }

      if (splash) {
        splash.age += dt;
        if (splash.age > 1.2) {
          splash = null;
        }
      }

      if (shot) {
        shot.age += dt;
        if (shot.age > 0.6) {
          shot = null;
        }
      }

      let playerY: number;
      let aiY: number;
      let ballVisible: boolean;
      let fuse: number;

      if (state.pointPause > 0) {
        if (!hasOrigin) {
          originPlayerY = state.player.y;
          originAiY = state.ai.y;
          hasOrigin = true;
        }
        const t = clamp(1 - state.pointPause / POINT_PAUSE_DURATION, 0, 1);
        const ease = t * t * (3 - 2 * t);
        const mid = WINDOW_HEIGHT / 2;
        playerY = originPlayerY + (mid - originPlayerY) * ease;
        aiY = originAiY + (mid - originAiY) * ease;
        ballVisible = false;
        fuse =
          state.pointPause > 0.35
            ? 0
            : clamp((0.35 - state.pointPause) / 0.35, 0, 1);
      } else {
        playerY = state.player.y;
        aiY = state.ai.y;
        ballVisible = true;
        fuse = 0;
        hasOrigin = false;
      }

      prev = {
        scoreSum,
        ballX: state.ball.x,
        ballY: state.ball.y,
        ballVx: state.ball.vx,
        pointPause: state.pointPause,
      };

      return {
        playerY,
        aiY,
        ballVisible,
        fuse,
        splash: splash ? { x: splash.x, y: splash.y, age: splash.age } : null,
        shot: shot
          ? { x: shot.x, y: shot.y, dx: shot.dx, dy: shot.dy, age: shot.age }
          : null,
      };
    },
  };
}
