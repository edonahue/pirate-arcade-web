// Kraken's Wake: the match shell.
//
// Supports "ship", "barrels" and "kraken". Barrels, treasures, score, the
// real flash timer and the Kraken boss live here; full-wave transitions
// and ship damage come later. `chance` is reused from Cannonball Clash.
//
// The random stream is part of the rules: construction consumes the first
// barrel spawn before begin() consumes the second, just like the old
// Gameplay constructor followed by reset().

import type { Chance } from "../../cannonball-clash/core/chance";
import {
  createBarrel,
  splitBarrel,
  updateBarrel,
  barrelPoints,
  barrelRect,
  centeredRect,
  rectsOverlap,
  type Barrel,
  type Rect,
} from "./barrel";
import {
  createShipWorld,
  stepShipWorld,
  type Ship,
  type ShipInput,
} from "./ship";
import {
  beginEntry,
  bossRect,
  createKrakenBoss,
  farthestAnchor,
  hitByCannonball,
  hpForWave,
  isBossWave,
  krakenDangerous,
  krakenVulnerable,
  updateKrakenBoss,
  type KrakenBoss,
} from "./kraken";
import {
  ASTEROID_INITIAL_COUNT,
  BARREL_SAFE_RADIUS,
  BARREL_SPAWN_TRIES,
  CANNONBALL_RADIUS,
  halfWidth,
  KRAKEN_HIT_SCORE,
  KRAKEN_KILL_SCORE,
  KRAKEN_SPAWN_Y,
  SEAS,
  SHIP_LIVES,
  TREASURE_CHANCE,
  TREASURE_LIFETIME,
  TREASURE_POINTS,
  WAVE_TRANSITION_DURATION,
  type Sea,
  type SeaName,
} from "./constants";

export type Mode = "ship" | "barrels" | "kraken" | "full";

