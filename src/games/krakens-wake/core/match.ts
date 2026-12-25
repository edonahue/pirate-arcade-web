// Kraken's Wake: the match shell.
//
// Only "ship" works in this step: no barrels ever, no transitions.
// Later steps add barrels, waves, treasures, and the Kraken.
// `chance` is reused from Cannonball Clash; this step does not draw from it.

import type { Chance } from "../../cannonball-clash/core/chance";
import {
  createShipWorld,
  stepShipWorld,
  type ShipEvent,
  type ShipInput,
} from "./ship";
import { SHIP_LIVES } from "./constants";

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
  readonly barrels: readonly never[];
  readonly treasures: readonly never[];
  readonly boss: null;
}

export type MatchEvent = ShipEvent;

// One frame of the old game's recording, in the same order as
// scripts/port-referee/krakens-wake.py (seen()).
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
  null,
];

export interface Match {
  begin(): void;
  step(dt: number, input: ShipInput): MatchEvent[];
  readonly state: MatchState;
  snapshot(): Snapshot;
}

function transitionKindCode(transition: TransitionRecord | null): number {
  if (transition === null) {
    return -1;
  }
  return transition.kind === "cleared" ? 0 : 1;
}

export function createMatch(options: { chance: Chance; mode?: Mode }): Match {
  const mode = options.mode ?? "full";
  let world = createShipWorld();
  let transition: TransitionRecord | null = null;
  let flash = 0;
  let score = 0;
  let lives = SHIP_LIVES;
  let wave = 0;

  function begin(): void {
    world = createShipWorld();
    transition = null;
    flash = 0;
    score = 0;
    lives = SHIP_LIVES;
    wave = 0;
  }

  function step(dt: number, input: ShipInput): MatchEvent[] {
    return stepShipWorld(world, dt, input);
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
      transitionKindCode(transition),
      transition === null ? 0 : transition.time,
      flash,
      world.cannonballs.map((ball) => [
        ball.x,
        ball.y,
        ball.vx,
        ball.vy,
        ball.life,
      ]),
      [],
      [],
      null,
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
          transition === null
            ? null
            : { kind: transition.kind, time: transition.time },
        flash,
        cannonballs: world.cannonballs.map((ball) => ({ ...ball })),
        barrels: [],
        treasures: [],
        boss: null,
      };
    },
    snapshot,
  };
}
