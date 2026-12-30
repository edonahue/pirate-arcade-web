export interface PlayOptions {
  after?: number;
  vary?: boolean;
  volume?: number;
}

interface PendingPlay {
  name: string;
  after: number;
  vary: boolean;
  volume: number;
  contextTime: number;
  realTime: number;
}

interface Sea {
  source: AudioBufferSourceNode;
  fade: GainNode;
  oscillators: OscillatorNode[];
}

function loadBytes(address: string): Promise<ArrayBuffer | null> {
  try {
    if (typeof fetch !== "function") {
      return Promise.resolve(null);
    }
    return fetch(address)
      .then((response) => {
        if (!response || response.ok === false) {
          return null;
        }
        return response.arrayBuffer();
      })
      .catch(() => null);
  } catch {
    return Promise.resolve(null);
  }
}

function decode(
  context: AudioContext,
  data: ArrayBuffer,
): Promise<AudioBuffer | null> {
  return new Promise((resolve) => {
    try {
      const maybe = context.decodeAudioData(
        data,
        (buffer) => resolve(buffer),
        () => resolve(null),
      );
      if (maybe && typeof maybe.then === "function") {
        maybe.then(
          (buffer) => resolve(buffer),
          () => resolve(null),
        );
      }
    } catch {
      resolve(null);
    }
  });
}

