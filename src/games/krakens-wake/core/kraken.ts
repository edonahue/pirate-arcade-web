// Kraken's Wake: the Kraken boss.
//
// Pure rules: no drawing, sound, timers, browser access, or randomness.
// Numbers mirror scripts/pygbag-port/krakens-wake/games/asteroids/kraken.py.
//
// Traps to keep in sync with the old game:
//   - entering ends on arrival or after 1.8 seconds
//   - the lunge direction is locked from the ship vector sampled before
//     tracking movement, with length 1 when that vector is zero
//   - lunge can hurt the ship but cannot be hit by cannonballs
//   - the maw rect uses the maw radius, not the tentacles

import { centeredRect, type Rect } from "./barrel";
import {
  halfWidth,
  KRAKEN_ACTIVATION_SAFE_RADIUS,
  KRAKEN_ENTER_DURATION,
  KRAKEN_HP_BASE,
  KRAKEN_HP_MAX,
  KRAKEN_HP_PER_RECURRENCE,
  KRAKEN_LUNGE_DURATION,
  KRAKEN_LUNGE_SPEED,
  KRAKEN_MAW_RADIUS,
  KRAKEN_POSITIONING_SPEED,
  KRAKEN_RECOVERY_DURATION,
  KRAKEN_SPAWN_X_MIN,
  KRAKEN_SPAWN_Y,
  KRAKEN_TELEGRAPH_DURATION,
  KRAKEN_TRACK_DURATION,
  KRAKEN_TRACK_SPEED,
  SEAS,
  type Sea,
} from "./constants";

const ENTER_SPEED = 260;

export type KrakenPhase =
  | "entering"
  | "positioning"
  | "tracking"
  | "telegraph"
  | "lunge"
  | "recovery"
  | "defeated";

export interface KrakenBoss {
  x: number;
  y: number;
  maxHp: number;
  hp: number;
  phase: KrakenPhase;
  phaseT: number;
  animT: number;
  hitFlash: number;
  lungeDx: number;
  lungeDy: number;
  vx: number;
  vy: number;
  alive: boolean;
  entryAnchor: [number, number];
}

const DAMAGING_PHASES: readonly KrakenPhase[] = [
  "tracking",
  "telegraph",
  "lunge",
  "recovery",
];

const VULNERABLE_PHASES: readonly KrakenPhase[] = [
  "tracking",
  "telegraph",
  "recovery",
];

export function hpForWave(wave: number): number {
  const recurrences = Math.max(0, Math.floor((wave - 1) / 3));
  return Math.min(
    KRAKEN_HP_BASE + recurrences * KRAKEN_HP_PER_RECURRENCE,
    KRAKEN_HP_MAX,
  );
}

export function isBossWave(wave: number): boolean {
  return wave % 3 === 1;
}

export function farthestAnchor(
  x: number,
  y: number,
  sea: Sea = SEAS.old,
): [number, number] {
  let best = sea.anchors[0];
  let bestD = -1;
  for (const anchor of sea.anchors) {
    const d = (anchor[0] - x) ** 2 + (anchor[1] - y) ** 2;
    if (d > bestD) {
      bestD = d;
      best = anchor;
    }
  }
  return [best[0], best[1]];
}

export function createKrakenBoss(
  x: number,
  y: number,
  hp?: number,
): KrakenBoss {
  const maxHp = hp ?? KRAKEN_HP_BASE;
  return {
    x,
    y,
    maxHp,
    hp: maxHp,
    phase: "entering",
    phaseT: 0,
    animT: 0,
    hitFlash: 0,
    lungeDx: 0,
    lungeDy: 0,
    vx: 0,
    vy: 0,
    alive: true,
    entryAnchor: [0, 0],
  };
}

export function beginEntry(
  boss: KrakenBoss,
  shipX: number,
  sea: Sea = SEAS.old,
): void {
  const x = Math.min(
    Math.max(shipX, KRAKEN_SPAWN_X_MIN),
    sea.width - KRAKEN_SPAWN_X_MIN,
  );
  boss.x = x;
  boss.y = KRAKEN_SPAWN_Y;
  boss.entryAnchor = farthestAnchor(x, sea.height / 2, sea);
  setPhase(boss, "entering");
}

export function bossRect(
  boss: KrakenBoss,
  radius: number = KRAKEN_MAW_RADIUS,
): Rect {
  return centeredRect(boss.x, boss.y, radius);
}

export function krakenVulnerable(boss: KrakenBoss): boolean {
  return boss.alive && VULNERABLE_PHASES.includes(boss.phase);
}

export function krakenDangerous(boss: KrakenBoss): boolean {
  return boss.alive && DAMAGING_PHASES.includes(boss.phase);
}

