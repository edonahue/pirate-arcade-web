import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  nextTip,
  readTips,
  writeTips,
  TIPS,
  type Facts,
  type Tip,
} from "../../src/games/race-to-treasure-island/tips";
import { savedText } from "../../src/games/shared/saved";

const none: Facts = {
  goldAhead: null,
  drafting: false,
  beside: false,
  inGust: false,
  locked: false,
};

describe("race tips", () => {
  it("uses the short tip words", () => {
    expect(TIPS).toEqual({
      gold: "Follow the gold balls: extra speed",
      wake: "In his wake your wind fills up",
      bump: "Bump him: he loses wind",
      gust: "Gust: full sail costs half",
      mark: "Out of wind: wait for the mark",
    });
  });

  it("gives the tips in the order they matter", () => {
    const facts: Facts = {
      goldAhead: 60,
      drafting: true,
      beside: true,
      inGust: true,
      locked: true,
    };
    const known = new Set<Tip>();
    for (const tip of ["mark", "gust", "bump", "wake", "gold"] as const) {
      expect(nextTip(facts, known)).toBe(tip);
      known.add(tip);
    }
    expect(nextTip(facts, known)).toBeNull();
  });

  it("gives each tip only while it is unknown", () => {
    const cases: Array<[Tip, Facts]> = [
      ["mark", { ...none, locked: true }],
      ["gust", { ...none, inGust: true }],
      ["bump", { ...none, beside: true }],
      ["wake", { ...none, drafting: true }],
      ["gold", { ...none, goldAhead: 60 }],
    ];
    for (const [tip, facts] of cases) {
      expect(nextTip(facts, new Set())).toBe(tip);
      expect(nextTip(facts, new Set([tip]))).toBeNull();
    }
  });

  it("shows gold from 60 m up to 140 m ahead", () => {
    expect(nextTip({ ...none, goldAhead: 59 }, new Set())).toBeNull();
    expect(nextTip({ ...none, goldAhead: 60 }, new Set())).toBe("gold");
    expect(nextTip({ ...none, goldAhead: 140 }, new Set())).toBe("gold");
    expect(nextTip({ ...none, goldAhead: 141 }, new Set())).toBeNull();
  });

  it("gives no tip when nothing is happening", () => {
    expect(nextTip(none, new Set())).toBeNull();
  });

  it("reads and writes tips there and back", () => {
    expect(readTips(null)).toEqual(new Set());
    expect(readTips("")).toEqual(new Set());
    expect(readTips("gold,,x,wake")).toEqual(new Set(["gold", "wake"]));

    const all = new Set<Tip>(["mark", "gold", "wake", "bump", "gust"]);
    expect(writeTips(all)).toBe("gold,wake,bump,gust,mark");
    expect(readTips(writeTips(all))).toEqual(all);
  });
});

describe("saved text", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it("reads saved text that matches the pattern as a whole", () => {
    localStorage.setItem("tips", "gold,wake");
    expect(savedText("tips", /^[a-z,]{1,40}$/)).toBe("gold,wake");
    expect(savedText("missing", /^[a-z,]{1,40}$/)).toBeNull();
  });

  it("rejects text that does not match the pattern as a whole", () => {
    for (const value of ["", "Gold,wake", "gold,wake!", "a".repeat(41)]) {
      localStorage.setItem("bad", value);
      expect(savedText("bad", /^[a-z,]{1,40}$/)).toBeNull();
    }
  });
});
