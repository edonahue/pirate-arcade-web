export type Tip = "gold" | "wake" | "bump" | "gust" | "mark";

export interface Facts {
  goldAhead: number | null;
  drafting: boolean;
  beside: boolean;
  inGust: boolean;
  locked: boolean;
}

export const TIPS: Record<Tip, string> = {
  gold: "Gold flags ahead: a narrow gap, then extra speed. The balls lead the way.",
  wake: "You sail in his wake: your wind fills up twice as fast.",
  bump: "Side by side: bump him, and he loses wind.",
  gust: "Pale lanes are gusts: full sail costs half.",
  mark: "Out of wind. Full sail works again at the mark.",
};

const ORDER: readonly Tip[] = ["gold", "wake", "bump", "gust", "mark"];

export function nextTip(facts: Facts, known: ReadonlySet<Tip>): Tip | null {
  if (facts.locked && !known.has("mark")) return "mark";
  if (facts.inGust && !known.has("gust")) return "gust";
  if (facts.beside && !known.has("bump")) return "bump";
  if (facts.drafting && !known.has("wake")) return "wake";
  if (
    facts.goldAhead !== null &&
    facts.goldAhead >= 20 &&
    facts.goldAhead <= 90 &&
    !known.has("gold")
  ) {
    return "gold";
  }
  return null;
}

export function readTips(saved: string | null): Set<Tip> {
  const parts = new Set((saved ?? "").split(","));
  const known = new Set<Tip>();
  for (const tip of ORDER) {
    if (parts.has(tip)) known.add(tip);
  }
  return known;
}

export function writeTips(known: ReadonlySet<Tip>): string {
  return ORDER.filter((tip) => known.has(tip)).join(",");
}
