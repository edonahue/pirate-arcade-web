import type { Chance } from "../../cannonball-clash/core/chance";
import { FIELDS, type FieldConfig } from "./constants";

export const PICKUP_LIFETIME = 8.0;
export const PICKUP_COLLECT_BONUS = 100;

export type PickupKind = "multiball" | "wide_paddle" | "slow_motion";

export const PICKUP_TYPES: readonly PickupKind[] = [
  "multiball",
  "wide_paddle",
  "slow_motion",
];

export class Pickup {
  x: number;
  y: number;
  pickupType: PickupKind;
  speed: number;
  timer: number;
  pulse: number;
  readonly field: FieldConfig;

  constructor(
    x: number,
    y: number,
    pickupType: PickupKind,
    chance: Chance,
    field: FieldConfig = FIELDS.wide,
  ) {
    this.field = field;
    this.x = x;
    this.y = y;
    this.pickupType = pickupType;
    this.speed = field.pickupFallSpeed;
    this.timer = PICKUP_LIFETIME;
    this.pulse = chance.uniform(0, Math.PI * 2);
  }

  rect(): { left: number; top: number; right: number; bottom: number } {
    const s = this.field.pickupSize;
    return {
      left: this.x - Math.floor(s / 2),
      top: this.y - Math.floor(s / 2),
      right: this.x - Math.floor(s / 2) + s,
      bottom: this.y - Math.floor(s / 2) + s,
    };
  }

  get expired(): boolean {
    return (
      this.timer <= 0 || this.y > this.field.height + this.field.pickupSize
    );
  }

  update(dt: number): void {
    this.pulse += dt * 5;
    this.y += this.speed * dt;
    this.timer -= dt;
  }
}
