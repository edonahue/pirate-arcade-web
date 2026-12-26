export type Tone = readonly [hertz: number, seconds: number, loudness: number];

export function createSound(
  sounds: Readonly<Record<string, readonly Tone[]>>,
  muted: boolean,
): {
  unlock(): void;
  play(name: string): void;
  setMuted(muted: boolean): void;
  readonly muted: boolean;
} {
  let context: AudioContext | null = null;
  let master: GainNode | null = null;
  let isMuted = muted;

  const getContext = (): AudioContext | null => {
    if (context) {
      return context;
    }
    try {
      const win = window as Window & {
        webkitAudioContext?: typeof AudioContext;
      };
      const Ctx = window.AudioContext ?? win.webkitAudioContext;
      if (!Ctx) {
        return null;
      }
      context = new Ctx();
      master = context.createGain();
      master.gain.value = 0.3;
      master.connect(context.destination);
      return context;
    } catch {
      context = null;
      master = null;
      return null;
    }
  };

  return {
    unlock(): void {
      try {
        const ctx = getContext();
        if (ctx && ctx.state === "suspended") {
          void ctx.resume().catch(() => {});
        }
      } catch {
        // Audio is optional.
      }
    },
    play(name: string): void {
      if (isMuted || !context || !master) {
        return;
      }
      try {
        const tones = sounds[name];
        if (!tones) {
          return;
        }
        const now = context.currentTime;
        for (const [hertz, seconds, loudness] of tones) {
          const osc = context.createOscillator();
          const gain = context.createGain();
          osc.type = "sine";
          osc.frequency.setValueAtTime(hertz, now);
          gain.gain.setValueAtTime(loudness, now);
          gain.gain.linearRampToValueAtTime(0.001, now + seconds);
          osc.connect(gain);
          gain.connect(master);
          osc.start(now);
          osc.stop(now + seconds + 0.01);
        }
      } catch {
        // Audio is optional.
      }
    },
    setMuted(value: boolean): void {
      isMuted = value;
    },
    get muted(): boolean {
      return isMuted;
    },
  };
}
