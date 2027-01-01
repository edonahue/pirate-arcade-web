import { describe, expect, it } from "vitest";
import { tipFor } from "../../src/games/cannonball-clash/bonusTip";

describe("cannonball bonus tip", () => {
  it("returns the compass words", () => {
    expect(tipFor("compass", {})).toBe("Compass: a bigger ship");
  });

  it("returns the cursed powder words", () => {
    expect(tipFor("powder", {})).toBe("Cursed powder: shrinks the enemy");
  });

  it("returns null for null", () => {
    expect(tipFor(null, {})).toBeNull();
  });

  it("returns null from the third time on", () => {
    expect(tipFor("compass", { compass: 2 })).toBeNull();
    expect(tipFor("powder", { powder: 3 })).toBeNull();
  });

  it("a strange key in told does no harm", () => {
    expect(
      tipFor("compass", { powder: 2, weird: 99 } as Record<string, number>),
    ).toBe("Compass: a bigger ship");
  });
});
