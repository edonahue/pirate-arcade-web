import type { Chance } from "../../cannonball-clash/core/chance";
import { Ball, colliderect, trunc, type Rect } from "./ball";
import {
  BRICK_POWDER_KEG,
  BRICK_REINFORCED,
  BRICK_TREASURE,
  POWDER_KEG_CHAIN_MAX,
  buildBricks,
  kindName,
  type Brick,
  type BrickKindName,
} from "./bricks";
import {
  AIM_BASE_TURN_DEGREES,
  AIM_MAX_BRICKS,
  AIM_MAX_TURN_DEGREES,
  AIM_QUIET_SECONDS,
  AIM_TURN_PER_QUIET_SECOND,
  BALL_BREAKOUT_SLOW_DURATION,
  FIELDS,
  MAX_BALLS,
  MAX_STAGES,
  PADDLE_BREAKOUT_WIDE_DURATION,
  PADDLE_BREAKOUT_WIDE_MULTIPLIER,
  PLAYER_LIVES,
  STAGE_NAMES,
  type FieldConfig,
  type FieldShape,
} from "./constants";
import {
  PICKUP_COLLECT_BONUS,
  PICKUP_TYPES,
  Pickup,
  type PickupKind,
} from "./pickups";

export type Mode = "boat" | "wall" | "full";
export type Bounce = "old" | "aimed";

export type FieldSize = {
  readonly width: number;
  readonly height: number;
};

export type MatchEventType =
  | "launch"
  | "wall"
  | "boat"
  | "lost"
  | "over"
  | "crack"
  | "break"
  | "burst"
  | "drop"
  | "catch"
  | "breached"
  | "stage";

export type MatchEvent = {
  type: MatchEventType;
  x: number;
  y: number;
  row?: number;
  col?: number;
  kind?: BrickKindName | PickupKind;
  breach?: number;
  stage?: number;
  name?: string;
};

export type MatchInput = {
  left: boolean;
  right: boolean;
  launch: boolean;
  target?: number;
};

export type BallSnapshot = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

export type BrickSnapshot = [number, number, number];

export type PickupSnapshot = [number, number, number, number, number];

export type MatchSnapshot = [
  number,
  number,
  BallSnapshot[],
  BrickSnapshot[],
  number,
  number,
  number,
  string,
  number,
  number,
  number,
  PickupSnapshot[],
  number,
  number,
  string,
  string[],
];

type PaddleState = {
  x: number;
  y: number;
  vx: number;
  width: number;
  height: number;
  wideTimer: number;
};

export type BoatState = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly wide: number;
};

export type BallState = {
  readonly x: number;
  readonly y: number;
  readonly vx: number;
  readonly vy: number;
  readonly speed: number;
  readonly radius: number;
  readonly launched: boolean;
};

export type BrickState = {
  readonly row: number;
  readonly col: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly kind: "stone" | "reinforced" | "keg" | "treasure";
  readonly health: number;
};

export type PickupState = {
  readonly x: number;
  readonly y: number;
  readonly kind: PickupKind;
  readonly timer: number;
};

export type MatchState = {
  readonly boat: BoatState;
  readonly balls: readonly BallState[];
  readonly bricks: readonly BrickState[];
  readonly pickups: readonly PickupState[];
  readonly score: number;
  readonly lives: number;
  readonly stage: number;
  readonly phase: string;
  readonly transition: "breached" | "enter" | null;
  readonly slow: number;
  readonly over: "" | "won" | "lost";
};

export interface Match {
  readonly state: MatchState;
  readonly field: FieldSize;
  begin(): void;
  step(dt: number, input: MatchInput): MatchEvent[];
  snapshot(): MatchSnapshot;
}

export interface CreateMatchOptions {
  chance: Chance;
  mode?: Mode;
  start?: { stage?: number; few?: number };
  bounce?: Bounce;
  shape?: FieldShape;
}

const CREW_LOST_HOLD_DURATION = 0.7;
const BREACH_CALLOUT_THRESHOLD = 3;

function paddleRect(paddle: PaddleState): Rect {
  let w = paddle.width;
  if (paddle.wideTimer > 0) {
    w = Math.trunc(w * PADDLE_BREAKOUT_WIDE_MULTIPLIER);
  }
  const left = trunc(paddle.x - Math.floor(w / 2));
  const top = trunc(paddle.y - Math.floor(paddle.height / 2));
  return { left, top, right: left + w, bottom: top + paddle.height };
}

