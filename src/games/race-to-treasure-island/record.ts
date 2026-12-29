import { keepChoice, savedNumber } from "../shared/saved";

function key(level: number): string {
  return `pa-race-chase-best-${level}`;
}

export function bestTime(level: number): number | null {
  const value = savedNumber(key(level));
  if (value === null || value <= 0) {
    return null;
  }
  return value;
}

export function keepTime(level: number, tenths: number): boolean {
  if (!Number.isInteger(tenths) || tenths <= 0) {
    return false;
  }
  const best = bestTime(level);
  if (best !== null && tenths >= best) {
    return false;
  }
  keepChoice(key(level), String(tenths));
  return true;
}

export function timeWords(tenths: number): string {
  const totalSeconds = Math.floor(tenths / 10);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const tenth = tenths % 10;
  return `${minutes}:${String(seconds).padStart(2, "0")}.${tenth}`;
}
