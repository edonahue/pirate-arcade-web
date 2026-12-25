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
  KRAKEN_HIT_SCORE,
  KRAKEN_KILL_SCORE,
  KRAKEN_SPAWN_Y,
  SHIP_LIVES,
  SHIP_RADIUS,
  TREASURE_CHANCE,
  TREASURE_LIFETIME,
  TREASURE_POINTS,
  TREASURE_RADIUS,
  WAVE_TRANSITION_DURATION,
  WINDOW_HEIGHT,
  WINDOW_WIDTH,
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
  | { type: "treasure"; x: number; y: number; points: number };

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

function updateTreasure(treasure: Treasure, dt: number): void {
  treasure.bobOffset += dt * 2;
  treasure.x += treasure.vx * dt;
  treasure.y += treasure.vy * dt;
  treasure.life -= dt;
}

function treasureRect(treasure: Treasure): Rect {
  return centeredRect(treasure.x, treasure.y, TREASURE_RADIUS);
}

function shipRect(ship: Ship): Rect {
  return centeredRect(ship.x, ship.y, SHIP_RADIUS);
}

function cannonballRect(ball: CannonballRecord): Rect {
  return centeredRect(ball.x, ball.y, CANNONBALL_RADIUS);
}

export function createMatch(options: { chance: Chance; mode?: Mode }): Match {
  const mode = options.mode ?? "full";
  const transitionsEnabled = mode === "full";
  const shipDamageEnabled = mode === "full" || mode === "ship";
  const rng = options.chance;
  let world = createShipWorld();
  let transitionKind: "cleared" | "sunk" | null = null;
  let transitionTime = 0;
  let flash = 0;
  let score = 0;
  let lives = SHIP_LIVES;
  let wave = 0;
  let barrels: Barrel[] = [];
  let treasures: Treasure[] = [];
  let boss: KrakenBoss | null = null;

  function safeBarrelPos(): [number, number] {
    const sx = world.ship.x;
    const sy = world.ship.y;
    for (let i = 0; i < BARREL_SPAWN_TRIES; i += 1) {
      const x = rng.uniform(100, WINDOW_WIDTH - 100);
      const y = rng.uniform(100, WINDOW_HEIGHT - 100);
      if (Math.hypot(x - sx, y - sy) >= BARREL_SAFE_RADIUS) {
        return [x, y];
      }
    }
    let best = SPAWN_FALLBACK_SLOTS[0];
    let bestD = -1;
    for (const slot of SPAWN_FALLBACK_SLOTS) {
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
      barrels.push(createBarrel(rng, x, y));
    }
  }

  function hitBarrel(barrel: Barrel, events: MatchEvent[]): void {
    barrel.alive = false;
    const points = barrelPoints(barrel.radius);
    score += points;

    // The old particle count is drawn before splitting and loot.
    rng.randint(8, 14);
    flash = 0.1;

    const children = splitBarrel(barrel, rng);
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
    boss = createKrakenBoss(800, KRAKEN_SPAWN_Y, hp);
    beginEntry(boss, world.ship.x);
  }

  function beginTransition(kind: "cleared" | "sunk"): void {
    if (!transitionsEnabled) {
      return;
    }
    transitionKind = kind;
    transitionTime = WAVE_TRANSITION_DURATION;
  }

  function finishTransition(): void {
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
  }

  function defeatBoss(deadBoss: KrakenBoss): void {
    const bx = deadBoss.x;
    const by = deadBoss.y;
    score += KRAKEN_KILL_SCORE;
    treasures.push(createTreasure(rng, bx, by));
    flash = 0.3;
    boss = null;
    beginTransition("sunk");
  }

  function resetRound(): void {
    world = createShipWorld();
    if (boss !== null && boss.alive) {
      boss.entryAnchor = farthestAnchor(800, 450);
      boss.phase = "positioning";
      boss.phaseT = 0;
    }
  }

  function hitShip(): boolean {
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
    world = createShipWorld();
    transitionKind = null;
    transitionTime = 0;
    flash = 0;
    score = 0;
    lives = SHIP_LIVES;
    wave = 0;
    treasures = [];
    boss = null;
    spawnBarrels();
    if (mode === "ship") {
      barrels = [];
    } else if (mode === "kraken") {
      barrels = [];
      wave = 1;
      spawnBossWave();
    }
  }

  function step(dt: number, input: ShipInput): MatchEvent[] {
    const events: MatchEvent[] = [];
    if (!world.ship.alive) {
      return events;
    }

    for (const event of stepShipWorld(world, dt, input)) {
      if (event.type === "cannon_fire") {
        events.push({
          type: "fire",
          x: event.x,
          y: event.y,
          angle: event.angle,
        });
      }
    }

    for (const barrel of barrels) {
      updateBarrel(barrel, dt);
    }

    if (boss !== null && world.ship.alive) {
      updateKrakenBoss(boss, dt, world.ship.x, world.ship.y);
    }

    for (const treasure of treasures) {
      updateTreasure(treasure, dt);
    }
    treasures = treasures.filter((treasure) => treasure.life > 0);

    cannonballLoop: for (const ball of world.cannonballs) {
      const ballRect = cannonballRect(ball);
      if (boss !== null && krakenVulnerable(boss)) {
        if (rectsOverlap(ballRect, bossRect(boss))) {
          const dealt = hitByCannonball(boss, ball);
          if (dealt) {
            score += KRAKEN_HIT_SCORE;
            if (!boss.alive) {
              defeatBoss(boss);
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
          hitBarrel(barrel, events);
          break;
        }
      }
    }

    if (world.ship.alive && world.ship.invulnerable <= 0) {
      const shipBox = shipRect(world.ship);
      if (
        shipDamageEnabled &&
        boss !== null &&
        krakenDangerous(boss) &&
        rectsOverlap(shipBox, bossRect(boss))
      ) {
        if (hitShip()) {
          return events;
        }
      }
      for (const barrel of barrels) {
        if (!barrel.alive) {
          continue;
        }
        if (rectsOverlap(shipBox, barrelRect(barrel))) {
          if (shipDamageEnabled && hitShip()) {
            return events;
          }
          break;
        }
      }
    }

    if (world.ship.alive && world.ship.invulnerable <= 0) {
      const shipBox = shipRect(world.ship);
      for (const treasure of treasures) {
        if (treasure.collected) {
          continue;
        }
        if (rectsOverlap(shipBox, treasureRect(treasure))) {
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
        finishTransition();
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
        cannonballs: world.cannonballs.map((ball) => ({ ...ball })),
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
