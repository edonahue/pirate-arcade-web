import { describe, expect, it } from "vitest";
import { createVolley } from "../../src/games/krakens-wake/volley";

function close(actual: number, expected: number): void {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(1e-9);
}

describe("kraken's wake held cannon volley", () => {
  it("steps the first five shots of one volley down by 0.8 each", () => {
    const volley = createVolley();
    close(volley.shot(0), 0.36);
    close(volley.shot(0.4), 0.288);
    close(volley.shot(0.8), 0.2304);
    close(volley.shot(1.2), 0.18432);
    close(volley.shot(1.6), 0.147456);
  });

  it("only silence or the quiet floor, even after twenty shots", () => {
    const volley = createVolley();
    for (let i = 0; i < 20; i += 1) {
      const volume = volley.shot(i * 0.4);
      expect(volume === 0 || volume >= 0.11 - 1e-9).toBe(true);
      expect(Number.isFinite(volume)).toBe(true);
    }
  });

  it("walks through twelve shots and then a new volley after a pause", () => {
    const volley = createVolley();
    close(volley.shot(0), 0.36);
    close(volley.shot(0.4), 0.288);
    close(volley.shot(0.8), 0.2304);
    close(volley.shot(1.2), 0.18432);
    close(volley.shot(1.6), 0.147456);
    close(volley.shot(2.0), 0);
    close(volley.shot(2.4), 0.11);
    close(volley.shot(2.8), 0);
    close(volley.shot(3.2), 0.11);
    close(volley.shot(3.6), 0);
    close(volley.shot(4.0), 0.11);
    close(volley.shot(4.4), 0);
    close(volley.shot(5.4), 0.36);
  });

  it("a pause of one second begins again at the first volume", () => {
    const volley = createVolley();
    volley.shot(0);
    close(volley.shot(0.4), 0.288);
    close(volley.shot(1.4), 0.36);
    close(volley.shot(1.8), 0.288);
  });

  it("reset() begins again at the first volume", () => {
    const volley = createVolley();
    volley.shot(0);
    volley.shot(0.4);
    volley.reset();
    close(volley.shot(2), 0.36);
    close(volley.shot(2.4), 0.288);
  });

  it("a time that is not a finite number begins again", () => {
    const volley = createVolley();
    volley.shot(0);
    close(volley.shot(0.4), 0.288);
    expect(volley.shot(NaN)).toBe(0.36);
  });

  it("a time before the last shot begins again at the first volume", () => {
    const volley = createVolley();
    volley.shot(10);
    close(volley.shot(10.4), 0.288);
    expect(volley.shot(5)).toBe(0.36);
  });

  it("never throws and never returns NaN for a broken clock", () => {
    const volley = createVolley();
    const broken: unknown[] = [
      NaN,
      Infinity,
      -Infinity,
      undefined,
      null,
      "3",
      {},
      true,
    ];
    for (const now of broken) {
      const volume = volley.shot(now as number);
      expect(Number.isFinite(volume)).toBe(true);
      close(volume, 0.36);
    }
    close(volley.shot(1), 0.36);
  });
});
