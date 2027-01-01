export function createThunder(chance: () => number = Math.random): {
  hear(flash: number): { after: number; volume: number } | null;
  reset(): void;
} {
  let last = 0;

  const hear = (flash: number): { after: number; volume: number } | null => {
    const brightness =
      typeof flash === "number" && Number.isFinite(flash) ? flash : 0;
    const lit = brightness >= 0.5;
    const was = last >= 0.5;
    last = brightness;
    if (!lit || was) {
      return null;
    }
    const after = 0.7 + 1.7 * chance();
    const volume = 0.9 - (0.4 * (after - 0.7)) / 1.7;
    return { after, volume };
  };

  const reset = (): void => {
    last = 0;
  };

  return { hear, reset };
}
