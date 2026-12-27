import { FIELDS, type FieldConfig } from "./constants";
import type { Rect } from "./ball";

export const BRICK_ROWS = 8;
export const BRICK_COLS = 10;

export const BRICK_POINTS_BASE = 10;

export const BRICK_STANDARD = 0;
export const BRICK_REINFORCED = 1;
export const BRICK_POWDER_KEG = 2;
export const BRICK_TREASURE = 3;
export const BRICK_EMPTY = -1;

export type BrickKind = 0 | 1 | 2 | 3;
export type BrickKindName =
  "standard" | "reinforced" | "powder_keg" | "treasure";

export const REINFORCED_HEALTH = 2;
export const REINFORCED_POINTS_MULTIPLIER = 3;
export const POWDER_KEG_POINTS = 25;
export const POWDER_KEG_CHAIN_MAX = 20;
export const TREASURE_BRICK_POINTS = 50;

export const STAGE_LAYOUTS: Record<number, number[][]> = {
  1: [
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, -1, -1, -1, -1, 0, 0, 0],
    [0, 0, -1, -1, -1, -1, -1, -1, 0, 0],
    [0, -1, -1, -1, 3, -1, -1, -1, -1, 0],
    [0, -1, -1, -1, -1, -1, -1, -1, -1, 0],
    [0, 0, -1, -1, -1, -1, -1, -1, 0, 0],
    [0, 0, 0, 0, 2, 2, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  ],
  2: [
    [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    [1, 0, 0, -1, -1, -1, -1, 0, 0, 1],
    [0, 0, 3, -1, -1, -1, -1, 3, 0, 0],
    [0, -1, -1, -1, 2, -1, -1, -1, -1, 0],
    [0, -1, -1, -1, -1, -1, -1, -1, -1, 0],
    [0, 0, 2, -1, -1, -1, -1, 2, 0, 0],
    [0, 0, 0, 0, 3, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  ],
  3: [
    [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 1, 1, 1, 1],
    [1, 1, 3, 1, 1, 1, 3, 1, 1, 1],
    [1, 1, 1, 2, 1, 2, 1, 1, 1, 1],
    [0, 0, 0, 0, 3, 0, 0, 0, 0, 0],
    [0, 2, 0, 0, 0, 0, 0, 2, 0, 0],
    [0, 0, 0, 3, 0, 3, 0, 0, 0, 0],
    [0, 0, 0, 0, 2, 0, 0, 0, 0, 0],
  ],
};

const LEGEND: Record<number, number> = {
  [-1]: BRICK_EMPTY,
  0: BRICK_STANDARD,
  1: BRICK_REINFORCED,
  2: BRICK_POWDER_KEG,
  3: BRICK_TREASURE,
};

export function kindName(kind: BrickKind): BrickKindName {
  if (kind === BRICK_REINFORCED) return "reinforced";
  if (kind === BRICK_POWDER_KEG) return "powder_keg";
  if (kind === BRICK_TREASURE) return "treasure";
  return "standard";
}

export class Brick {
  col: number;
  row: number;
  brickType: BrickKind;
  health: number;
  maxHealth: number;
  x: number;
  y: number;
  width: number;
  height: number;

  constructor(
    col: number,
    row: number,
    brickType: BrickKind,
    field: FieldConfig = FIELDS.wide,
  ) {
    this.col = col;
    this.row = row;
    this.brickType = brickType;
    if (brickType === BRICK_REINFORCED) {
      this.maxHealth = REINFORCED_HEALTH;
    } else {
      this.maxHealth = 1;
    }
    this.health = this.maxHealth;
    this.x = field.brickLeft + col * (field.brickWidth + field.brickPadding);
    this.y = field.brickTop + row * (field.brickHeight + field.brickPadding);
    this.width = field.brickWidth;
    this.height = field.brickHeight;
  }

  get alive(): boolean {
    return this.health > 0;
  }

  get points(): number {
    let base = (this.row + 1) * BRICK_POINTS_BASE;
    if (this.brickType === BRICK_REINFORCED) {
      base *= REINFORCED_POINTS_MULTIPLIER;
    } else if (this.brickType === BRICK_POWDER_KEG) {
      base = POWDER_KEG_POINTS;
    } else if (this.brickType === BRICK_TREASURE) {
      base = TREASURE_BRICK_POINTS;
    }
    return base;
  }

  hit(): void {
    this.health -= 1;
  }

  rect(): Rect {
    return {
      left: this.x,
      top: this.y,
      right: this.x + this.width,
      bottom: this.y + this.height,
    };
  }

  midX(): number {
    return this.x + Math.floor(this.width / 2);
  }

  midY(): number {
    return this.y + Math.floor(this.height / 2);
  }
}

export function buildBricks(
  stage: number,
  field: FieldConfig = FIELDS.wide,
): Brick[] {
  const bricks: Brick[] = [];
  const layout = STAGE_LAYOUTS[stage] ?? STAGE_LAYOUTS[1];
  for (let row = 0; row < BRICK_ROWS; row++) {
    if (row >= layout.length) {
      break;
    }
    for (let col = 0; col < BRICK_COLS; col++) {
      if (col >= layout[row].length) {
        break;
      }
      const cell = layout[row][col];
      const brickType = LEGEND[cell] ?? BRICK_EMPTY;
      if (brickType === BRICK_EMPTY) {
        continue;
      }
      bricks.push(new Brick(col, row, brickType as BrickKind, field));
    }
  }
  return bricks;
}
