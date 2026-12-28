import { keepBest, savedNumber } from "../shared/saved";

const OLD_KEY = "pa-kraken-scores";
const BEST_KEY = "pa-kraken-best";

function oldScore(): number {
  try {
    if (typeof localStorage === "undefined") {
      return 0;
    }
    const raw = localStorage.getItem(OLD_KEY);
    if (raw === null) {
      return 0;
    }
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed)
    ) {
      return 0;
    }
    const asteroids = (parsed as Record<string, unknown>).asteroids;
    if (
      typeof asteroids !== "object" ||
      asteroids === null ||
      Array.isArray(asteroids)
    ) {
      return 0;
    }
    const score = (asteroids as Record<string, unknown>).score;
    if (typeof score === "number" && Number.isInteger(score) && score > 0) {
      return score;
    }
    return 0;
  } catch {
    return 0;
  }
}

export function bestScore(): number {
  const saved = savedNumber(BEST_KEY) ?? 0;
  const legacy = oldScore();
  return saved > legacy ? saved : legacy;
}

export function keepScore(score: number): boolean {
  if (score > bestScore()) {
    return keepBest(BEST_KEY, score);
  }
  return false;
}