export function createSound(
  files: Readonly<Record<string, string>>,
  muted: boolean,
): {
  unlock(): void;
  play(name: string, options?: PlayOptions): void;
  setSea(on: boolean): void;
  hush(): void;
  setMuted(muted: boolean): void;
  readonly muted: boolean;
} {
  const bytes = new Map<string, Promise<ArrayBuffer | null>>();
  for (const [name, address] of Object.entries(files)) {
    bytes.set(name, loadBytes(address));
  }

  let context: AudioContext | null = null;
  let compressor: DynamicsCompressorNode | null = null;
  let decoding = false;
  const buffers = new Map<string, AudioBuffer>();
  const failed = new Set<string>();
  const sources = new Set<AudioBufferSourceNode>();
  const pending: PendingPlay[] = [];
  let isMuted = muted;
  let seaWanted = false;
  let sea: Sea | null = null;

  const startSource = (
    buffer: AudioBuffer,
    after: number,
    vary: boolean,
    volume: number,
  ): void => {
    if (isMuted || !context || !compressor) {
      return;
    }
    try {
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = vary ? 0.9 + Math.random() * 0.2 : 1;
      const level = vary
        ? volume * 10 ** ((Math.random() * 3 - 1.5) / 20)
        : volume;
      const gain = context.createGain();
      gain.gain.value = level;
      source.connect(gain);
      gain.connect(compressor);
      sources.add(source);
      source.onended = (): void => {
        sources.delete(source);
      };
      const delay = Number.isFinite(after) ? after : 0;
      source.start(context.currentTime + delay);
    } catch {
      // Audio is optional.
    }
  };

  const flushPending = (name: string): void => {
    const buffer = buffers.get(name);
    const nowContext = context?.currentTime ?? 0;
    const nowReal = Date.now();
    const remaining: PendingPlay[] = [];
    for (const item of pending) {
      if (item.name !== name) {
        remaining.push(item);
        continue;
      }
      if (!buffer || failed.has(name)) {
        continue;
      }
      const stale =
        nowContext - item.contextTime > 0.3 || nowReal - item.realTime > 300;
      if (!stale) {
        startSource(buffer, item.after, item.vary, item.volume);
      }
    }
    pending.splice(0, pending.length, ...remaining);
  };

  const startDecoding = (ctx: AudioContext): void => {
    if (decoding) {
      return;
    }
    decoding = true;
    for (const name of bytes.keys()) {
      const data = bytes.get(name);
      if (!data) {
        failed.add(name);
        continue;
      }
      data
        .then((raw) => {
          if (!raw) {
            failed.add(name);
            flushPending(name);
            return;
          }
          return decode(ctx, raw).then((buffer) => {
            if (buffer) {
              buffers.set(name, buffer);
            } else {
              failed.add(name);
            }
            flushPending(name);
          });
        })
        .catch(() => {
          failed.add(name);
          flushPending(name);
        });
    }
  };

  const stopSea = (): void => {
    const current = sea;
    if (!current) {
      return;
    }
    sea = null;
    try {
      const now = context?.currentTime ?? 0;
      current.fade.gain.setValueAtTime(1, now);
      current.fade.gain.linearRampToValueAtTime(0, now + 0.5);
      current.source.stop(now + 0.6);
      for (const oscillator of current.oscillators) {
        oscillator.stop(now + 0.6);
      }
    } catch {
      // Audio is optional.
    }
  };

  const startSea = (): void => {
    if (sea || isMuted || !context || !compressor) {
      return;
    }
    try {
      const ctx = context;
      const now = ctx.currentTime;
      const rate = ctx.sampleRate || 44100;
      const noise = ctx.createBuffer(1, Math.floor(rate * 2), rate);
      const channel = noise.getChannelData(0);
      for (let i = 0; i < channel.length; i += 1) {
        channel[i] = Math.random() * 2 - 1;
      }

      const source = ctx.createBufferSource();
      source.buffer = noise;
      source.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 620;
      filter.Q.value = 0.3;

      const swell = ctx.createGain();
      swell.gain.setValueAtTime(0, now);
      swell.gain.linearRampToValueAtTime(0.2, now + 0.8);

      const fade = ctx.createGain();
      fade.gain.setValueAtTime(1, now);

      source.connect(filter);
      filter.connect(swell);
      swell.connect(fade);
      fade.connect(compressor);

      const oscillators: OscillatorNode[] = [];
      for (const [frequency, depth] of [
        [0.11, 0.075],
        [0.17, 0.05],
      ] as const) {
        const oscillator = ctx.createOscillator();
        oscillator.type = "sine";
        oscillator.frequency.value = frequency;
        const depthGain = ctx.createGain();
        depthGain.gain.value = depth;
        oscillator.connect(depthGain);
        depthGain.connect(swell.gain);
        oscillator.start(now);
        oscillators.push(oscillator);
      }

      source.start(now);
      sea = { source, fade, oscillators };
    } catch {
      // Audio is optional.
    }
  };

  const ensureContext = (): AudioContext | null => {
    if (context) {
      return context;
    }
    try {
      const scope = (
        typeof window !== "undefined" ? window : globalThis
      ) as typeof globalThis & {
        webkitAudioContext?: typeof AudioContext;
      };
      const Ctor = scope.AudioContext ?? scope.webkitAudioContext;
      if (!Ctor) {
        return null;
      }
      const ctx = new Ctor();
      const node = ctx.createDynamicsCompressor();
      node.connect(ctx.destination);
      context = ctx;
      compressor = node;
      return ctx;
    } catch {
      context = null;
      compressor = null;
      return null;
    }
  };

  const hush = (): void => {
    pending.splice(0, pending.length);
    for (const source of sources) {
      try {
        source.stop();
      } catch {
        // Audio is optional.
      }
    }
    sources.clear();
  };

  if (typeof document !== "undefined") {
    try {
      document.addEventListener("visibilitychange", (): void => {
        if (!document.hidden || !context) {
          return;
        }
        try {
          const result = context.suspend();
          if (result && typeof result.catch === "function") {
            result.catch(() => {});
          }
        } catch {
          // Audio is optional.
        }
      });
    } catch {
      // Audio is optional.
    }
  }

  return {
    unlock(): void {
      try {
        const ctx = ensureContext();
        if (!ctx) {
          return;
        }
        startDecoding(ctx);
        if (ctx.state !== "running") {
          const result = ctx.resume();
          if (result && typeof result.catch === "function") {
            result.catch(() => {});
          }
        }
        if (seaWanted && !isMuted) {
          startSea();
        }
      } catch {
        // Audio is optional.
      }
    },
    play(name: string, options: PlayOptions = {}): void {
      if (isMuted || !context || !compressor || !(name in files)) {
        return;
      }
      const after = options.after ?? 0;
      const vary = options.vary ?? true;
      const volume = options.volume ?? 1;
      const buffer = buffers.get(name);
      if (buffer) {
        startSource(buffer, after, vary, volume);
        return;
      }
      if (failed.has(name)) {
        return;
      }
      const data = bytes.get(name);
      if (!data) {
        return;
      }
      pending.push({
        name,
        after,
        vary,
        volume,
        contextTime: context.currentTime,
        realTime: Date.now(),
      });
    },
    setSea(on: boolean): void {
      if (on === seaWanted) {
        if (on && !isMuted) {
          startSea();
        } else if (!on) {
          stopSea();
        }
        return;
      }
      seaWanted = on;
      if (!on) {
        stopSea();
      } else if (!isMuted) {
        startSea();
      }
    },
    hush,
    setMuted(value: boolean): void {
      if (value === isMuted) {
        return;
      }
      isMuted = value;
      if (value) {
        hush();
        stopSea();
      } else if (seaWanted) {
        startSea();
      }
    },
    get muted(): boolean {
      return isMuted;
    },
  };
}
