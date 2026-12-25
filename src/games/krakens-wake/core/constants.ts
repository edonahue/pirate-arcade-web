// Kraken's Wake: Asteroids rule numbers.
//
// Ported from scripts/pygbag-port/krakens-wake/constants.py.
// Only the Asteroids values the rules need: field size, ship,
// cannonball, barrel, treasure, kraken, wave and timing values.
// Nothing from Pong, Breakout or Pirate Dominion, and no colour
// tables.

export const WINDOW_WIDTH = 1600;
export const WINDOW_HEIGHT = 900;

// Ship
export const SHIP_RADIUS = 18;
export const SHIP_THRUST = 600;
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
export const ASTEROID_LARGE_RADIUS = 45;
export const ASTEROID_MEDIUM_RADIUS = 28;
export const ASTEROID_SMALL_RADIUS = 16;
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
export const TREASURE_RADIUS = 14;
export const TREASURE_LIFETIME = 6.0;

// Kraken boss (display waves 2, 5, 8, ...)
export const KRAKEN_HP_BASE = 12;
export const KRAKEN_HP_PER_RECURRENCE = 2;
export const KRAKEN_HP_MAX = 20;
export const KRAKEN_MAW_RADIUS = 55;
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
export const KRAKEN_SPAWN_X_MAX = 1300;
export const KRAKEN_ANCHORS: readonly [number, number][] = [
  [350, 180],
  [800, 180],
  [1250, 180],
];
export const KRAKEN_ACTIVATION_SAFE_RADIUS = 280;
export const KRAKEN_POSITIONING_SPEED = 400;

// Wave lifecycle
export const WAVE_TRANSITION_DURATION = 1.6;
