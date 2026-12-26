import { WIN_SCORE } from "../core/constants";

export function leftToWin(mine: number, theirs: number): number {
  return Math.max(0, Math.max(WIN_SCORE, theirs + 2) - mine);
}