function makePaddle(field: FieldConfig): PaddleState {
  return {
    x: field.width / 2,
    y: field.height - field.paddleMargin,
    vx: 0,
    width: field.paddleWidth,
    height: field.paddleHeight,
    wideTimer: 0,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function updatePaddle(
  paddle: PaddleState,
  dt: number,
  field: FieldConfig,
): void {
  paddle.x += paddle.vx * dt;
  let w = paddle.width;
  if (paddle.wideTimer > 0) {
    paddle.wideTimer -= dt;
    if (paddle.wideTimer <= 0) {
      paddle.wideTimer = 0;
      w = paddle.width;
    } else {
      w = Math.trunc(w * PADDLE_BREAKOUT_WIDE_MULTIPLIER);
    }
  }
  const half = Math.floor(w / 2);
  paddle.x = clamp(paddle.x, half, field.width - half);
}

function getStageSpeed(stage: number, field: FieldConfig): number {
  return field.stageStartSpeeds[stage] ?? field.ballSpeed;
}

function stateBrickKind(
  brick: Brick,
): "stone" | "reinforced" | "keg" | "treasure" {
  if (brick.brickType === BRICK_REINFORCED) {
    return "reinforced";
  }
  if (brick.brickType === BRICK_POWDER_KEG) {
    return "keg";
  }
  if (brick.brickType === BRICK_TREASURE) {
    return "treasure";
  }
  return "stone";
}

export function createMatch(options: CreateMatchOptions): Match {
  const rng = options.chance;
  const mode = options.mode ?? "full";
  const startStage = options.start?.stage ?? 1;
  const bounce = options.bounce ?? "old";
  const field = FIELDS[options.shape ?? "wide"];
  const fieldSize: FieldSize = { width: field.width, height: field.height };

  const paddle = makePaddle(field);
  let balls: Ball[] = [new Ball(field)];
  let bricks: Brick[] = [];
  let fallingPickups: Pickup[] = [];
  let score = 0;
  let lives = PLAYER_LIVES;
  let stage = startStage;
  let roundPhase = "serve";
  let stageTransitionPhase: "breached" | "enter" | null = null;
  let stageTransitionTimer = 0;
  let slowMotionTimer = 0;
  let lastBreachSize = 0;
  let lifeLostHoldTimer = 0;
  let over: "" | "won" | "lost" = "";
  let sounds: string[] = [];
  let remainingBricks = 1;
  let hitBricksThisFrame = new Map<Ball, Set<Brick>>();
  let quietFor = 0;

  const state: MatchState = {
    get boat() {
      const width =
        paddle.wideTimer > 0
          ? Math.trunc(paddle.width * PADDLE_BREAKOUT_WIDE_MULTIPLIER)
          : paddle.width;
      return {
        x: paddle.x,
        y: paddle.y,
        width,
        height: paddle.height,
        wide: paddle.wideTimer,
      };
    },
    get balls() {
      return balls.map((ball) => ({
        x: ball.x,
        y: ball.y,
        vx: ball.vx,
        vy: ball.vy,
        speed: ball.speed,
        radius: ball.radius,
        launched: ball.launched,
      }));
    },
    get bricks() {
      return bricks
        .filter((b) => b.alive)
        .map((b) => ({
          row: b.row,
          col: b.col,
          x: b.x,
          y: b.y,
          width: b.width,
          height: b.height,
          kind: stateBrickKind(b),
          health: b.health,
        }));
    },
    get pickups() {
      return fallingPickups.map((p) => ({
        x: p.x,
        y: p.y,
        kind: p.pickupType,
        timer: p.timer,
      }));
    },
    get score() {
      return score;
    },
    get lives() {
      return lives;
    },
    get stage() {
      return stage;
    },
    get phase() {
      return roundPhase;
    },
    get transition() {
      return stageTransitionPhase;
    },
    get slow() {
      return slowMotionTimer;
    },
    get over() {
      return over;
    },
  };

  function removeAllSlow(): void {
    for (const ball of balls) {
      ball.setSlow(false);
    }
  }

  function resetBall(): void {
    paddle.x = field.width / 2;
    paddle.y = field.height - field.paddleMargin;
    paddle.vx = 0;
    balls = [new Ball(field)];
    const primary = balls[0];
    primary.x = paddle.x;
    primary.y = paddle.y - Math.floor(paddle.height / 2) - primary.radius - 1;
    primary.underlyingSpeed = getStageSpeed(stage, field);
    primary.speed = 0;
    primary.launched = false;
    primary.px = primary.x;
    primary.py = primary.y;
    fallingPickups = [];
    lifeLostHoldTimer = 0;
    roundPhase = "serve";
    quietFor = 0;
  }

  function buildStageBricks(): void {
    bricks = buildBricks(stage, field);
    remainingBricks = bricks.filter((b) => b.alive).length;
    quietFor = 0;
  }

  function wasHitThisFrame(ball: Ball, brick: Brick): boolean {
    const set = hitBricksThisFrame.get(ball);
    return set !== undefined && set.has(brick);
  }

  function markHitThisFrame(ball: Ball, brick: Brick): void {
    let set = hitBricksThisFrame.get(ball);
    if (set === undefined) {
      set = new Set<Brick>();
      hitBricksThisFrame.set(ball, set);
    }
    set.add(brick);
  }

  function spawnBrickParticles(): void {
    rng.randint(6, 10);
  }

  function spawnExplosionParticles(): void {
    rng.randint(15, 25);
  }

  function dropPickup(brick: Brick, events: MatchEvent[]): void {
    if (mode !== "full") {
      return;
    }
    const pickupType = rng.choice(PICKUP_TYPES);
    const pu = new Pickup(
      brick.x + Math.floor(brick.width / 2),
      brick.y + brick.height,
      pickupType,
      rng,
      field,
    );
    fallingPickups.push(pu);
    events.push({ type: "drop", x: pu.x, y: pu.y, kind: pickupType });
  }

  function collectPickup(pickup: Pickup, events: MatchEvent[]): void {
    if (pickup.pickupType === "multiball") {
      const target = Math.max(3, balls.length);
      if (balls.length >= MAX_BALLS) {
        score += PICKUP_COLLECT_BONUS;
      } else {
        const toAdd = Math.min(target - balls.length, MAX_BALLS - balls.length);
        const src = balls.length > 0 ? rng.choice(balls) : new Ball(field);
        for (let i = 0; i < toAdd; i += 1) {
          const nb = new Ball(field);
          nb.x = src.x;
          nb.y = src.y;
          nb.px = src.px;
          nb.py = src.py;
          nb.vx = -src.vx;
          nb.vy = src.vy;
          nb.speed = src.speed;
          nb.underlyingSpeed = src.underlyingSpeed;
          nb.slowMult = src.slowMult;
          nb.launched = true;
          nb.radius = src.radius;
          balls.push(nb);
        }
      }
    } else if (pickup.pickupType === "wide_paddle") {
      paddle.wideTimer = PADDLE_BREAKOUT_WIDE_DURATION;
    } else if (pickup.pickupType === "slow_motion") {
      slowMotionTimer = BALL_BREAKOUT_SLOW_DURATION;
      for (const ball of balls) {
        ball.setSlow(true);
      }
    }

    sounds.push("powerup");
    events.push({
      type: "catch",
      x: pickup.x,
      y: pickup.y,
      kind: pickup.pickupType,
    });
  }

  function updatePickups(dt: number, events: MatchEvent[]): void {
    for (const pickup of [...fallingPickups]) {
      pickup.update(dt);
      if (pickup.expired) {
        fallingPickups = fallingPickups.filter((p) => p !== pickup);
      } else if (colliderect(pickup.rect(), paddleRect(paddle))) {
        collectPickup(pickup, events);
        fallingPickups = fallingPickups.filter((p) => p !== pickup);
      }
    }
  }

  function powderKegChain(
    startBrick: Brick,
    events: MatchEvent[],
    chainSet?: Set<Brick>,
  ): Brick[] {
    let set = chainSet;
    if (set === undefined) {
      set = new Set<Brick>();
    }
    set.add(startBrick);
    if (set.size > POWDER_KEG_CHAIN_MAX) {
      return [];
    }
    const affected: Brick[] = [];
    const cx = startBrick.x + Math.floor(startBrick.width / 2);
    const cy = startBrick.y + Math.floor(startBrick.height / 2);
    for (const brick of bricks) {
      if (!brick.alive) {
        continue;
      }
      if (set.has(brick)) {
        continue;
      }
      const bx = brick.x + Math.floor(brick.width / 2);
      const by = brick.y + Math.floor(brick.height / 2);
      const dx = Math.abs(cx - bx);
      const dy = Math.abs(cy - by);
      if (dx <= startBrick.width * 1.5 && dy <= startBrick.height * 1.5) {
        if (set.size >= POWDER_KEG_CHAIN_MAX) {
          continue;
        }
        set.add(brick);
        spawnBrickParticles();
        spawnExplosionParticles();
        const wasAlive = brick.alive;
        brick.health = 0;
        if (wasAlive) {
          remainingBricks -= 1;
          score += brick.points;
          if (brick.brickType === BRICK_TREASURE) {
            dropPickup(brick, events);
          }
        }
        affected.push(brick);
        events.push({
          type: "break",
          x: brick.midX(),
          y: brick.midY(),
          row: brick.row,
          col: brick.col,
          kind: kindName(brick.brickType),
        });
        if (brick.brickType === BRICK_POWDER_KEG && brick !== startBrick) {
          const nested = powderKegChain(brick, events, set);
          for (const n of nested) {
            affected.push(n);
          }
        }
      }
    }
    return affected;
  }

  function damageBrick(ball: Ball, brick: Brick, events: MatchEvent[]): void {
    if (wasHitThisFrame(ball, brick)) {
      return;
    }
    markHitThisFrame(ball, brick);
    quietFor = 0;

    score += brick.points;
    spawnBrickParticles();

    const wasAlive = brick.alive;
    const brickType = brick.brickType;

    if (brickType === BRICK_POWDER_KEG && wasAlive) {
      spawnExplosionParticles();
      brick.health = 0;
      if (wasAlive) {
        remainingBricks -= 1;
      }
      const breach = powderKegChain(brick, events);
      lastBreachSize = breach.length;
      sounds.push("explosion");
      events.push({
        type: "burst",
        x: brick.midX(),
        y: brick.midY(),
        row: brick.row,
        col: brick.col,
        breach: lastBreachSize,
      });
      if (lastBreachSize >= BREACH_CALLOUT_THRESHOLD) {
        sounds.push("breach");
      }
      return;
    }

    brick.hit();
    if (wasAlive && !brick.alive) {
      remainingBricks -= 1;
      if (brickType === BRICK_TREASURE) {
        dropPickup(brick, events);
      }
    }

    if (brickType === BRICK_REINFORCED && brick.health > 0) {
      sounds.push("wall_hit");
      events.push({
        type: "crack",
        x: brick.midX(),
        y: brick.midY(),
        row: brick.row,
        col: brick.col,
      });
    } else {
      sounds.push("brick_break");
      events.push({
        type: "break",
        x: brick.midX(),
        y: brick.midY(),
        row: brick.row,
        col: brick.col,
        kind: kindName(brickType),
      });
    }
  }

  function resolveBrickCollision(
    ball: Ball,
    brick: Brick,
    events: MatchEvent[],
  ): void {
    const ballRect = ball.rect();
    const brickRect = brick.rect();

    const overlapLeft = ballRect.right - brickRect.left;
    const overlapRight = brickRect.right - ballRect.left;
    const overlapTop = ballRect.bottom - brickRect.top;
    const overlapBottom = brickRect.bottom - ballRect.top;

    const minOverlap = Math.min(
      overlapLeft,
      overlapRight,
      overlapTop,
      overlapBottom,
    );

    if (minOverlap === overlapLeft || minOverlap === overlapRight) {
      ball.vx = -ball.vx;
    } else {
      ball.vy = -ball.vy;
    }

    ball.ensureMinVy();

    damageBrick(ball, brick, events);
  }

  function resolveBrickSwept(
    ball: Ball,
    brick: Brick,
    events: MatchEvent[],
  ): boolean {
    const brickRect = brick.rect();
    const bx1 = ball.px;
    const by1 = ball.py;
    const bx2 = ball.x;
    const by2 = ball.y;
    const dx = bx2 - bx1;
    const dy = by2 - by1;
    if (dx === 0 && dy === 0) {
      return false;
    }
    const r = ball.radius;
    const expLeft = brickRect.left - r;
    const expTop = brickRect.top - r;
    const expRight = brickRect.right + r;
    const expBottom = brickRect.bottom + r;

    let tmin = 0.0;
    let tmax = 1.0;
    if (dx !== 0) {
      const tx1 = (expLeft - bx1) / dx;
      const tx2 = (expRight - bx1) / dx;
      tmin = Math.max(tmin, Math.min(tx1, tx2));
      tmax = Math.min(tmax, Math.max(tx1, tx2));
    } else if (bx1 < expLeft || bx1 > expRight) {
      return false;
    }
    if (dy !== 0) {
      const ty1 = (expTop - by1) / dy;
      const ty2 = (expBottom - by1) / dy;
      tmin = Math.max(tmin, Math.min(ty1, ty2));
      tmax = Math.min(tmax, Math.max(ty1, ty2));
    } else if (by1 < expTop || by1 > expBottom) {
      return false;
    }
    if (tmin > tmax) {
      return false;
    }
    const hitX = bx1 + dx * tmin;
    const hitY = by1 + dy * tmin;

    const brickCenterX =
      brickRect.left + Math.floor((brickRect.right - brickRect.left) / 2);
    const brickCenterY =
      brickRect.top + Math.floor((brickRect.bottom - brickRect.top) / 2);
    const brickW = brickRect.right - brickRect.left;
    const brickH = brickRect.bottom - brickRect.top;

    let hitFromLeft: boolean;
    if (dx > 0) {
      hitFromLeft = hitX <= brickCenterX;
    } else if (dx < 0) {
      hitFromLeft = false;
    } else {
      hitFromLeft = true;
    }
    let hitFromTop: boolean;
    if (dy > 0) {
      hitFromTop = hitY <= brickCenterY;
    } else if (dy < 0) {
      hitFromTop = false;
    } else {
      hitFromTop = true;
    }

    const overlapX = Math.abs(hitX - brickCenterX) / brickW;
    const overlapY = Math.abs(hitY - brickCenterY) / brickH;
    if (overlapX >= overlapY) {
      if (hitFromLeft) {
        ball.vx = -Math.abs(ball.vx);
      } else {
        ball.vx = Math.abs(ball.vx);
      }
    } else {
      if (hitFromTop) {
        ball.vy = -Math.abs(ball.vy);
      } else {
        ball.vy = Math.abs(ball.vy);
      }
    }
    ball.x = bx1 + dx * Math.max(0.0, Math.min(1.0, tmin - 0.01));
    ball.y = by1 + dy * Math.max(0.0, Math.min(1.0, tmin - 0.01));
    ball.ensureMinVy();
    damageBrick(ball, brick, events);
    return true;
  }

  function reset(): void {
    score = 0;
    lives = PLAYER_LIVES;
    stage = startStage;
    slowMotionTimer = 0;
    stageTransitionTimer = 0;
    stageTransitionPhase = null;
    lastBreachSize = 0;
    lifeLostHoldTimer = 0;
    over = "";
    sounds = [];
    fallingPickups = [];
    quietFor = 0;
    if (mode === "boat") {
      bricks = [];
      remainingBricks = 1;
    } else {
      buildStageBricks();
      if (options.start?.few !== undefined && options.start.few > 0) {
        bricks = bricks.slice(-options.start.few);
        remainingBricks = bricks.length;
      }
    }
    resetBall();
  }

  function snapshot(): MatchSnapshot {
    return [
      paddle.x,
      paddle.wideTimer,
      balls.map((ball): BallSnapshot => [
        ball.x,
        ball.y,
        ball.vx,
        ball.vy,
        ball.speed,
        ball.underlyingSpeed,
        ball.slowMult,
        ball.launched ? 1 : 0,
      ]),
      bricks
        .filter((b) => b.alive)
        .map((b): BrickSnapshot => [b.row, b.col, b.health]),
      score,
      lives,
      stage,
      roundPhase,
      stageTransitionPhase === "breached"
        ? 0
        : stageTransitionPhase === "enter"
          ? 1
          : -1,
      stageTransitionTimer,
      slowMotionTimer,
      fallingPickups.map((p): PickupSnapshot => [
        p.x,
        p.y,
        PICKUP_TYPES.indexOf(p.pickupType),
        p.timer,
        p.pulse,
      ]),
      lastBreachSize,
      lifeLostHoldTimer,
      over,
      [...sounds],
    ];
  }

  function begin(): void {
    reset();
  }

  function step(dt: number, input: MatchInput): MatchEvent[] {
    const events: MatchEvent[] = [];
    if (over !== "") {
      return events;
    }
    sounds = [];

    if (roundPhase === "life-lost-hold") {
      lifeLostHoldTimer -= dt;
      if (lifeLostHoldTimer <= 0) {
        lifeLostHoldTimer = 0;
        resetBall();
        slowMotionTimer = 0;
        paddle.wideTimer = 0;
        removeAllSlow();
      }
      // _update_particles(dt) - no-op for core rules
      return events;
    }

    if (stageTransitionPhase !== null) {
      stageTransitionTimer -= dt;
      if (stageTransitionTimer <= 0) {
        if (stageTransitionPhase === "breached") {
          if (stage >= MAX_STAGES) {
            over = "won";
            events.push({ type: "over", x: 0, y: 0 });
            return events;
          }
          stage += 1;
          if (mode !== "boat") {
            buildStageBricks();
          }
          resetBall();
          stageTransitionPhase = "enter";
          stageTransitionTimer = 1.5;
          events.push({
            type: "stage",
            x: 0,
            y: 0,
            stage,
            name: STAGE_NAMES[stage] ?? `Stage ${stage}`,
          });
        } else if (stageTransitionPhase === "enter") {
          stageTransitionPhase = null;
          stageTransitionTimer = 0;
        }
      }

      // _update_particles(dt)
      return events;
    }

    quietFor += dt;

    const targetActive = input.target !== undefined;
    if (targetActive) {
      let half = Math.floor(field.paddleWidth / 2);
      let w = field.paddleWidth;
      if (paddle.wideTimer > 0) {
        w = Math.trunc(field.paddleWidth * PADDLE_BREAKOUT_WIDE_MULTIPLIER);
        half = Math.floor(w / 2);
      }
      let targetX = input.target as number;
      targetX = clamp(targetX, half, field.width - half);
      const diff = targetX - paddle.x;
      const maxStep = field.paddleSpeed * dt * 1.5;
      if (Math.abs(diff) > maxStep) {
        paddle.x += clamp(diff, -maxStep, maxStep);
      } else {
        paddle.x = targetX;
      }
      paddle.vx = 0;
    } else {
      paddle.vx = 0;
      if (input.left) {
        paddle.vx = -field.paddleSpeed;
      }
      if (input.right) {
        paddle.vx = field.paddleSpeed;
      }
    }

    updatePaddle(paddle, dt, field);

    for (const ball of balls) {
      if (!ball.launched) {
        ball.x = paddle.x;
        ball.y = paddle.y - Math.floor(paddle.height / 2) - ball.radius - 1;
        if (input.launch) {
          ball.launch(rng);
          sounds.push("paddle_hit");
          events.push({ type: "launch", x: ball.x, y: ball.y });
        }
      } else {
        ball.update(dt);
      }
    }

    hitBricksThisFrame.clear();

    for (const ball of balls) {
      if (!ball.launched) {
        continue;
      }
      if (ball.y - ball.radius <= 0) {
        ball.y = ball.radius;
        ball.vy = -ball.vy;
        ball.ensureMinVy();
        sounds.push("wall_hit");
        events.push({ type: "wall", x: ball.x, y: ball.y });
      }
      if (ball.x - ball.radius <= 0) {
        ball.x = ball.radius;
        ball.vx = -ball.vx;
        sounds.push("wall_hit");
        events.push({ type: "wall", x: ball.x, y: ball.y });
      }
      if (ball.x + ball.radius >= field.width) {
        ball.x = field.width - ball.radius;
        ball.vx = -ball.vx;
        sounds.push("wall_hit");
        events.push({ type: "wall", x: ball.x, y: ball.y });
      }

      if (ball.vy > 0 && colliderect(ball.rect(), paddleRect(paddle))) {
        const boatRect = paddleRect(paddle);
        let offset =
          ((ball.x - paddle.x) / (boatRect.right - boatRect.left)) * 2;
        offset = clamp(offset, -1, 1);
        let angle = offset * 60;
        if (
          bounce === "aimed" &&
          remainingBricks > 0 &&
          remainingBricks <= AIM_MAX_BRICKS &&
          quietFor >= AIM_QUIET_SECONDS
        ) {
          let bestWant = angle;
          let bestDist = Infinity;
          for (const brick of bricks) {
            if (!brick.alive) {
              continue;
            }
            const want =
              Math.atan2(brick.midX() - ball.x, ball.y - brick.midY()) *
              (180 / Math.PI);
            const dist = Math.abs(want - angle);
            if (dist < bestDist) {
              bestDist = dist;
              bestWant = want;
            }
          }
          const maxTurn = Math.min(
            AIM_MAX_TURN_DEGREES,
            AIM_BASE_TURN_DEGREES +
              AIM_TURN_PER_QUIET_SECOND * (quietFor - AIM_QUIET_SECONDS),
          );
          const delta = clamp(bestWant - angle, -maxTurn, maxTurn);
          angle += delta;
        }
        const radians = angle * (Math.PI / 180);
        const speed = ball.speed;
        if (bounce === "aimed") {
          ball.vx = Math.sin(radians) * speed;
          ball.vy = -Math.cos(radians) * speed;
        } else {
          ball.vx = Math.cos(radians) * speed;
          ball.vy = -Math.abs(Math.sin(radians) * speed);
        }
        ball.y = boatRect.top - ball.radius;
        ball.bumpSpeed();
        ball.ensureMinVy();
        sounds.push("paddle_hit");
        events.push({ type: "boat", x: ball.x, y: ball.y });
      }

      for (const brick of bricks) {
        if (!brick.alive) {
          continue;
        }
        if (colliderect(ball.rect(), brick.rect())) {
          resolveBrickCollision(ball, brick, events);
          break;
        } else if (resolveBrickSwept(ball, brick, events)) {
          if (!brick.alive) {
            break;
          }
        }
      }
    }

    let fallingBalls = 0;
    let launchedBalls = 0;
    for (const ball of balls) {
      if (ball.launched && ball.y + ball.radius > field.height) {
        fallingBalls += 1;
      } else if (ball.launched) {
        launchedBalls += 1;
      }
    }

    if (fallingBalls > 0 && launchedBalls === 0) {
      lives -= 1;
      sounds.push("life_lost");
      events.push({ type: "lost", x: 0, y: 0 });
      if (lives <= 0) {
        over = "lost";
        events.push({ type: "over", x: 0, y: 0 });
        return events;
      }
      lifeLostHoldTimer = CREW_LOST_HOLD_DURATION;
      roundPhase = "life-lost-hold";
      return events;
    } else if (fallingBalls > 0 && launchedBalls > 0) {
      balls = balls.filter(
        (b) => !(b.launched && b.y + b.radius > field.height),
      );
    }

    const anyLaunched = balls.some((b) => b.launched);
    if (remainingBricks === 0 && stageTransitionPhase === null && anyLaunched) {
      sounds.push("level_win");
      stageTransitionPhase = "breached";
      stageTransitionTimer = 2.0;
      fallingPickups = [];
      slowMotionTimer = 0;
      paddle.wideTimer = 0;
      lastBreachSize = 0;
      removeAllSlow();
      events.push({
        type: "breached",
        x: 0,
        y: 0,
        stage,
        name: STAGE_NAMES[stage] ?? `Stage ${stage}`,
      });
      return events;
    }

    updatePickups(dt, events);

    if (slowMotionTimer > 0) {
      slowMotionTimer -= dt;
      if (slowMotionTimer <= 0) {
        slowMotionTimer = 0;
        for (const ball of balls) {
          ball.setSlow(false);
        }
      }
    }

    if (lifeLostHoldTimer > 0) {
      lifeLostHoldTimer -= dt;
    }

    if (balls.some((b) => b.launched)) {
      roundPhase = "active";
    } else {
      roundPhase = "serve";
    }

    return events;
  }

  // initialize
  reset();

  return {
    state,
    field: fieldSize,
    begin,
    step,
    snapshot,
  };
}
