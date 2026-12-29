export const WINDOW_WIDTH = 1600;
export const WINDOW_HEIGHT = 900;

export const PADDLE_WIDTH = 16;
export const PADDLE_HEIGHT = 100;
export const BOAT_LENGTH = 150;
export const PADDLE_SPEED = 700;
export const PADDLE_MARGIN = 40;
export const PADDLE_BIG_MULTIPLIER = 1.5;
export const PADDLE_BIG_DURATION = 8.0;

export const BALL_SIZE = 14;
export const BALL_SPEED_INITIAL = 650;
export const BALL_SPEED_INCREMENT = 0.05;
export const BALL_MAX_SPEED = 1200;

export const AI_DIFFICULTIES = {
  easy: { speed_factor: 0.4, offset_range: 50 },
  medium: { speed_factor: 0.6, offset_range: 30 },
  hard: { speed_factor: 0.85, offset_range: 10 },
} as const;

export type Difficulty = keyof typeof AI_DIFFICULTIES;

// How long the computer takes to react to the ball, in seconds.
// Hard reacts a bit faster so it wins more often than Medium.
export const AI_REACTION = 0.3;
export const AI_REACTION_HARD = 0.27;

export const WIN_SCORE = 11;
export const WIN_BY_TWO = true;

export const POWERUP_SPAWN_INTERVAL = 10.0;
export const POWERUP_SIZE = 28;
export const POWERUP_LIFETIME = 10.0;
export const POWERUP_FLOAT_SPEED = 60;
export const POWERUP_DRIFT_SPEED = 40;
export const POWERUP_SPAWN_MIN_X = 0.1;
export const POWERUP_SPAWN_MAX_X = 0.35;

export const BONUS_SIZE = 60;
export const BONUS_SPEED = 90;
export const BONUS_MIN_X = 0.3;
export const BONUS_MAX_X = 0.5;

export const RALLY_MILESTONES = [5, 10, 15, 20] as const;

export const CURSED_POWDER_SHRINK = 0.65;
export const CURSED_POWDER_DURATION = 7.0;
export const POWERUP_TYPE_LARGE_PADDLE = 0;
export const POWERUP_TYPE_CURSED_POWDER = 1;

export const POINT_PAUSE_DURATION = 0.7;
