export type FieldShape = "wide" | "tall";

export type FieldConfig = {
  readonly width: number;
  readonly height: number;
  readonly paddleWidth: number;
  readonly paddleHeight: number;
  readonly paddleSpeed: number;
  readonly paddleMargin: number;
  readonly ballSize: number;
  readonly ballSpeed: number;
  readonly ballMaxSpeed: number;
  readonly stageStartSpeeds: Readonly<Record<number, number>>;
  readonly brickWidth: number;
  readonly brickHeight: number;
  readonly brickPadding: number;
  readonly brickLeft: number;
  readonly brickTop: number;
  readonly pickupSize: number;
  readonly pickupFallSpeed: number;
};

export const FIELDS: Readonly<Record<FieldShape, FieldConfig>> = {
  wide: {
    width: 1600,
    height: 900,
    paddleWidth: 140,
    paddleHeight: 16,
    paddleSpeed: 600,
    paddleMargin: 50,
    ballSize: 10,
    ballSpeed: 650,
    ballMaxSpeed: 800,
    stageStartSpeeds: {
      1: 650,
      2: 700,
      3: 750,
    },
    brickWidth: 130,
    brickHeight: 25,
    brickPadding: 4,
    brickLeft: 130,
    brickTop: 100,
    pickupSize: 20,
    pickupFallSpeed: 180,
  },
  tall: {
    width: 900,
    height: 1500,
    paddleWidth: 160,
    paddleHeight: 30,
    paddleSpeed: 900,
    paddleMargin: 255,
    ballSize: 16,
    ballSpeed: 747.5,
    ballMaxSpeed: 920,
    stageStartSpeeds: {
      1: 747.5,
      2: 805,
      3: 862.5,
    },
    brickWidth: 84,
    brickHeight: 52,
    brickPadding: 4,
    brickLeft: 10,
    brickTop: 130,
    pickupSize: 44,
    pickupFallSpeed: 240,
  },
};

export const PADDLE_BREAKOUT_WIDE_MULTIPLIER = 1.6;
export const PADDLE_BREAKOUT_WIDE_DURATION = 8.0;

export const BALL_BREAKOUT_SPEED_INCREMENT = 0.02;

export const BALL_BREAKOUT_SLOW_FACTOR = 0.72;
export const BALL_BREAKOUT_SLOW_DURATION = 6.0;

export const PLAYER_LIVES = 3;

export const MAX_STAGES = 3;
export const MAX_BALLS = 3;

export const STAGE_NAMES: Record<number, string> = {
  1: "Outer Wall",
  2: "Inner Fortress",
  3: "Treasure Vault",
};

export const AIM_QUIET_SECONDS = 3;
export const AIM_MAX_BRICKS = 3;
export const AIM_MAX_TURN_DEGREES = 30;
export const AIM_BASE_TURN_DEGREES = 10;
export const AIM_TURN_PER_QUIET_SECOND = 3;
