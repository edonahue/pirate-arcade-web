// Kraken's Wake: how loud each held cannon shot is.
//
// The ship fires as long as fire is held, so the shots come in bursts. The
// first shot of a volley is the loud one; every shot after it in the same
// volley steps down towards the quiet floor, so a long burst sinks into the
// background instead of drowning the rest of the sea. From the sixth shot of
// a volley on only every second shot is heard: even shots are silent and odd
// shots keep the quiet volume, so a long hold never thuds twice in a row.
//
// A volley is one burst: shots closer together than the volley gap belong to
// it. A longer pause, reset(), a time that is not a finite number or a time
// before the last shot all start the next volley at the first volume again.

const FIRST_VOLUME = 0.36;
const NEXT_SCALE = 0.8;
const QUIET_FLOOR = 0.11;
const GAP_SECONDS = 0.9;

export function createVolley(): { shot(now: number): number; reset(): void } {
  let lastShot: number | null = null;
  let lastVolume: number | null = null;
  let volleyShots = 0;

  const shot = (now: number): number => {
    const finite = typeof now === "number" && Number.isFinite(now);
    const continues =
      lastShot !== null &&
      lastVolume !== null &&
      finite &&
      now >= lastShot &&
      now - lastShot <= GAP_SECONDS;

    let volume: number;
    if (continues) {
      volleyShots += 1;
      if (volleyShots <= 5) {
        const next = (lastVolume as number) * NEXT_SCALE;
        volume = next > QUIET_FLOOR ? next : QUIET_FLOOR;
      } else {
        // From the sixth shot of a volley on, only every other shot is heard.
        volume = volleyShots % 2 === 0 ? 0 : QUIET_FLOOR;
      }
    } else {
      volleyShots = 1;
      volume = FIRST_VOLUME;
    }

    lastVolume = volume;
    if (finite) {
      lastShot = now;
    }
    return volume;
  };

  const reset = (): void => {
    lastShot = null;
    lastVolume = null;
    volleyShots = 0;
  };

  return { shot, reset };
}
