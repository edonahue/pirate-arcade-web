import { describe, expect, it } from "vitest";
import { recorded } from "../helpers/recorded";

describe("recorded games", () => {
  it("has the recorded frames and states", () => {
    const recording = recorded("krakens-wake", "full 1 fixed");
    expect(recording.frames).toBe(3600);
    expect(recording.stateAt(0)).not.toBeNull();
    expect(recording.stateAt(120)).not.toBeNull();
    expect(recording.stateAt(3599)).not.toBeNull();
    expect(recording.stateAt(1)).toBeNull();
  });

  it("gives the keys at a frame", () => {
    const recording = recorded<number[]>("krakens-wake", "full 1 fixed");
    const keys = recording.keysAt(0);
    expect(Array.isArray(keys)).toBe(true);
    expect(keys).toHaveLength(4);
    expect(keys.every((key) => typeof key === "number")).toBe(true);
  });

  it("throws for an unknown run", () => {
    expect(() => recorded("krakens-wake", "no such run")).toThrow(
      /no such run/,
    );
  });
});
