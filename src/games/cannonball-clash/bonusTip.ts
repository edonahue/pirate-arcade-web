export function tipFor(
  kind: "compass" | "powder" | null,
  told: Record<string, number>,
): string | null {
  if (kind === null) return null;
  const count = told[kind];
  if ((count ?? 0) >= 2) return null;
  if (kind === "compass") return "Compass: a bigger ship";
  return "Cursed powder: shrinks the enemy";
}
