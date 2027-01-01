import { afterEach, describe, expect, it } from "vitest";
import { createSound } from "../../src/games/shared/sound";

type Played = { speed: number; volume: number };

type Automation = { kind: "set" | "ramp"; value: number; time: number };
type TrackedParam = {
  value: number;
  events: Automation[];
  setValueAtTime(value: number, time: number): void;
  linearRampToValueAtTime(value: number, time: number): void;
};

function makeParam(initial: number): TrackedParam {
  const param: TrackedParam = {
    value: initial,
    events: [],
    setValueAtTime(value: number, time: number) {
      param.value = value;
      param.events.push({ kind: "set", value, time });
    },
    linearRampToValueAtTime(value: number, time: number) {
      param.value = value;
      param.events.push({ kind: "ramp", value, time });
    },
  };
  return param;
}

const originalRandom = Math.random;
const originalFetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");
const originalAudioContext = Object.getOwnPropertyDescriptor(
  globalThis,
  "AudioContext",
);

function installFakeAudio(): {
  played: Played[];
  starts: Array<{ speed: number; when: number }>;
  stops: number[];
  gains: TrackedParam[];
  filters: TrackedParam[];
  buffers: () => number;
} {
  const played: Played[] = [];
  const starts: Array<{ speed: number; when: number }> = [];
  const stops: number[] = [];
  const gains: TrackedParam[] = [];
  const filters: TrackedParam[] = [];
  let bufferCount = 0;

  class FakeAudioContext {
    currentTime = 0;
    sampleRate = 44100;
    destination = {};
    state = "running";

    createDynamicsCompressor() {
      return { connect() {} };
    }

    createGain() {
      const gain = makeParam(1);
      gains.push(gain);
      return {
        gain,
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
        start(when = 0) {
          starts.push({ speed: source.playbackRate.value, when });
          played.push({
            speed: source.playbackRate.value,
            volume: source.gain ? source.gain.gain.value : 1,
          });
        },
        stop(when = 0) {
          stops.push(when);
        },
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
      bufferCount += 1;
      return { getChannelData: () => new Float32Array(1) };
    }

    createBiquadFilter() {
      const frequency = makeParam(0);
      filters.push(frequency);
      return {
        type: "",
        frequency,
        Q: { value: 0 },
        connect(_target?: unknown) {},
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

  return {
    played,
    starts,
    stops,
    gains,
    filters,
    buffers: () => bufferCount,
  };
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
  starts: Array<{ speed: number; when: number }>;
  stops: number[];
  gains: TrackedParam[];
  filters: TrackedParam[];
  buffers: () => number;
}> {
  stubFetch();
  const fake = installFakeAudio();
  const sound = createSound({ boom: "/sounds/boom.mp3" }, muted);
  sound.unlock();
  await new Promise((resolve) => setTimeout(resolve, 0));
  return { sound, ...fake };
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

  it("starts a rumble after the given delay", async () => {
    Math.random = () => 0.5;
    const { sound, starts } = await freshSound(false);
    sound.rumble({ after: 1.25 });
    expect(starts).toHaveLength(1);
    expect(starts[0].when).toBeCloseTo(1.25, 5);
  });

  it("uses the given volume as the loudest level", async () => {
    Math.random = () => 0.5;
    const { sound, gains } = await freshSound(false);
    sound.rumble({ volume: 0.8 });
    const events = gains.flatMap((gain) => gain.events);
    expect(Math.max(...events.map((event) => event.value))).toBeCloseTo(0.8, 5);
  });

  it("starts no rumble while muted", async () => {
    Math.random = () => 0.5;
    const { sound, starts } = await freshSound(true);
    sound.rumble();
    expect(starts).toHaveLength(0);
  });

  it("stops a rumble on hush", async () => {
    Math.random = () => 0.5;
    const { sound, starts, stops } = await freshSound(false);
    sound.rumble();
    expect(starts).toHaveLength(1);
    const before = stops.length;
    sound.hush();
    expect(stops.length).toBe(before + 1);
  });

  it("makes the rumble noise only once", async () => {
    Math.random = () => 0.5;
    const { sound, starts, buffers } = await freshSound(false);
    sound.rumble();
    sound.rumble();
    expect(starts).toHaveLength(2);
    expect(buffers()).toBe(1);
  });
});
