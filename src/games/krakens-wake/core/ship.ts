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
  halfWidth,
  SEAS,
  SHIP_FRICTION,
  SHIP_INVULNERABLE_TIME,
  SHIP_MAX_SPEED,
  SHIP_ROTATION_SPEED,
  type Sea,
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
  heading?: number;
}

export interface Cannonball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  hit: boolean;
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

export type ShipEvent =
  | {
      type: "cannon_fire";
      x: number;
      y: number;
      angle: number;
    }
  | { type: "cannon_splash"; x: number; y: number };

function degreesToRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

function shortestAngle(delta: number): number {
  const wrapped = ((delta % 360) + 360) % 360;
  return wrapped > 180 ? wrapped - 360 : wrapped;
}

export function createShipWorld(sea: Sea = SEAS.old): ShipWorld {
  return {
    ship: {
      x: sea.start[0],
      y: sea.start[1],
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

function wrapShip(ship: Ship, sea: Sea): void {
  const margin = SHIP_WRAP_MARGIN;
  if (ship.x < -margin) {
    ship.x = sea.width + margin;
  } else if (ship.x > sea.width + margin) {
    ship.x = -margin;
  }
  if (ship.y < -margin) {
    ship.y = sea.height + margin;
  } else if (ship.y > sea.height + margin) {
    ship.y = -margin;
  }
}

function wrapCannonball(ball: Cannonball, sea: Sea): void {
  const margin = CANNONBALL_WRAP_MARGIN;
  if (ball.x < -margin) {
    ball.x = sea.width + margin;
  } else if (ball.x > sea.width + margin) {
    ball.x = -margin;
  }
  if (ball.y < -margin) {
    ball.y = sea.height + margin;
  } else if (ball.y > sea.height + margin) {
    ball.y = -margin;
  }
}

function clampShipToShore(ship: Ship, sea: Sea): void {
  const r = sea.ship;
  if (ship.y < r) {
    ship.y = r;
    ship.vy = 0;
  } else if (ship.y > sea.height - r) {
    ship.y = sea.height - r;
    ship.vy = 0;
  }
  const middle = sea.width / 2;
  const limit = Math.max(0, halfWidth(sea, ship.y) - r);
  if (ship.x < middle - limit) {
    ship.x = middle - limit;
    ship.vx = 0;
  } else if (ship.x > middle + limit) {
    ship.x = middle + limit;
    ship.vx = 0;
  }
}

function insideSea(x: number, y: number, sea: Sea): boolean {
  if (y < 0 || y > sea.height) {
    return false;
  }
  return Math.abs(x - sea.width / 2) <= halfWidth(sea, y);
}

export function stepShipWorld(
  world: ShipWorld,
  dt: number,
  input: ShipInput,
  sea: Sea = SEAS.old,
): ShipEvent[] {
  const events: ShipEvent[] = [];
  const ship = world.ship;

  if (ship.alive) {
    if (ship.invulnerable > 0) {
      ship.invulnerable -= dt;
    }

    if (input.heading !== undefined) {
      const delta = shortestAngle(input.heading - ship.angle);
      const maxTurn = SHIP_ROTATION_SPEED * dt;
      ship.angle += Math.max(-maxTurn, Math.min(maxTurn, delta));
    } else {
      if (input.left) {
        ship.angle -= SHIP_ROTATION_SPEED * dt;
      }
      if (input.right) {
        ship.angle += SHIP_ROTATION_SPEED * dt;
      }
    }

    if (input.thrust) {
      const rad = degreesToRadians(ship.angle - 90);
      ship.vx += Math.cos(rad) * sea.thrust * dt;
      ship.vy += Math.sin(rad) * sea.thrust * dt;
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
    if (sea.shore) {
      clampShipToShore(ship, sea);
    } else {
      wrapShip(ship, sea);
    }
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
      hit: false,
    });
    world.cooldown = CANNON_FIRE_RATE;
    events.push({ type: "cannon_fire", x, y, angle: ship.angle });
  }

  const survivors: Cannonball[] = [];
  for (const ball of world.cannonballs) {
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    ball.life -= dt;
    if (ball.hit) {
      continue;
    }
    if (sea.shore && !insideSea(ball.x, ball.y, sea)) {
      const y = Math.min(sea.height, Math.max(0, ball.y));
      const limit = halfWidth(sea, y);
      const middle = sea.width / 2;
      const x = Math.min(middle + limit, Math.max(middle - limit, ball.x));
      events.push({ type: "cannon_splash", x, y });
      ball.life = -1;
      continue;
    }
    if (!sea.shore) {
      wrapCannonball(ball, sea);
    }
    if (ball.life <= 0) {
      events.push({ type: "cannon_splash", x: ball.x, y: ball.y });
    } else {
      survivors.push(ball);
    }
  }
  world.cannonballs = survivors;

  return events;
}
