export type Tip = "gold" | "wake" | "bump" | "gust" | "mark";

export interface Facts {
  goldAhead: number | null;
  drafting: boolean;
  beside: boolean;
  inGust: boolean;
  locked: boolean;
}

export const TIPS: Record<Tip, string> = {
  gold: "Follow the gold balls: extra speed",
  wake: "In his wake your wind fills up",
  bump: "Bump him: he loses wind",
  gust: "Gust: full sail costs half",
  mark: "Out of wind: wait for the mark",
};

const ORDER: readonly Tip[] = ["gold", "wake", "bump", "gust", "mark"];

export function nextTip(facts: Facts, known: ReadonlySet<Tip>): Tip | null {
  if (facts.locked && !known.has("mark")) return "mark";
  if (facts.inGust && !known.has("gust")) return "gust";
  if (facts.beside && !known.has("bump")) return "bump";
  if (facts.drafting && !known.has("wake")) return "wake";
  if (
    facts.goldAhead !== null &&
    facts.goldAhead >= 60 &&
    facts.goldAhead <= 140 &&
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
