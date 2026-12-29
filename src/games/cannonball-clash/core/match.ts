import type { Chance } from "./chance";
import {
  AI_DIFFICULTIES,
  AI_REACTION,
  AI_REACTION_HARD,
  BALL_MAX_SPEED,
  BALL_SIZE,
  BALL_SPEED_INCREMENT,
  BALL_SPEED_INITIAL,
  BONUS_MAX_X,
  BONUS_MIN_X,
  BONUS_SIZE,
  BONUS_SPEED,
  CURSED_POWDER_DURATION,
  CURSED_POWDER_SHRINK,
  PADDLE_BIG_DURATION,
  PADDLE_BIG_MULTIPLIER,
  PADDLE_HEIGHT,
  PADDLE_MARGIN,
  PADDLE_SPEED,
  PADDLE_WIDTH,
  POINT_PAUSE_DURATION,
  POWERUP_DRIFT_SPEED,
  POWERUP_FLOAT_SPEED,
  POWERUP_LIFETIME,
  POWERUP_SIZE,
  POWERUP_SPAWN_INTERVAL,
  POWERUP_SPAWN_MAX_X,
  POWERUP_SPAWN_MIN_X,
  POWERUP_TYPE_CURSED_POWDER,
  POWERUP_TYPE_LARGE_PADDLE,
  RALLY_MILESTONES,
  WINDOW_HEIGHT,
  WINDOW_WIDTH,
  WIN_BY_TWO,
  WIN_SCORE,
  type Difficulty,
} from "./constants";

export type { Difficulty };

export type PowerUpType =
  typeof POWERUP_TYPE_LARGE_PADDLE | typeof POWERUP_TYPE_CURSED_POWDER;

export interface BallState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  speed: number;
}

export interface PaddleState {
  x: number;
  y: number;
  vy: number;
  width: number;
  height: number;
}

export interface ScoresState {
  player: number;
  ai: number;
}

export interface RallyState {
  count: number;
  tier: number;
  longest: number;
}

export interface PowerUpState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  timer: number;
  type: PowerUpType;
}

export interface MatchState {
  readonly ball: BallState;
  readonly player: PaddleState;
  readonly ai: PaddleState;
  readonly scores: ScoresState;
  readonly rally: RallyState;
  readonly powerup: PowerUpState | null;
  readonly pointPause: number;
  readonly bonus?: { player: number; ai: number };
}

export type MatchEvent =
  "wall" | "paddle" | "point" | "powerup" | "tier" | "won";

export interface MatchInput {
  up: boolean;
  down: boolean;
  target?: number;
}

export interface MatchOptions {
  difficulty: Difficulty;
  chance: Chance;
  boatLength?: number;
  clearBonuses?: boolean;
  sharperHard?: boolean;
}

export interface Match {
  readonly state: MatchState;
  begin(): void;
  step(dt: number, input: MatchInput): MatchEvent[];
}

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function makeRect(x: number, y: number, width: number, height: number): Rect {
  const left = Math.trunc(x);
  const top = Math.trunc(y);
  return {
    left,
    top,
    right: left + width,
    bottom: top + height,
  };
}

function colliderect(a: Rect, b: Rect): boolean {
  return (
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  );
}

function ballRect(ball: BallState): Rect {
  const half = Math.floor(BALL_SIZE / 2);
  return makeRect(ball.x - half, ball.y - half, BALL_SIZE, BALL_SIZE);
}

function paddleRect(paddle: PaddleState): Rect {
  const halfWidth = Math.floor(PADDLE_WIDTH / 2);
  const halfHeight = Math.floor(paddle.height / 2);
  return makeRect(
    paddle.x - halfWidth,
    paddle.y - halfHeight,
    paddle.width,
    paddle.height,
  );
}

function powerUpRect(powerup: PowerUpState, size: number): Rect {
  const half = Math.floor(size / 2);
  return makeRect(powerup.x - half, powerup.y - half, size, size);
}

function inflate(rect: Rect, x: number, y: number): Rect {
  const halfX = x / 2;
  const halfY = y / 2;
  return {
    left: rect.left - halfX,
    top: rect.top - halfY,
    right: rect.right + (x - halfX),
    bottom: rect.bottom + (y - halfY),
  };
}

interface SweptHit {
  hit: boolean;
  t: number;
  contactY: number;
}

