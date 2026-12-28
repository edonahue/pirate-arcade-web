import { describe, it, expect } from "vitest";
import { readFileSync, existsSync, readdirSync, statSync } from "fs";
import { resolve, extname, relative } from "path";
import type { Game } from "../../src/data/games";
import {
  isBrowserPlayable,
  isPygbag,
  isWebNative,
  getArchiveUrl,
  getBrowserLoadLabel,
  getBrowserEngineLabel,
  getLaunchLinkAttrs,
} from "../../src/lib/gameLaunch";

const hasPython = JSON.parse(
  readFileSync(resolve("src/data/games.json"), "utf-8"),
).some((g: any) => g.engine === "pygbag");

describe("import boundary: gameLaunch is server-only", () => {
  function walk(dir: string): string[] {
    const results: string[] = [];
    for (const entry of readdirSync(dir)) {
      const full = resolve(dir, entry);
      const s = statSync(full);
      if (s.isDirectory()) {
        results.push(...walk(full));
      } else if (s.isFile()) {
        results.push(full);
      }
    }
    return results;
  }

  function importsGameLaunch(content: string): boolean {
    return (
      /from\s+["'][^"']*gameLaunch["']/.test(content) ||
      /import\s*\(\s*["'][^"']*gameLaunch["']\s*\)/.test(content) ||
      /require\s*\(\s*["'][^"']*gameLaunch["']\s*\)/.test(content)
    );
  }

  const srcDir = resolve("src");
  const extOk = new Set([".astro"]);

  const offenders: string[] = [];

  for (const f of walk(srcDir)) {
    const ext = extname(f);
    if (extOk.has(ext)) continue;
    const rel = relative(srcDir, f);
    if (rel.endsWith("lib/gameLaunch.ts")) continue;
    const content = readFileSync(f, "utf-8");
    if (importsGameLaunch(content)) {
      offenders.push(rel);
    }
  }

  it("no non-astro file imports gameLaunch", () => {
    expect(
      offenders,
      `gameLaunch is server-only; offending imports:\n${offenders.join("\n")}`,
    ).toEqual([]);
  });
});

const phaserGame: Game = {
  id: "race-to-treasure-island",
  title: "Race to Treasure Island",
  classic: "boat race",
  description: "Phaser boat racer",
  status: "browser-playable",
  statusLabel: "Playable",
  browserUrl: "/play/race-to-treasure-island/",
  engine: "phaser",
  touchDifficulty: "medium",
};

const pygbagGame: Game = {
  id: "krakens-wake",
  title: "Kraken's Wake",
  classic: "breakout",
  description: "Pygbag breakout",
  status: "browser-playable",
  statusLabel: "Playable",
  browserUrl: "/play/krakens-wake/",
  engine: "pygbag",
  touchDifficulty: "medium",
};

const threeGame: Game = {
  id: "cannonball-clash",
  title: "Cannonball Clash",
  classic: "pong",
  description: "three.js pong",
  status: "browser-playable",
  statusLabel: "Playable",
  browserUrl: "/play/cannonball-clash/",
  engine: "three",
  touchDifficulty: "easy",
};

const desktopGame: Game = {
  id: "desktop-only-game",
  title: "Desktop Only Game",
  classic: "trading board game",
  description: "Desktop trading game",
  status: "desktop-available",
  statusLabel: "Desktop",
  desktopUrl: "https://github.com/edonahue/pirate-arcade/releases",
};

const browserPlannedGame: Game = {
  id: "future-game",
  title: "Future Game",
  classic: "unknown",
  description: "Not yet playable",
  status: "browser-planned",
  statusLabel: "Planned",
};

describe("isBrowserPlayable", () => {
  it("returns true for browser-playable Phaser game", () => {
    expect(isBrowserPlayable(phaserGame)).toBe(true);
  });

  it("returns true for browser-playable Pygbag game", () => {
    expect(isBrowserPlayable(pygbagGame)).toBe(true);
  });

  it("returns false for desktop-only game", () => {
    expect(isBrowserPlayable(desktopGame)).toBe(false);
  });

  it("returns false for browser-planned game without browserUrl", () => {
    expect(isBrowserPlayable(browserPlannedGame)).toBe(false);
  });
});