export interface CannonballRecord {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

export interface ShipRecord {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  invulnerable: number;
  alive: boolean;
}

export interface TransitionRecord {
  kind: string;
  time: number;
}

export interface BarrelRecord {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  spin: number;
  rotation: number;
  alive: boolean;
}

export interface TreasureRecord {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  bobOffset: number;
  collected: boolean;
}

export interface MatchState {
  readonly mode: Mode;
  readonly sea: Sea;
  readonly ship: ShipRecord;
  readonly cooldown: number;
  readonly score: number;
  readonly lives: number;
  readonly wave: number;
  readonly transition: TransitionRecord | null;
  readonly flash: number;
  readonly cannonballs: readonly CannonballRecord[];
  readonly barrels: readonly BarrelRecord[];
  readonly treasures: readonly TreasureRecord[];
  readonly boss: KrakenBoss | null;
}

export type MatchEvent =
  | { type: "fire"; x: number; y: number; angle: number }
  | { type: "barrel"; x: number; y: number; radius: number; points: number }
  | { type: "split"; x: number; y: number; radius: number }
  | { type: "treasure"; x: number; y: number; points: number }
  | { type: "ship-hit"; x: number; y: number }
  | { type: "kraken-hit"; x: number; y: number }
  | { type: "kraken-sunk"; x: number; y: number }
  | { type: "splash"; x: number; y: number }
  | { type: "wave"; wave: number; kraken: boolean };

// One frame of the old game's recording, in the same order as
// scripts/port-referee/krakens-wake.py (seen()).
export type BossSnapshot = [
  number,
  number,
  number,
  number,
  string,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

export type Snapshot = [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number[][],
  number[][],
  number[][],
  BossSnapshot | null,
];

export interface Match {
  begin(): void;
  step(dt: number, input: ShipInput): MatchEvent[];
  readonly state: MatchState;
  snapshot(): Snapshot;
}

interface Treasure {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  bobOffset: number;
  collected: boolean;
}

const SPAWN_FALLBACK_SLOTS: readonly (readonly [number, number])[] = [
  [200, 200],
  [1400, 200],
  [200, 700],
  [1400, 700],
];

function createTreasure(chance: Chance, x: number, y: number): Treasure {
  const bobOffset = chance.uniform(0, Math.PI * 2);
  const vx = chance.uniform(-30, 30);
  const vy = chance.uniform(-30, 30);
  return {
    x,
    y,
    vx,
    vy,
    life: TREASURE_LIFETIME,
    bobOffset,
    collected: false,
  };
}

function updateTreasure(treasure: Treasure, dt: number, sea: Sea): void {
  treasure.bobOffset += dt * 2;
  treasure.x += treasure.vx * dt;
  treasure.y += treasure.vy * dt;
  treasure.life -= dt;
  if (!sea.shore) {
    return;
  }
  const r = sea.treasure;
  if (treasure.y < r) {
    treasure.y = r;
  } else if (treasure.y > sea.height - r) {
    treasure.y = sea.height - r;
  }
  const middle = sea.width / 2;
  const limit = Math.max(0, halfWidth(sea, treasure.y) - r);
  if (treasure.x < middle - limit) {
    treasure.x = middle - limit;
  } else if (treasure.x > middle + limit) {
    treasure.x = middle + limit;
  }
}

function treasureRect(treasure: Treasure, sea: Sea): Rect {
  return centeredRect(treasure.x, treasure.y, sea.treasure);
}

function shipRect(ship: Ship, sea: Sea): Rect {
  return centeredRect(ship.x, ship.y, sea.ship);
}

function cannonballRect(ball: CannonballRecord): Rect {
  return centeredRect(ball.x, ball.y, CANNONBALL_RADIUS);
}

export function createMatch(options: {
  chance: Chance;
  mode?: Mode;
  sea?: SeaName;
  start?: { wave?: number };
}): Match {
  const mode = options.mode ?? "full";
  const sea = SEAS[options.sea ?? "old"];
  const startWave = options.start?.wave;
  const transitionsEnabled = mode === "full";
  const shipDamageEnabled = mode === "full" || mode === "ship";
  const rng = options.chance;
  const lowReach = Math.max(0, halfWidth(sea, sea.height * 0.25) - 100) * 0.6;
  const highReach = Math.max(0, halfWidth(sea, sea.height * 0.75) - 100) * 0.6;
  const fallbackSlots: readonly (readonly [number, number])[] = sea.shore
    ? [
        [sea.width / 2 - lowReach, sea.height * 0.25],
        [sea.width / 2 + lowReach, sea.height * 0.25],
        [sea.width / 2 - highReach, sea.height * 0.75],
        [sea.width / 2 + highReach, sea.height * 0.75],
      ]
    : SPAWN_FALLBACK_SLOTS;
  let world = createShipWorld(sea);
  let transitionKind: "cleared" | "sunk" | null = null;
  let transitionTime = 0;
  let flash = 0;
  let score = 0;
  let lives = SHIP_LIVES;
  let wave = 0;
  let barrels: Barrel[] = [];
  let treasures: Treasure[] = [];
  let boss: KrakenBoss | null = null;
  let pendingWave: MatchEvent | null = null;

  function safeBarrelPos(): [number, number] {
    const sx = world.ship.x;
    const sy = world.ship.y;
    const middle = sea.width / 2;
    for (let i = 0; i < BARREL_SPAWN_TRIES; i += 1) {
      let x: number;
      let y: number;
      if (sea.shore) {
        y = rng.uniform(100, sea.height - 100);
        const reach = Math.max(0, halfWidth(sea, y) - 100);
        x = rng.uniform(middle - reach, middle + reach);
      } else {
        x = rng.uniform(100, sea.width - 100);
        y = rng.uniform(100, sea.height - 100);
      }
      if (Math.hypot(x - sx, y - sy) >= BARREL_SAFE_RADIUS) {
        return [x, y];
      }
    }
    let best = fallbackSlots[0];
    let bestD = -1;
    for (const slot of fallbackSlots) {
      const d = Math.hypot(slot[0] - sx, slot[1] - sy);
      if (d > bestD) {
        bestD = d;
        best = slot;
      }
    }
    return [best[0], best[1]];
  }

  function spawnBarrels(): void {
    barrels = [];
    const count = ASTEROID_INITIAL_COUNT + wave;
    for (let i = 0; i < count; i += 1) {
      const [x, y] = safeBarrelPos();
      barrels.push(createBarrel(rng, x, y, sea.barrels[0]));
    }
  }

  function hitBarrel(barrel: Barrel, events: MatchEvent[]): void {
    barrel.alive = false;
    const points = barrelPoints(barrel.radius, sea);
    score += points;

    // The old particle count is drawn before splitting and loot.
    rng.randint(8, 14);
    flash = 0.1;

    const children = splitBarrel(barrel, rng, sea);
    barrels.push(...children);
    events.push({
      type: "barrel",
      x: barrel.x,
      y: barrel.y,
      radius: barrel.radius,
      points,
    });
    if (children.length > 0) {
      events.push({
        type: "split",
        x: barrel.x,
        y: barrel.y,
        radius: barrel.radius,
      });
    }

    if (rng.random() < TREASURE_CHANCE) {
      treasures.push(createTreasure(rng, barrel.x, barrel.y));
    }
  }

  function spawnBossWave(): void {
    const hp = hpForWave(wave);
    boss = createKrakenBoss(sea.width / 2, KRAKEN_SPAWN_Y, hp);
    beginEntry(boss, world.ship.x, sea);
  }

  function beginTransition(kind: "cleared" | "sunk"): void {
    if (!transitionsEnabled) {
      return;
    }
    transitionKind = kind;
    transitionTime = WAVE_TRANSITION_DURATION;
  }

  function finishTransition(events: MatchEvent[]): void {
    const kind = transitionKind;
    transitionKind = null;
    if (kind === "cleared") {
      wave += 1;
      if (isBossWave(wave)) {
        spawnBossWave();
      } else {
        spawnBarrels();
      }
    } else if (kind === "sunk") {
      wave += 1;
      spawnBarrels();
    }
    events.push({
      type: "wave",
      wave: wave + 1,
      kraken: boss !== null,
    });
  }

  function defeatBoss(deadBoss: KrakenBoss, events: MatchEvent[]): void {
    const bx = deadBoss.x;
    const by = deadBoss.y;
    score += KRAKEN_KILL_SCORE;
    treasures.push(createTreasure(rng, bx, by));
    flash = 0.3;
    boss = null;
    events.push({ type: "kraken-sunk", x: bx, y: by });
    beginTransition("sunk");
  }

  function resetRound(): void {
    world = createShipWorld(sea);
    if (boss !== null && boss.alive) {
      boss.entryAnchor = farthestAnchor(sea.width / 2, sea.height / 2, sea);
      boss.phase = "positioning";
      boss.phaseT = 0;
    }
  }

  function hitShip(events: MatchEvent[]): boolean {
    events.push({ type: "ship-hit", x: world.ship.x, y: world.ship.y });
    lives -= 1;
    flash = 0.3;
    if (lives <= 0) {
      world.ship.alive = false;
      return true;
    }
    resetRound();
    return false;
  }

  // The old constructor spawns the first wave before reset() spawns the
  // second; keeping both draws here aligns the chance stream.
  spawnBarrels();

  function begin(): void {
    world = createShipWorld(sea);
    transitionKind = null;
    transitionTime = 0;
    flash = 0;
    score = 0;
    lives = SHIP_LIVES;
    wave = 0;
    treasures = [];
    boss = null;
    if (startWave !== undefined) {
      wave = Math.max(1, Math.floor(startWave)) - 1;
      if (isBossWave(wave)) {
        barrels = [];
        spawnBossWave();
      } else {
        spawnBarrels();
      }
    } else {
      spawnBarrels();
      if (mode === "ship") {
        barrels = [];
      } else if (mode === "kraken") {
        barrels = [];
        wave = 1;
        spawnBossWave();
      }
    }
    pendingWave = {
      type: "wave",
      wave: wave + 1,
      kraken: boss !== null,
    };
  }

  function step(dt: number, input: ShipInput): MatchEvent[] {
    const events: MatchEvent[] = [];
    if (pendingWave !== null) {
      events.push(pendingWave);
      pendingWave = null;
    }
    if (!world.ship.alive) {
      return events;
    }

    for (const event of stepShipWorld(world, dt, input, sea)) {
      if (event.type === "cannon_fire") {
        events.push({
          type: "fire",
          x: event.x,
          y: event.y,
          angle: event.angle,
        });
      } else if (event.type === "cannon_splash") {
        events.push({ type: "splash", x: event.x, y: event.y });
      }
    }

    for (const barrel of barrels) {
      updateBarrel(barrel, dt, sea);
    }

    if (boss !== null && world.ship.alive) {
      updateKrakenBoss(boss, dt, world.ship.x, world.ship.y, sea);
    }

    for (const treasure of treasures) {
      updateTreasure(treasure, dt, sea);
    }
    treasures = treasures.filter((treasure) => treasure.life > 0);

    cannonballLoop: for (const ball of world.cannonballs) {
      const ballRect = cannonballRect(ball);
      if (boss !== null && krakenVulnerable(boss)) {
        if (rectsOverlap(ballRect, bossRect(boss, sea.kraken))) {
          const dealt = hitByCannonball(boss, ball);
          if (dealt) {
            ball.hit = true;
            events.push({ type: "kraken-hit", x: ball.x, y: ball.y });
            score += KRAKEN_HIT_SCORE;
            if (!boss.alive) {
              defeatBoss(boss, events);
            }
          }
          break cannonballLoop;
        }
      }
      for (const barrel of barrels.slice()) {
        if (!barrel.alive) {
          continue;
        }
        if (rectsOverlap(ballRect, barrelRect(barrel))) {
          ball.life = -1;
          ball.hit = true;
          hitBarrel(barrel, events);
          break;
        }
      }
    }

    if (world.ship.alive && world.ship.invulnerable <= 0) {
      const shipBox = shipRect(world.ship, sea);
      if (
        shipDamageEnabled &&
        boss !== null &&
        krakenDangerous(boss) &&
        rectsOverlap(shipBox, bossRect(boss, sea.kraken))
      ) {
        if (hitShip(events)) {
          return events;
        }
      }
      for (const barrel of barrels) {
        if (!barrel.alive) {
          continue;
        }
        if (rectsOverlap(shipBox, barrelRect(barrel))) {
          if (shipDamageEnabled && hitShip(events)) {
            return events;
          }
          break;
        }
      }
    }

    if (world.ship.alive && world.ship.invulnerable <= 0) {
      const shipBox = shipRect(world.ship, sea);
      for (const treasure of treasures) {
        if (treasure.collected) {
          continue;
        }
        if (rectsOverlap(shipBox, treasureRect(treasure, sea))) {
          treasure.collected = true;
          score += TREASURE_POINTS;
          events.push({
            type: "treasure",
            x: treasure.x,
            y: treasure.y,
            points: TREASURE_POINTS,
          });
        }
      }
    }

    barrels = barrels.filter((barrel) => barrel.alive);

    if (transitionKind !== null) {
      transitionTime -= dt;
      if (transitionTime <= 0) {
        finishTransition(events);
      }
    } else if (transitionsEnabled && boss === null && barrels.length === 0) {
      beginTransition("cleared");
    }

    if (flash > 0) {
      flash -= dt;
    }

    return events;
  }

  function snapshot(): Snapshot {
    const ship = world.ship;
    return [
      ship.x,
      ship.y,
      ship.vx,
      ship.vy,
      ship.angle,
      ship.invulnerable,
      ship.alive ? 1 : 0,
      world.cooldown,
      score,
      lives,
      wave,
      transitionKind === null ? -1 : transitionKind === "cleared" ? 0 : 1,
      transitionTime,
      flash,
      world.cannonballs.map((ball) => [
        ball.x,
        ball.y,
        ball.vx,
        ball.vy,
        ball.life,
      ]),
      barrels.map((barrel) => [
        barrel.x,
        barrel.y,
        barrel.vx,
        barrel.vy,
        barrel.radius,
        barrel.rotation,
      ]),
      treasures.map((treasure) => [
        treasure.x,
        treasure.y,
        treasure.vx,
        treasure.vy,
        treasure.life,
        treasure.bobOffset,
        treasure.collected ? 1 : 0,
      ]),
      boss === null
        ? null
        : [
            boss.x,
            boss.y,
            boss.hp,
            boss.maxHp,
            boss.phase,
            boss.phaseT,
            boss.animT,
            boss.hitFlash,
            boss.lungeDx,
            boss.lungeDy,
            boss.vx,
            boss.vy,
            boss.alive ? 1 : 0,
          ],
    ];
  }

  return {
    begin,
    step,
    get state(): MatchState {
      return {
        mode,
        sea,
        ship: { ...world.ship },
        cooldown: world.cooldown,
        score,
        lives,
        wave,
        transition:
          transitionKind === null
            ? null
            : { kind: transitionKind, time: transitionTime },
        flash,
        cannonballs: world.cannonballs.map((ball) => ({
          x: ball.x,
          y: ball.y,
          vx: ball.vx,
          vy: ball.vy,
          life: ball.life,
        })),
        barrels: barrels.map((barrel) => ({
          x: barrel.x,
          y: barrel.y,
          vx: barrel.vx,
          vy: barrel.vy,
          radius: barrel.radius,
          spin: barrel.spin,
          rotation: barrel.rotation,
          alive: barrel.alive,
        })),
        treasures: treasures.map((treasure) => ({ ...treasure })),
        boss: boss === null ? null : { ...boss },
      };
    },
    snapshot,
  };
}
