import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { gunzipSync } from "node:zlib";

interface RecordedEntry<K> {
  frames: number;
  keys?: [number, K][];
  states: Record<string, unknown[]>;
}

const files = new Map<string, unknown>();

export function readRecording<T>(name: string): T {
  if (!files.has(name)) {
    const file = resolve(__dirname, "../recordings", `${name}.json.gz`);
    const json = gunzipSync(readFileSync(file)).toString("utf-8");
    files.set(name, JSON.parse(json));
  }
  return files.get(name) as T;
}

export function recorded<K = unknown>(game: string, run: string) {
  const runs = readRecording<Record<string, RecordedEntry<K>>>(game);
  if (!Object.prototype.hasOwnProperty.call(runs, run)) {
    throw new Error(`Unknown recorded run: ${run}`);
  }
  const entry = runs[run];
  const states = entry.states;

  return {
    frames: entry.frames,
    keysAt(frame: number): K {
      const keys = entry.keys ?? [];
      let value: K | undefined;
      for (const [at, key] of keys) {
        if (at > frame) break;
        value = key;
      }
      return value as K;
    },
    stateAt(frame: number): unknown[] | null {
      return states[String(frame)] ?? null;
    },
  };
}
