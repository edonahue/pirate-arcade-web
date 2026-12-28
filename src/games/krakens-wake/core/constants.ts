// Kraken's Wake: Asteroids rule numbers.
//
// Ported from scripts/pygbag-port/krakens-wake/constants.py.
// Only the Asteroids values the rules need: field size, ship,
// cannonball, barrel, treasure, kraken, wave and timing values.
// Nothing from Pong, Breakout or Pirate Dominion, and no colour
// tables.

export type SeaName = "old" | "wide" | "tall";

export type Sea = {
  readonly name: SeaName;
  readonly width: number;
  readonly height: number;
  readonly near: number;
  readonly start: readonly [number, number];
  readonly ship: number;
  readonly thrust: number;
  readonly pace: number;
  readonly barrels: readonly [number, number, number];
  readonly treasure: number;
  readonly kraken: number;
  readonly anchors: readonly (readonly [number, number])[];
  readonly shore: boolean;
};

export const SEAS: Record<SeaName, Sea> = {
  old: {
    name: "old",
    width: 1600,
    height: 900,
    near: 1600,
    start: [800, 450],
    ship: 18,
    thrust: 600,
    pace: 1,
    barrels: [45, 28, 16],
    treasure: 14,
    kraken: 55,
    anchors: [
      [350, 180],
      [800, 180],
      [1250, 180],
    ],
    shore: false,
  },
  wide: {
    name: "wide",
    width: 2000,
    height: 1000,
    near: 1300,
    start: [1000, 700],
    ship: 26,
    thrust: 1000,
    pace: 0.75,
    barrels: [58, 40, 27],
    treasure: 28,
    kraken: 95,
    anchors: [
      [500, 200],
      [1000, 180],
      [1500, 200],
    ],
    shore: true,
  },
  tall: {
    name: "tall",
    width: 1200,
    height: 1200,
    near: 800,
    start: [600, 900],
    ship: 26,
    thrust: 1000,
    pace: 0.75,
    barrels: [62, 43, 29],
    treasure: 28,
    kraken: 95,
    anchors: [
      [250, 200],
      [600, 180],
      [950, 200],
    ],
    shore: true,
  },
};

export function halfWidth(sea: Sea, y: number): number {
  const t = Math.min(1, Math.max(0, y / sea.height));
  return (sea.width / 2) * (1 - t) + (sea.near / 2) * t;
}

export const WINDOW_WIDTH = SEAS.old.width;
export const WINDOW_HEIGHT = SEAS.old.height;

// Ship
export const SHIP_RADIUS = SEAS.old.ship;
export const SHIP_THRUST = SEAS.old.thrust;
export const SHIP_ROTATION_SPEED = 220;
export const SHIP_FRICTION = 0.985;
export const SHIP_MAX_SPEED = 500;
export const SHIP_INVULNERABLE_TIME = 2.0;
export const SHIP_LIVES = 3;

// Cannonball
export const CANNONBALL_SPEED = 700;
export const CANNONBALL_RADIUS = 4;
export const CANNONBALL_LIFETIME = 1.5;
export const CANNON_FIRE_RATE = 0.3;

// Barrel (the old asteroid sprites)
export const ASTEROID_INITIAL_COUNT = 4;
export const ASTEROID_LARGE_RADIUS = SEAS.old.barrels[0];
export const ASTEROID_MEDIUM_RADIUS = SEAS.old.barrels[1];
export const ASTEROID_SMALL_RADIUS = SEAS.old.barrels[2];
export const ASTEROID_SPEED_MIN = 60;
export const ASTEROID_SPEED_MAX = 180;
export const ASTEROID_SPLIT_SPEED = 120;
export const ASTEROID_SPIN_MIN = -60;
export const ASTEROID_SPIN_MAX = 60;
export const ASTEROID_POINTS_LARGE = 20;
export const ASTEROID_POINTS_MEDIUM = 50;
export const ASTEROID_POINTS_SMALL = 100;
export const BARREL_SPAWN_TRIES = 12;
export const BARREL_SAFE_RADIUS = 313;

// Treasure
export const TREASURE_CHANCE = 0.12;
export const TREASURE_POINTS = 200;
export const TREASURE_RADIUS = SEAS.old.treasure;
export const TREASURE_LIFETIME = 6.0;

// Kraken boss (display waves 2, 5, 8, ...)
export const KRAKEN_HP_BASE = 12;
export const KRAKEN_HP_PER_RECURRENCE = 2;
export const KRAKEN_HP_MAX = 20;
export const KRAKEN_MAW_RADIUS = SEAS.old.kraken;
export const KRAKEN_HIT_SCORE = 10;
export const KRAKEN_KILL_SCORE = 500;
export const KRAKEN_TRACK_SPEED = 40;
export const KRAKEN_TRACK_DURATION = 3.0;
export const KRAKEN_TELEGRAPH_DURATION = 0.8;
export const KRAKEN_LUNGE_SPEED = 600;
export const KRAKEN_LUNGE_DURATION = 0.5;
export const KRAKEN_RECOVERY_DURATION = 1.6;
export const KRAKEN_ENTER_DURATION = 1.8;
export const KRAKEN_SPAWN_Y = -70;
export const KRAKEN_SPAWN_X_MIN = 300;
export const KRAKEN_SPAWN_X_MAX = SEAS.old.width - KRAKEN_SPAWN_X_MIN;
export const KRAKEN_ANCHORS = SEAS.old.anchors;
export const KRAKEN_ACTIVATION_SAFE_RADIUS = 280;
export const KRAKEN_POSITIONING_SPEED = 400;

// Wave lifecycle
export const WAVE_TRANSITION_DURATION = 1.6;
