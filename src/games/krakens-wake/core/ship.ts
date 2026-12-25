// Kraken's Wake: the ship world.
//
// Pure rules: no drawing, sound, timers, browser access, or randomness.
// Numbers mirror scripts/pygbag-port/krakens-wake/games/asteroids/.
//
// Traps to keep in sync with the old game:
//   - rotation is in degrees; thrust and firing use radians(angle - 90)
//   - friction is SHIP_FRICTION ** (dt * 240), not a per-frame multiply
//   - speed is capped at SHIP_MAX_SPEED
//   - the ship wraps on its 110-pixel sprite size, cannonballs on 50 pixels;
//     wrapping is a teleport, not a clamp
//   - a cannonball is born 32 pixels along the ship's facing, wraps after
//     moving, and dies when life <= 0

import {
  CANNONBALL_LIFETIME,
  CANNONBALL_SPEED,
  CANNON_FIRE_RATE,
  SHIP_FRICTION,
  SHIP_INVULNERABLE_TIME,
  SHIP_MAX_SPEED,
  SHIP_ROTATION_SPEED,
  SHIP_THRUST,
  WINDOW_HEIGHT,
  WINDOW_WIDTH,
} from "./constants";

// The old _wrap margins are not in constants.py: the ship uses its
// 110-pixel sprite size and cannonballs use 50 pixels.
const SHIP_WRAP_MARGIN = 110;
const CANNONBALL_WRAP_MARGIN = 50;

// Cannonballs are born this far along the ship's facing.
const CANNON_SPAWN_OFFSET = 32;

export interface ShipInput {
  left: boolean;
  right: boolean;
  thrust: boolean;
  fire: boolean;
}

export interface Cannonball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

export interface Ship {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  invulnerable: number;
  alive: boolean;
}

export interface ShipWorld {
  ship: Ship;
  cooldown: number;
  cannonballs: Cannonball[];
}

export type ShipEvent = {
  type: "cannon_fire";
  x: number;
  y: number;
  angle: number;
};

function degreesToRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

export function createShipWorld(): ShipWorld {
  return {
    ship: {
      x: WINDOW_WIDTH / 2,
      y: WINDOW_HEIGHT / 2,
      vx: 0,
      vy: 0,
      angle: 0,
      invulnerable: SHIP_INVULNERABLE_TIME,
      alive: true,
    },
    cooldown: 0,
    cannonballs: [],
  };
}

function wrapShip(ship: Ship): void {
  const margin = SHIP_WRAP_MARGIN;
  if (ship.x < -margin) {
    ship.x = WINDOW_WIDTH + margin;
  } else if (ship.x > WINDOW_WIDTH + margin) {
    ship.x = -margin;
  }
  if (ship.y < -margin) {
    ship.y = WINDOW_HEIGHT + margin;
  } else if (ship.y > WINDOW_HEIGHT + margin) {
    ship.y = -margin;
  }
}

function wrapCannonball(ball: Cannonball): void {
  const margin = CANNONBALL_WRAP_MARGIN;
  if (ball.x < -margin) {
    ball.x = WINDOW_WIDTH + margin;
  } else if (ball.x > WINDOW_WIDTH + margin) {
    ball.x = -margin;
  }
  if (ball.y < -margin) {
    ball.y = WINDOW_HEIGHT + margin;
  } else if (ball.y > WINDOW_HEIGHT + margin) {
    ball.y = -margin;
  }
}

export function stepShipWorld(
  world: ShipWorld,
  dt: number,
  input: ShipInput,
): ShipEvent[] {
  const events: ShipEvent[] = [];
  const ship = world.ship;

  if (ship.alive) {
    if (ship.invulnerable > 0) {
      ship.invulnerable -= dt;
    }

    if (input.left) {
      ship.angle -= SHIP_ROTATION_SPEED * dt;
    }
    if (input.right) {
      ship.angle += SHIP_ROTATION_SPEED * dt;
    }

    if (input.thrust) {
      const rad = degreesToRadians(ship.angle - 90);
      ship.vx += Math.cos(rad) * SHIP_THRUST * dt;
      ship.vy += Math.sin(rad) * SHIP_THRUST * dt;
    }

    const decay = SHIP_FRICTION ** (dt * 240);
    ship.vx *= decay;
    ship.vy *= decay;

    const speed = (ship.vx ** 2 + ship.vy ** 2) ** 0.5;
    if (speed > SHIP_MAX_SPEED) {
      const scale = SHIP_MAX_SPEED / speed;
      ship.vx *= scale;
      ship.vy *= scale;
    }

    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    wrapShip(ship);
  }

  world.cooldown = Math.max(0, world.cooldown - dt);

  if (input.fire && world.cooldown <= 0 && ship.alive) {
    const rad = degreesToRadians(ship.angle - 90);
    const x = ship.x + Math.cos(rad) * CANNON_SPAWN_OFFSET;
    const y = ship.y + Math.sin(rad) * CANNON_SPAWN_OFFSET;
    world.cannonballs.push({
      x,
      y,
      vx: Math.cos(rad) * CANNONBALL_SPEED,
      vy: Math.sin(rad) * CANNONBALL_SPEED,
      life: CANNONBALL_LIFETIME,
    });
    world.cooldown = CANNON_FIRE_RATE;
    events.push({ type: "cannon_fire", x, y, angle: ship.angle });
  }

  for (const ball of world.cannonballs) {
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.life -= dt;
    wrapCannonball(ball);
  }

  world.cannonballs = world.cannonballs.filter((ball) => ball.life > 0);

  return events;
}
