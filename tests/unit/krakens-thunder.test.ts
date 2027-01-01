import { describe, expect, it } from "vitest";
import { createThunder } from "../../src/games/krakens-wake/thunder";

function close(actual: number, expected: number): void {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(1e-9);
}

describe("kraken's wake thunder", () => {
  it("stays silent while the sky is dark", () => {
    const thunder = createThunder(() => 0);
    expect(thunder.hear(0)).toBeNull();
    expect(thunder.hear(0.2)).toBeNull();
    expect(thunder.hear(0.49)).toBeNull();
  });

  it("answers once when the flash rises, then waits for the next rise", () => {
    const thunder = createThunder(() => 0);
    expect(thunder.hear(0.2)).toBeNull();
    expect(thunder.hear(1)).not.toBeNull();
    expect(thunder.hear(1)).toBeNull();
    expect(thunder.hear(0.9)).toBeNull();
    expect(thunder.hear(0.7)).toBeNull();
    expect(thunder.hear(0.4)).toBeNull();
    expect(thunder.hear(0.1)).toBeNull();
    expect(thunder.hear(0.6)).not.toBeNull();
  });

  it("near lightning has the shortest delay and loudest rumble", () => {
    const near = createThunder(() => 0);
    const nearAnswer = near.hear(1);
    expect(nearAnswer).not.toBeNull();
    close(nearAnswer!.after, 0.7);
    close(nearAnswer!.volume, 0.9);

    const far = createThunder(() => 1);
    const farAnswer = far.hear(1);
    expect(farAnswer).not.toBeNull();
    close(farAnswer!.after, 2.4);
    close(farAnswer!.volume, 0.5);
  });

  it("treats a brightness that is not a finite number as dark", () => {
    const thunder = createThunder(() => 0);
    expect(thunder.hear(NaN)).toBeNull();
    expect(thunder.hear(1)).not.toBeNull();
    expect(thunder.hear(NaN)).toBeNull();
    expect(thunder.hear(Infinity)).toBeNull();
  });

  it("answers again after reset() in the middle of a flash", () => {
    const thunder = createThunder(() => 0);
    expect(thunder.hear(1)).not.toBeNull();
    expect(thunder.hear(1)).toBeNull();
    thunder.reset();
    expect(thunder.hear(1)).not.toBeNull();
  });
});
