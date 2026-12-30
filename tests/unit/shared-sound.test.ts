import { afterEach, describe, expect, it } from "vitest";
import { createSound } from "../../src/games/shared/sound";

type Played = { speed: number; volume: number };

const originalRandom = Math.random;
const originalFetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");
const originalAudioContext = Object.getOwnPropertyDescriptor(
  globalThis,
  "AudioContext",
);

function installFakeAudio(): { played: Played[] } {
  const played: Played[] = [];

  class FakeAudioContext {
    currentTime = 0;
    sampleRate = 44100;
    destination = {};
    state = "running";

    createDynamicsCompressor() {
      return { connect() {} };
    }

    createGain() {
      return {
        gain: {
          value: 1,
          setValueAtTime() {},
          linearRampToValueAtTime() {},
        },
        connect() {},
      };
    }

    createBufferSource() {
      const source = {
        buffer: null as unknown,
        playbackRate: { value: 1 },
        onended: null as (() => void) | null,
        gain: null as { gain: { value: number } } | null,
        connect(target: { gain?: { value: number } }) {
          if (target && target.gain) {
            source.gain = { gain: target.gain };
          }
          return target;
        },
        start() {
          played.push({
            speed: source.playbackRate.value,
            volume: source.gain ? source.gain.gain.value : 1,
          });
        },
        stop() {},
      };
      return source;
    }

    createOscillator() {
      return {
        type: "sine",
        frequency: { value: 0 },
        connect() {},
        start() {},
        stop() {},
      };
    }

    createBuffer() {
      return { getChannelData: () => new Float32Array(1) };
    }

    createBiquadFilter() {
      return {
        type: "",
        frequency: { value: 0 },
        Q: { value: 0 },
        connect() {},
      };
    }

    decodeAudioData(_data: ArrayBuffer, success?: (buffer: unknown) => void) {
      success?.({});
    }

    resume() {
      return Promise.resolve();
    }

    suspend() {
      return Promise.resolve();
    }
  }

  Object.defineProperty(globalThis, "AudioContext", {
    configurable: true,
    writable: true,
    value: FakeAudioContext,
  });

  return { played };
}

function stubFetch(): void {
  Object.defineProperty(globalThis, "fetch", {
    configurable: true,
    writable: true,
    value: async () => ({
      ok: true,
      arrayBuffer: async () => new ArrayBuffer(8),
    }),
  });
}

async function freshSound(muted: boolean): Promise<{
  sound: ReturnType<typeof createSound>;
  played: Played[];
}> {
  stubFetch();
  const { played } = installFakeAudio();
  const sound = createSound({ boom: "/sounds/boom.mp3" }, muted);
  sound.unlock();
  await new Promise((resolve) => setTimeout(resolve, 0));
  return { sound, played };
}

afterEach(() => {
  Math.random = originalRandom;
  if (originalAudioContext) {
    Object.defineProperty(globalThis, "AudioContext", originalAudioContext);
  } else {
    Reflect.deleteProperty(globalThis, "AudioContext");
  }
  if (originalFetch) {
    Object.defineProperty(globalThis, "fetch", originalFetch);
  } else {
    Reflect.deleteProperty(globalThis, "fetch");
  }
});

describe("shared sound", () => {
  it("varies speed and volume for the random value", async () => {
    const cases: Array<[number, number, number]> = [
      [0, 0.9, -1.5],
      [0.5, 1, 0],
      [0.999999, 1.1, 1.5],
    ];
    for (const [random, speed, db] of cases) {
      Math.random = () => random;
      const { sound, played } = await freshSound(false);
      sound.play("boom", { volume: 0.8 });
      expect(played).toHaveLength(1);
      expect(played[0].speed).toBeCloseTo(speed, 5);
      expect(played[0].volume).toBeCloseTo(0.8 * 10 ** (db / 20), 5);
    }
  });

  it("keeps speed and volume exact when not varied", async () => {
    Math.random = () => 0;
    const { sound, played } = await freshSound(false);
    sound.play("boom", { vary: false, volume: 0.6 });
    expect(played).toHaveLength(1);
    expect(played[0].speed).toBe(1);
    expect(played[0].volume).toBe(0.6);
  });

  it("starts nothing while the sound is off", async () => {
    Math.random = () => 0.5;
    const { sound, played } = await freshSound(true);
    sound.play("boom");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(played).toHaveLength(0);
  });
});