describe("isPygbag", () => {
  it("returns true for Pygbag game", () => {
    expect(isPygbag(pygbagGame)).toBe(true);
  });

  it("returns false for Phaser game", () => {
    expect(isPygbag(phaserGame)).toBe(false);
  });

  it("returns false for three.js game", () => {
    expect(isPygbag(threeGame)).toBe(false);
  });

  it("returns false for desktop-only game", () => {
    expect(isPygbag(desktopGame)).toBe(false);
  });
});

describe("isWebNative", () => {
  it("returns true for Phaser game", () => {
    expect(isWebNative(phaserGame)).toBe(true);
  });

  it("returns true for three.js game", () => {
    expect(isWebNative(threeGame)).toBe(true);
  });

  it("returns false for Pygbag game", () => {
    expect(isWebNative(pygbagGame)).toBe(false);
  });

  it("returns false for desktop-only game", () => {
    expect(isWebNative(desktopGame)).toBe(false);
  });
});

describe("getArchiveUrl", () => {
  it("returns empty string for Phaser game", () => {
    expect(getArchiveUrl(phaserGame)).toBe("");
  });

  it("returns empty string for three.js game", () => {
    expect(getArchiveUrl(threeGame)).toBe("");
  });

  it.skipIf(!hasPython)(
    "returns content-hashed .tar.gz for Pygbag game",
    () => {
      const url = getArchiveUrl(pygbagGame);
      expect(url).toMatch(/^\/play\/krakens-wake\/krakens-wake\.tar\.gz\?h=/);
      expect(url).toContain("?h=");
    },
  );

  it("returns empty string for desktop-only game", () => {
    expect(getArchiveUrl(desktopGame)).toBe("");
  });

  it("returns empty string for browser-planned game", () => {
    expect(getArchiveUrl(browserPlannedGame)).toBe("");
  });
});

describe("getLaunchLinkAttrs", () => {
  it("returns null for desktop-only game", () => {
    expect(getLaunchLinkAttrs(desktopGame)).toBeNull();
  });

  it("returns null for browser-planned game", () => {
    expect(getLaunchLinkAttrs(browserPlannedGame)).toBeNull();
  });

  it("returns full attrs for Phaser game with empty archive", () => {
    const attrs = getLaunchLinkAttrs(phaserGame);
    expect(attrs).not.toBeNull();
    expect(attrs!.href).toBe(phaserGame.browserUrl);
    expect(attrs!["data-game-id"]).toBe(phaserGame.id);
    expect(attrs!["data-game-title"]).toBe(phaserGame.title);
    expect(attrs!["data-browser-playable"]).toBe("true");
    expect(attrs!["data-game-page"]).toBe(phaserGame.browserUrl);
    expect(attrs!["data-game-archive"]).toBe("");
    expect(attrs!["data-game-launch"]).toBe("true");
    expect(attrs!["data-captains-log"]).toBe(phaserGame.id);
  });

  it.skipIf(!hasPython)(
    "returns content-hashed archive for Pygbag game",
    () => {
      const attrs = getLaunchLinkAttrs(pygbagGame);
      expect(attrs).not.toBeNull();
      expect(attrs!["data-game-archive"]).toContain("?h=");
      expect(attrs!["data-game-archive"]).toMatch(/\.tar\.gz\?h=[a-f0-9]{64}$/);
    },
  );
});

describe("getBrowserLoadLabel", () => {
  it('returns "Instant" for three.js game', () => {
    expect(getBrowserLoadLabel(threeGame)).toBe("Instant");
  });

  it('returns "Instant" for Phaser game', () => {
    expect(getBrowserLoadLabel(phaserGame)).toBe("Instant");
  });

  it('returns "Runtime load" for Pygbag game', () => {
    expect(getBrowserLoadLabel(pygbagGame)).toBe("Runtime load");
  });
});

describe("getBrowserEngineLabel", () => {
  it('returns "three.js" for three.js game', () => {
    expect(getBrowserEngineLabel(threeGame)).toBe("three.js");
  });

  it('returns "Phaser" for Phaser game', () => {
    expect(getBrowserEngineLabel(phaserGame)).toBe("Phaser");
  });

  it('returns "Pygbag" for Pygbag game', () => {
    expect(getBrowserEngineLabel(pygbagGame)).toBe("Pygbag");
  });
});

