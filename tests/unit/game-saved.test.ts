import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  keepBest,
  keepChoice,
  savedChoice,
  savedNumber,
} from "../../src/games/shared/saved";

const originalStorage = Object.getOwnPropertyDescriptor(
  globalThis,
  "localStorage",
);

function restoreStorage(): void {
  if (originalStorage) {
    Object.defineProperty(globalThis, "localStorage", originalStorage);
  } else {
    Reflect.deleteProperty(globalThis, "localStorage");
  }
}

async function freshSaved() {
  vi.resetModules();
  return import("../../src/games/shared/saved");
}

describe("saved game values", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    restoreStorage();
    vi.resetModules();
  });

  it("reads saved one to nine digit whole numbers", () => {
    localStorage.setItem("best", "42");
    localStorage.setItem("zero", "0");
    expect(savedNumber("best")).toBe(42);
    expect(savedNumber("zero")).toBe(0);
    expect(savedNumber("missing")).toBeNull();
  });

  it("rejects values that are not one to nine plain digits", () => {
    for (const value of [
      "",
      "-3",
      "4.5",
      "Infinity",
      " 7",
      "7 ",
      "1234567890",
    ]) {
      localStorage.setItem("bad", value);
      expect(savedNumber("bad")).toBeNull();
    }
  });

  it("keeps only a higher positive whole number", () => {
    expect(keepBest("best", 10)).toBe(true);
    expect(localStorage.getItem("best")).toBe("10");
    expect(keepBest("best", 10)).toBe(false);
    expect(keepBest("best", 9)).toBe(false);
    expect(localStorage.getItem("best")).toBe("10");

    for (const value of [NaN, Infinity, -1, 0, 2.5]) {
      const key = `invalid-${value}`;
      expect(keepBest(key, value)).toBe(false);
      expect(localStorage.getItem(key)).toBeNull();
    }
  });

  it("treats a broken value as empty without losing its neighbour", () => {
    localStorage.setItem("broken", "not-a-number");
    localStorage.setItem("good", "7");
    expect(savedNumber("broken")).toBeNull();
    expect(savedNumber("good")).toBe(7);
    expect(keepBest("broken", 3)).toBe(true);
    expect(savedNumber("broken")).toBe(3);
    expect(savedNumber("good")).toBe(7);
  });

  it("reads and saves a known choice, otherwise uses the fallback", () => {
    const levels = ["easy", "medium", "hard"] as const;
    expect(savedChoice("level", levels, "medium")).toBe("medium");
    keepChoice("level", "hard");
    expect(localStorage.getItem("level")).toBe("hard");
    expect(savedChoice("level", levels, "medium")).toBe("hard");
    localStorage.setItem("level", "unknown");
    expect(savedChoice("level", levels, "medium")).toBe("medium");
  });

  it("keeps values for the visit when localStorage is blocked", async () => {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        throw new Error("blocked");
      },
    });
    const saved = await freshSaved();
    expect(saved.savedNumber("best")).toBeNull();
    expect(saved.keepBest("best", 7)).toBe(true);
    expect(saved.savedNumber("best")).toBe(7);
    saved.keepChoice("level", "hard");
    expect(
      saved.savedChoice("level", ["easy", "medium", "hard"], "medium"),
    ).toBe("hard");
  });

  it("keeps values for the visit when storage rejects writes", async () => {
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      value: {
        getItem: () => null,
        setItem: () => {
          throw new Error("full");
        },
      },
    });
    const saved = await freshSaved();
    expect(saved.keepBest("best", 7)).toBe(true);
    expect(saved.savedNumber("best")).toBe(7);
    saved.keepChoice("level", "hard");
    expect(
      saved.savedChoice("level", ["easy", "medium", "hard"], "medium"),
    ).toBe("hard");
  });
});
