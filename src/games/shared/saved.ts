const memory = new Map<string, string>();

function storage(): Storage | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage;
  } catch {
    return null;
  }
}

function read(key: string): string | null {
  const kept = memory.get(key);
  if (kept !== undefined) return kept;
  try {
    const value = storage()?.getItem(key);
    return typeof value === "string" ? value : null;
  } catch {
    return null;
  }
}

function write(key: string, value: string): void {
  try {
    const store = storage();
    if (store !== null) {
      store.setItem(key, value);
      memory.delete(key);
      return;
    }
  } catch {
    // Fall back to memory below.
  }
  memory.set(key, value);
}

export function savedNumber(key: string): number | null {
  const value = read(key);
  if (value === null || !/^[0-9]{1,9}$/.test(value)) return null;
  return Number(value);
}

export function savedText(key: string, pattern: RegExp): string | null {
  const value = read(key);
  if (value === null) return null;
  const whole = new RegExp(
    `^(?:${pattern.source})$`,
    pattern.flags.replace(/[gy]/g, ""),
  );
  return whole.test(value) ? value : null;
}

export function keepBest(key: string, value: number): boolean {
  if (
    !Number.isInteger(value) ||
    value <= 0 ||
    value > 999999999 ||
    value <= (savedNumber(key) ?? 0)
  ) {
    return false;
  }
  write(key, String(value));
  return true;
}

export function savedChoice<T extends string>(
  key: string,
  choices: readonly T[],
  fallback: T,
): T {
  const value = read(key);
  if (value !== null && (choices as readonly string[]).includes(value)) {
    return value as T;
  }
  return fallback;
}

export function keepChoice(key: string, value: string): void {
  write(key, value);
}
