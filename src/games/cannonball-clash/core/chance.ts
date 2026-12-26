export type Chance = {
  random(): number;
  uniform(a: number, b: number): number;
  choice<T>(list: readonly T[]): T;
  randint(a: number, b: number): number;
};

export function chance(seed: number): Chance {
  let state = seed >>> 0;

  function random(): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), 1 | t) >>> 0;
    t = (((t + Math.imul(t ^ (t >>> 7), 61 | t)) >>> 0) ^ t) >>> 0;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  return {
    random,
    uniform: (a: number, b: number): number => a + (b - a) * random(),
    choice: <T>(list: readonly T[]): T =>
      list[Math.floor(random() * list.length)],
    randint: (a: number, b: number): number =>
      a + Math.floor(random() * (b - a + 1)),
  };
}