function sweptBallHitsPaddle(
  ball: BallState,
  px: number,
  py: number,
  paddle: PaddleState,
  isPlayer: boolean,
): SweptHit {
  if (isPlayer && ball.vx >= 0) {
    return { hit: false, t: 0, contactY: 0 };
  }
  if (!isPlayer && ball.vx <= 0) {
    return { hit: false, t: 0, contactY: 0 };
  }

  const r = Math.floor(BALL_SIZE / 2);
  const pr = paddleRect(paddle);
  const expRect = inflate(pr, r * 2, r * 2);
  if (colliderect(ballRect(ball), pr)) {
    return { hit: true, t: 0, contactY: ball.y };
  }

  const dx = ball.x - px;
  const dy = ball.y - py;

  let tmin = 0;
  let tmax = 1;
  if (dx !== 0) {
    const tx1 = (expRect.left - px) / dx;
    const tx2 = (expRect.right - px) / dx;
    tmin = Math.max(tmin, Math.min(tx1, tx2));
    tmax = Math.min(tmax, Math.max(tx1, tx2));
  } else if (px < expRect.left || px > expRect.right) {
    return { hit: false, t: 0, contactY: 0 };
  }

  if (dy !== 0) {
    const ty1 = (expRect.top - py) / dy;
    const ty2 = (expRect.bottom - py) / dy;
    tmin = Math.max(tmin, Math.min(ty1, ty2));
    tmax = Math.min(tmax, Math.max(ty1, ty2));
  } else if (py < expRect.top || py > expRect.bottom) {
    return { hit: false, t: 0, contactY: 0 };
  }

  if (tmin > tmax) {
    return { hit: false, t: 0, contactY: 0 };
  }

  const t = Math.max(0, tmin);
  const contactY = py + dy * t;
  return { hit: true, t, contactY };
}

