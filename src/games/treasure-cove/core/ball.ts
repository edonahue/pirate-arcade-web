import type { Chance } from "../../cannonball-clash/core/chance";
import {
  BALL_BREAKOUT_SLOW_FACTOR,
  BALL_BREAKOUT_SPEED_INCREMENT,
  FIELDS,
  type FieldConfig,
} from "./constants";

export type Rect = {
  left: number;
  top: number;
  right: number;
  bottom: number;
};

export function trunc(value: number): number {
  return Math.trunc(value);
}

export function colliderect(a: Rect, b: Rect): boolean {
  return (
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  );
}

export class Ball {
  x = 0;
  y = 0;
  px = 0;
  py = 0;
  vx = 0;
  vy = 0;
  speed = 0;
  underlyingSpeed: number;
  slowMult = 1;
  radius: number;
  launched = false;
  readonly field: FieldConfig;

  constructor(
    field: FieldConfig = FIELDS.wide,
    radius: number = field.ballSize,
  ) {
    this.field = field;
    this.radius = radius;
    this.underlyingSpeed = field.ballSpeed;
  }

  get slowActive(): boolean {
    return this.slowMult < 1;
  }

  rect(): Rect {
    const left = trunc(this.x - this.radius);
    const top = trunc(this.y - this.radius);
    const width = this.radius * 2;
    const height = this.radius * 2;
    return { left, top, right: left + width, bottom: top + height };
  }

  reset(): void {
    this.x = this.field.width / 2;
    this.y = this.field.height - this.field.paddleMargin - this.radius - 1;
    this.px = this.x;
    this.py = this.y;
    this.vx = 0;
    this.vy = 0;
    this.speed = 0;
    this.underlyingSpeed = this.field.ballSpeed;
    this.slowMult = 1;
    this.launched = false;
  }

  launch(chance: Chance): void {
    this.slowMult = 1;
    this.speed = this.underlyingSpeed * this.slowMult;
    // Angle relative to straight up (90°), range 30°–150°
    const angle = chance.uniform(-60, 60) + 90;
    this.vx = Math.cos(angle * (Math.PI / 180)) * this.speed;
    this.vy = -Math.sin(angle * (Math.PI / 180)) * this.speed;
    if (Math.abs(this.vy) < this.speed * 0.15) {
      this.vy = -this.speed * 0.15;
      const norm = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
      if (norm > 0) {
        this.vx = (this.vx / norm) * this.speed;
        this.vy = (this.vy / norm) * this.speed;
      }
    }
    this.launched = true;
  }

  setSlow(active: boolean): void {
    if (active) {
      this.slowMult = BALL_BREAKOUT_SLOW_FACTOR;
    } else {
      this.slowMult = 1;
    }
    this.speed = this.underlyingSpeed * this.slowMult;
    const norm = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
    if (norm > 0) {
      this.vx = (this.vx / norm) * this.speed;
      this.vy = (this.vy / norm) * this.speed;
    }
  }

  bumpSpeed(): void {
    this.underlyingSpeed = Math.min(
      this.underlyingSpeed * (1 + BALL_BREAKOUT_SPEED_INCREMENT),
      this.field.ballMaxSpeed,
    );
    this.speed = this.underlyingSpeed * this.slowMult;
    const norm = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
    if (norm > 0) {
      this.vx = (this.vx / norm) * this.speed;
      this.vy = (this.vy / norm) * this.speed;
    }
  }

  update(dt: number): void {
    this.px = this.x;
    this.py = this.y;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
  }

  ensureMinVy(): void {
    const minAbsVy = this.speed * 0.15;
    if (Math.abs(this.vy) < minAbsVy) {
      this.vy = minAbsVy * (this.vy >= 0 ? 1 : -1);
      const norm = Math.sqrt(this.vx * this.vx + this.vy * this.vy);
      if (norm > 0) {
        this.vx = (this.vx / norm) * this.speed;
        this.vy = (this.vy / norm) * this.speed;
      }
    }
  }
}