function setPhase(boss: KrakenBoss, phase: KrakenPhase): void {
  boss.phase = phase;
  boss.phaseT = 0;
}

function moveToward(
  boss: KrakenBoss,
  tx: number,
  ty: number,
  speed: number,
  dt: number,
): boolean {
  const dx = tx - boss.x;
  const dy = ty - boss.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-6) {
    return true;
  }
  const step = Math.min(dist, speed * dt);
  boss.x += (dx / dist) * step;
  boss.y += (dy / dist) * step;
  return step >= dist - 1e-6;
}

function shipDistance(boss: KrakenBoss, shipX: number, shipY: number): number {
  return Math.hypot(boss.x - shipX, boss.y - shipY);
}

function wrapBoss(boss: KrakenBoss, sea: Sea): void {
  const m = sea.kraken + 10;
  if (boss.x < -m) {
    boss.x = sea.width + m;
  } else if (boss.x > sea.width + m) {
    boss.x = -m;
  }
  if (boss.y < -m) {
    boss.y = sea.height + m;
  } else if (boss.y > sea.height + m) {
    boss.y = -m;
  }
}

function clampBossToShore(boss: KrakenBoss, sea: Sea): void {
  const r = sea.kraken;
  if (boss.y < r) {
    boss.y = r;
  } else if (boss.y > sea.height - r) {
    boss.y = sea.height - r;
  }
  const middle = sea.width / 2;
  const limit = Math.max(0, halfWidth(sea, boss.y) - r);
  if (boss.x < middle - limit) {
    boss.x = middle - limit;
  } else if (boss.x > middle + limit) {
    boss.x = middle + limit;
  }
}

export function updateKrakenBoss(
  boss: KrakenBoss,
  dt: number,
  shipX: number,
  shipY: number,
  sea: Sea = SEAS.old,
): void {
  if (!boss.alive) {
    return;
  }
  boss.animT += dt;
  boss.hitFlash = Math.max(0, boss.hitFlash - dt);
  boss.phaseT += dt;

  if (boss.phase === "entering") {
    const [ax, ay] = boss.entryAnchor;
    if (
      moveToward(boss, ax, ay, ENTER_SPEED, dt) ||
      boss.phaseT >= KRAKEN_ENTER_DURATION
    ) {
      setPhase(boss, "positioning");
    }
  } else if (boss.phase === "positioning") {
    const [ax, ay] = farthestAnchor(shipX, shipY, sea);
    moveToward(boss, ax, ay, KRAKEN_POSITIONING_SPEED, dt);
    if (shipDistance(boss, shipX, shipY) >= KRAKEN_ACTIVATION_SAFE_RADIUS) {
      setPhase(boss, "tracking");
    }
  } else if (boss.phase === "tracking") {
    const dx = shipX - boss.x;
    const dy = shipY - boss.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 1e-6) {
      boss.x += (dx / dist) * KRAKEN_TRACK_SPEED * dt;
      boss.y += (dy / dist) * KRAKEN_TRACK_SPEED * dt;
    }
    if (sea.shore) {
      clampBossToShore(boss, sea);
    } else {
      wrapBoss(boss, sea);
    }
    if (boss.phaseT >= KRAKEN_TRACK_DURATION) {
      boss.lungeDx = dx;
      boss.lungeDy = dy;
      const norm = Math.hypot(dx, dy) || 1;
      boss.lungeDx /= norm;
      boss.lungeDy /= norm;
      setPhase(boss, "telegraph");
    }
  } else if (boss.phase === "telegraph") {
    if (boss.phaseT >= KRAKEN_TELEGRAPH_DURATION) {
      setPhase(boss, "lunge");
    }
  } else if (boss.phase === "lunge") {
    boss.x += boss.lungeDx * KRAKEN_LUNGE_SPEED * dt;
    boss.y += boss.lungeDy * KRAKEN_LUNGE_SPEED * dt;
    if (sea.shore) {
      clampBossToShore(boss, sea);
    } else {
      wrapBoss(boss, sea);
    }
    if (boss.phaseT >= KRAKEN_LUNGE_DURATION) {
      boss.vx = 0;
      boss.vy = 0;
      setPhase(boss, "recovery");
    }
  } else if (boss.phase === "recovery") {
    if (boss.phaseT >= KRAKEN_RECOVERY_DURATION) {
      setPhase(boss, "tracking");
    }
  }
}

export function hitByCannonball(
  boss: KrakenBoss,
  cannonball: { life: number },
): number {
  if (!krakenVulnerable(boss)) {
    return 0;
  }
  cannonball.life = -1;
  boss.hp -= 1;
  boss.hitFlash = 0.12;
  if (boss.hp <= 0) {
    boss.alive = false;
    boss.phase = "defeated";
  }
  return 1;
}