export function createMatch(options: MatchOptions): Match {
  const rng = options.chance;
  const difficulty = options.difficulty;
  const aiConfig = AI_DIFFICULTIES[difficulty];
  const boatLength = options.boatLength ?? PADDLE_HEIGHT;
  const clearBonuses = options.clearBonuses === true;
  const sharperHard = options.sharperHard === true;
  const aiReaction =
    sharperHard && difficulty === "hard" ? AI_REACTION_HARD : AI_REACTION;
  const powerupSize = clearBonuses ? BONUS_SIZE : POWERUP_SIZE;

  const ball: BallState = { x: 0, y: 0, vx: 0, vy: 0, speed: 0 };
  const player: PaddleState = {
    x: PADDLE_MARGIN,
    y: WINDOW_HEIGHT / 2,
    vy: 0,
    width: PADDLE_WIDTH,
    height: boatLength,
  };
  const ai: PaddleState = {
    x: WINDOW_WIDTH - PADDLE_MARGIN,
    y: WINDOW_HEIGHT / 2,
    vy: 0,
    width: PADDLE_WIDTH,
    height: boatLength,
  };
  const scores: ScoresState = { player: 0, ai: 0 };
  const rally: RallyState = { count: 0, tier: 0, longest: 0 };
  const bonus = { player: 0, ai: 0 };

  const state = {
    ball,
    player,
    ai,
    scores,
    rally,
    powerup: null as PowerUpState | null,
    pointPause: 0,
    bonus,
  };

  let ballPx = 0;
  let ballPy = 0;
  let aiOffset = 0;
  let aiOffsetTimer = 0;
  let playerBigTimer = 0;
  let aiShrinkTimer = 0;
  let powerupSpawnTimer = POWERUP_SPAWN_INTERVAL;

  function syncBonus(): void {
    bonus.player = Math.max(0, playerBigTimer);
    bonus.ai = Math.max(0, aiShrinkTimer);
  }

  function resetPaddle(paddle: PaddleState): void {
    paddle.y = WINDOW_HEIGHT / 2;
    paddle.vy = 0;
    if (clearBonuses) {
      return;
    }
    paddle.height = boatLength;
    if (paddle === player) {
      playerBigTimer = 0;
    }
  }

  function resetBall(): void {
    ball.x = Math.floor(WINDOW_WIDTH / 2);
    ball.y = Math.floor(WINDOW_HEIGHT / 2);
    ballPx = ball.x;
    ballPy = ball.y;
    ball.vx = 0;
    ball.vy = 0;
    ball.speed = 0;
  }

  function launchBall(): void {
    let angle = rng.uniform(-30, 30);
    if (rng.random() < 0.5) {
      angle += 180;
    }
    ball.speed = BALL_SPEED_INITIAL;
    const radians = (angle * Math.PI) / 180;
    ball.vx = Math.cos(radians) * ball.speed;
    ball.vy = Math.sin(radians) * ball.speed;
  }

  function bumpSpeed(): void {
    ball.speed = Math.min(
      ball.speed * (1 + BALL_SPEED_INCREMENT),
      BALL_MAX_SPEED,
    );
    const norm = Math.sqrt(ball.vx * ball.vx + ball.vy * ball.vy);
    if (norm > 0) {
      ball.vx = (ball.vx / norm) * ball.speed;
      ball.vy = (ball.vy / norm) * ball.speed;
    }
  }

  function resetRound(): void {
    resetBall();
    resetPaddle(player);
    resetPaddle(ai);
    rally.count = 0;
    rally.tier = 0;
    if (!clearBonuses) {
      aiShrinkTimer = 0;
      ai.height = boatLength;
    }
    state.pointPause = 0;
  }

  function reset(): void {
    scores.player = 0;
    scores.ai = 0;
    rally.longest = 0;
    rally.tier = 0;
    state.powerup = null;
    powerupSpawnTimer = POWERUP_SPAWN_INTERVAL;
    playerBigTimer = 0;
    aiShrinkTimer = 0;
    player.height = boatLength;
    ai.height = boatLength;
    resetRound();
    syncBonus();
  }

  function removePowerUp(): void {
    state.powerup = null;
    powerupSpawnTimer = POWERUP_SPAWN_INTERVAL;
  }

  function checkWin(): "player" | "ai" | null {
    if (WIN_BY_TWO) {
      if (scores.player >= WIN_SCORE && scores.player - scores.ai >= 2) {
        return "player";
      }
      if (scores.ai >= WIN_SCORE && scores.ai - scores.player >= 2) {
        return "ai";
      }
    } else {
      if (scores.player >= WIN_SCORE) {
        return "player";
      }
      if (scores.ai >= WIN_SCORE) {
        return "ai";
      }
    }
    return null;
  }

  function updatePaddle(paddle: PaddleState, dt: number): void {
    paddle.y += paddle.vy * dt;
    const half = Math.floor(paddle.height / 2);
    paddle.y = Math.max(half, Math.min(WINDOW_HEIGHT - half, paddle.y));
    if (paddle === player && playerBigTimer > 0) {
      playerBigTimer -= dt;
      if (playerBigTimer <= 0) {
        paddle.height = boatLength;
        playerBigTimer = 0;
      }
    }
  }

  function updateAi(dt: number): void {
    aiOffsetTimer -= dt;
    if (aiOffsetTimer <= 0) {
      aiOffset = rng.uniform(-aiConfig.offset_range, aiConfig.offset_range);
      aiOffsetTimer = rng.uniform(0.5, 1.5);
    }
    const targetY = ball.y + aiOffset;
    const diff = targetY - ai.y;
    const maxSpeed = BALL_SPEED_INITIAL * aiConfig.speed_factor;
    if (Math.abs(diff) > 10) {
      ai.vy = Math.max(-maxSpeed, Math.min(maxSpeed, diff / aiReaction));
    } else {
      ai.vy = 0;
    }
  }

  function updateBall(dt: number): void {
    ballPx = ball.x;
    ballPy = ball.y;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
  }

  function activateBigPlayer(): void {
    player.height = Math.trunc(boatLength * PADDLE_BIG_MULTIPLIER);
    playerBigTimer = PADDLE_BIG_DURATION;
  }

  function step(dt: number, input: MatchInput): MatchEvent[] {
    const events: MatchEvent[] = [];

    if (state.pointPause > 0) {
      state.pointPause -= dt;
      if (state.pointPause <= 0) {
        resetRound();
        launchBall();
      }
      syncBonus();
      return events;
    }

    if (input.target !== undefined) {
      const half = Math.floor(player.height / 2);
      const targetY = Math.max(
        half,
        Math.min(WINDOW_HEIGHT - half, input.target),
      );
      const diff = targetY - player.y;
      const maxStep = PADDLE_SPEED * dt * 1.5;
      if (Math.abs(diff) > maxStep) {
        player.y += Math.max(-maxStep, Math.min(maxStep, diff));
      } else {
        player.y = targetY;
      }
      player.vy = 0;
    } else {
      player.vy = 0;
      if (input.up) {
        player.vy = -PADDLE_SPEED;
      }
      if (input.down) {
        player.vy = PADDLE_SPEED;
      }
    }

    updateAi(dt);
    updatePaddle(player, dt);
    updatePaddle(ai, dt);
    updateBall(dt);

    if (ball.y - Math.floor(BALL_SIZE / 2) <= 0) {
      ball.y = Math.floor(BALL_SIZE / 2);
      ball.vy = -ball.vy;
      events.push("wall");
    }
    if (ball.y + Math.floor(BALL_SIZE / 2) >= WINDOW_HEIGHT) {
      ball.y = WINDOW_HEIGHT - Math.floor(BALL_SIZE / 2);
      ball.vy = -ball.vy;
      events.push("wall");
    }

    const r = Math.floor(BALL_SIZE / 2);
    for (const [paddle, isPlayer] of [
      [player, true],
      [ai, false],
    ] as const) {
      const hit = sweptBallHitsPaddle(ball, ballPx, ballPy, paddle, isPlayer);
      if (!hit.hit) {
        continue;
      }
      const offset = Math.max(
        -1,
        Math.min(1, (hit.contactY - paddle.y) / (paddle.height / 2)),
      );
      const angle = offset * 60;
      const direction = isPlayer ? 1 : -1;
      const speed = ball.speed;
      const radians = (angle * Math.PI) / 180;
      ball.vx = Math.cos(radians) * speed * direction;
      ball.vy = Math.sin(radians) * speed;
      if (isPlayer) {
        ball.x = paddleRect(paddle).right + r;
      } else {
        ball.x = paddleRect(paddle).left - r;
      }
      bumpSpeed();
      rally.count += 1;
      if (rally.count > rally.longest) {
        rally.longest = rally.count;
      }
      let newTier = 0;
      for (let i = RALLY_MILESTONES.length - 1; i >= 0; i -= 1) {
        const milestone = RALLY_MILESTONES[i];
        if (rally.count >= milestone) {
          newTier = milestone;
          break;
        }
      }
      if (newTier > rally.tier) {
        rally.tier = newTier;
        events.push("tier");
        if (newTier === 10) {
          activateBigPlayer();
          events.push("powerup");
        }
      }
      events.push("paddle");
      rng.randint(8, 12);
      break;
    }

    if (ball.x < -BALL_SIZE) {
      scores.ai += 1;
      events.push("point");
      const win = checkWin();
      if (win) {
        events.push("won");
        syncBonus();
        return events;
      }
      state.pointPause = POINT_PAUSE_DURATION;
    }
    if (ball.x > WINDOW_WIDTH + BALL_SIZE) {
      scores.player += 1;
      events.push("point");
      const win = checkWin();
      if (win) {
        events.push("won");
        syncBonus();
        return events;
      }
      state.pointPause = POINT_PAUSE_DURATION;
    }

    powerupSpawnTimer -= dt;
    if (powerupSpawnTimer <= 0 && state.powerup === null) {
      const type = rng.choice<PowerUpType>([
        POWERUP_TYPE_LARGE_PADDLE,
        POWERUP_TYPE_CURSED_POWDER,
      ]);
      const spawnX = rng.uniform(
        WINDOW_WIDTH * (clearBonuses ? BONUS_MIN_X : POWERUP_SPAWN_MIN_X),
        WINDOW_WIDTH * (clearBonuses ? BONUS_MAX_X : POWERUP_SPAWN_MAX_X),
      );
      const spawnY = rng.uniform(WINDOW_HEIGHT * 0.2, WINDOW_HEIGHT * 0.8);
      state.powerup = {
        type,
        x: spawnX,
        y: spawnY,
        vy: clearBonuses ? 0 : POWERUP_FLOAT_SPEED,
        vx: clearBonuses ? -BONUS_SPEED : -POWERUP_DRIFT_SPEED,
        timer: clearBonuses ? Infinity : POWERUP_LIFETIME,
      };
    }

    if (state.powerup !== null) {
      const powerup = state.powerup;
      powerup.x += powerup.vx * dt;
      powerup.y += powerup.vy * dt;
      if (!clearBonuses) {
        if (
          powerup.y < Math.floor(powerupSize / 2) ||
          powerup.y > WINDOW_HEIGHT - Math.floor(powerupSize / 2)
        ) {
          powerup.vy = -powerup.vy;
        }
      }
      powerup.timer -= dt;

      if (powerup.timer <= 0 || powerup.x < -powerupSize) {
        removePowerUp();
      } else if (
        colliderect(powerUpRect(powerup, powerupSize), paddleRect(player))
      ) {
        if (powerup.type === POWERUP_TYPE_LARGE_PADDLE) {
          activateBigPlayer();
        } else if (powerup.type === POWERUP_TYPE_CURSED_POWDER) {
          aiShrinkTimer = CURSED_POWDER_DURATION;
          ai.height = Math.trunc(boatLength * CURSED_POWDER_SHRINK);
        }
        events.push("powerup");
        removePowerUp();
      }
    }

    if (aiShrinkTimer > 0) {
      aiShrinkTimer -= dt;
      if (aiShrinkTimer <= 0) {
        ai.height = boatLength;
        aiShrinkTimer = 0;
      }
    }

    syncBonus();
    return events;
  }

  function begin(): void {
    reset();
    launchBall();
  }

  return {
    state,
    begin,
    step,
  };
}
