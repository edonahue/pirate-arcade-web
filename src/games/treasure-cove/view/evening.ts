function clamp01(value: number): number {
  if (Number.isNaN(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}

export function eveningOf(
  stage: number,
  left: number,
  total: number,
  stages: number,
): number {
  if (!Number.isFinite(stage) || !Number.isFinite(stages) || stages <= 0) {
    return clamp01((stage - 1) / stages);
  }
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(left)) {
    return clamp01((stage - 1) / stages);
  }
  return clamp01((stage - 1 + (1 - left / total)) / stages);
}

export function createEvening(): {
  update(target: number, dt: number): number;
  reset(): void;
  readonly value: number;
} {
  let value = 0;

  function update(target: number, dt: number): number {
    if (!Number.isFinite(target)) {
      return value;
    }
    const clampedTarget = clamp01(target);
    if (value - clampedTarget > 0.3) {
      value = clampedTarget;
      return value;
    }
    const safeDt = !Number.isFinite(dt) || dt < 0 ? 0 : dt > 0.1 ? 0.1 : dt;
    value += (clampedTarget - value) * (1 - Math.exp(-safeDt / 2.5));
    value = clamp01(value);
    return value;
  }

  function reset(): void {
    value = 0;
  }

  return {
    update,
    reset,
    get value(): number {
      return value;
    },
  };
}