describe("archive hash contract: data-driven from games.json", () => {
  const gamesJson = JSON.parse(
    readFileSync(resolve("src/data/games.json"), "utf-8"),
  );

  const pygbagBrowserGames = gamesJson.filter(
    (g: any) => g.status === "browser-playable" && g.engine === "pygbag",
  );

  const webNativeBrowserGames = gamesJson.filter(
    (g: any) =>
      g.status === "browser-playable" &&
      (g.engine === "phaser" || g.engine === "three"),
  );

  describe.skipIf(!hasPython)(
    "every Pygbag browser game has a .sha256 sidecar",
    () => {
      for (const g of pygbagBrowserGames) {
        it(`${g.id}: has .sha256 sidecar with 64-char hex hash`, () => {
          const shaPath = resolve("public/play", g.id, `${g.id}.tar.gz.sha256`);
          expect(existsSync(shaPath)).toBe(true);

          const content = readFileSync(shaPath, "utf-8").trim();
          const hash = content.split(/\s+/)[0];
          expect(hash).toMatch(/^[a-f0-9]{64}$/);
        });
      }
    },
  );

  describe.skipIf(!hasPython)(
    "helper archive URL matches generated shell preload URL",
    () => {
      for (const g of pygbagBrowserGames) {
        it(`${g.id}: getArchiveUrl matches shell <link rel=preload>`, () => {
          const htmlPath = resolve("public/play", g.id, "index.html");
          const html = readFileSync(htmlPath, "utf-8");

          const shellMatch = html.match(
            /<link[^>]*rel="preload"[^>]*href="(\/play\/[^/]+\/[^/]+\.tar\.gz\?h=[a-f0-9]+)"/,
          );
          expect(shellMatch).not.toBeNull();
          const shellUrl = shellMatch![1];

          const game: Game = {
            id: g.id,
            title: g.title,
            classic: "",
            description: "",
            status: "browser-playable",
            statusLabel: "Playable",
            browserUrl: `/play/${g.id}/`,
            engine: "pygbag",
            touchDifficulty: g.touchDifficulty ?? "medium",
          };
          expect(getArchiveUrl(game)).toBe(shellUrl);

          const attrs = getLaunchLinkAttrs(game);
          expect(attrs).not.toBeNull();
          expect(attrs!["data-game-archive"]).toBe(shellUrl);
        });
      }
    },
  );

  describe.skipIf(!hasPython)(
    "no Pygbag browser launch metadata uses ?v= fallback",
    () => {
      for (const g of pygbagBrowserGames) {
        it(`${g.id}: data-game-archive does not contain ?v=`, () => {
          const game: Game = {
            id: g.id,
            title: g.title,
            classic: "",
            description: "",
            status: "browser-playable",
            statusLabel: "Playable",
            browserUrl: `/play/${g.id}/`,
            engine: "pygbag",
            touchDifficulty: g.touchDifficulty ?? "medium",
          };
          const url = getArchiveUrl(game);
          expect(url).not.toContain("?v=");
        });
      }
    },
  );

  describe("Web-native games have empty archive metadata", () => {
    for (const g of webNativeBrowserGames) {
      it(`${g.id}: getArchiveUrl returns ""`, () => {
        const game: Game = {
          id: g.id,
          title: g.title,
          classic: "",
          description: "",
          status: "browser-playable",
          statusLabel: "Playable",
          browserUrl: `/play/${g.id}/`,
          engine: g.engine,
          touchDifficulty: g.touchDifficulty ?? "medium",
        };
        expect(getArchiveUrl(game)).toBe("");

        const attrs = getLaunchLinkAttrs(game);
        expect(attrs).not.toBeNull();
        expect(attrs!["data-game-archive"]).toBe("");
      });
    }
  });

  describe("desktop-only games produce no launch metadata", () => {
    const desktopGames = gamesJson.filter(
      (g: any) => g.status === "desktop-available",
    );

    it("public registry has no desktop-only games", () => {
      expect(desktopGames).toEqual([]);
    });

    // Synthetic fixture keeps the generic desktop-only launch contract
    // covered even though no such game ships publicly.
    it("synthetic desktop-only game: getLaunchLinkAttrs returns null", () => {
      const game: Game = {
        id: "desktop-only-fixture",
        title: "Desktop Only Fixture",
        classic: "",
        description: "",
        status: "desktop-available",
        statusLabel: "Desktop",
        desktopUrl: "https://github.com/edonahue/pirate-arcade/releases",
      };
      expect(isBrowserPlayable(game)).toBe(false);
      expect(getLaunchLinkAttrs(game)).toBeNull();
    });
  });
});
