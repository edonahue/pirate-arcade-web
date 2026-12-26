#!/usr/bin/env node
/**
 * Check that all browser-game shell pages are structurally consistent.
 * Read-only — does not modify files.
 *
 * Reads games.json for the canonical list of browser-playable games.
 * Pygbag games are checked for shell HTML, archives, and Pygbag invariants.
 * Web-native (Phaser) games are validated differently: no shell, no archive,
 * no Pygbag invariants.
 *
 * Usage:
 *   node scripts/check-browser-game-shells.mjs
 */

import { fileURLToPath } from "url";
import { dirname, resolve } from "path";
import { readFileSync, existsSync } from "fs";
import { ASSET_VERSION } from "./game-asset-versions.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const root = resolve(__dirname, "..");

const gamesPath = resolve(root, "src/data/games.json");
const games = JSON.parse(readFileSync(gamesPath, "utf-8"));
const browserGames = games.filter((g) => g.status === "browser-playable");
const pygbagGames = browserGames.filter(
  (g) => !g.engine || g.engine === "pygbag",
);
const webNativeGames = browserGames.filter(
  (g) => g.engine === "phaser" || g.engine === "three",
);

const REQUIRED_INVARIANTS = [
  { name: "inline script start", pattern: /INLINE_SCRIPT: starting/ },
  { name: "cross_file override", pattern: /cross_file\.patched/ },
  { name: "python ready poll", pattern: /INJECT_SCRIPT: setting up poll/ },
  { name: "custom_onload", pattern: /function custom_onload/ },
  { name: "custom_prerun", pattern: /function custom_prerun/ },
  { name: "canvas focus observer", pattern: /MutationObserver[\s\S]*?canvas/ },
  { name: "touch audio unlock", pattern: /unlockAudioOnInteraction/ },
  { name: "rotate device overlay", pattern: /rotate-device/ },
  { name: "game-loading overlay", pattern: /id="game-loading"/ },
  { name: "game-loading-detail", pattern: /id="game-loading-detail"/ },
  { name: "controls-hint", pattern: /id="controls-hint"/ },
  { name: "back-link", pattern: /id="back-link"/ },
  { name: "infobox", pattern: /id="infobox"/ },
  { name: "touch-overlay", pattern: /id="touch-overlay"/ },
  { name: "mobile-controls CSS link", pattern: /mobile-controls\.css/ },
  { name: "game-boot-metrics", pattern: /game-boot-metrics\.js/ },
  { name: "SW registration", pattern: /navigator\.serviceWorker\.register/ },
];

const REQUIRED_SHARED_SCRIPTS = [
  "pygbag-loading.js",
  "pygbag-lifecycle.js",
  "pygame-input-bridge.js",
  "game-viewport.js",
  "mobile-controls.js",
];

const CSP_ROUTES = ["/", "/index.html", "/*"];

let failures = 0;

function fail(msg) {
  console.error(`  [FAIL] ${msg}`);
  failures++;
}

function ok(msg) {
  console.log(`  [PASS] ${msg}`);
}

console.log(`Checking browser-game shells...`);
console.log(
  `Browser-playable games: ${browserGames.map((g) => g.id).join(", ")}`,
);
console.log(`  Pygbag: ${pygbagGames.map((g) => g.id).join(", ")}`);
console.log(`  Web-native: ${webNativeGames.map((g) => g.id).join(", ")}`);
console.log("");

if (browserGames.length === 0) {
  fail("No browser-playable games found in games.json");
  process.exit(1);
}

// ── Pygbag game checks ──
for (const game of pygbagGames) {
  const gameDir = game.id;
  const indexPath = resolve(root, "public/play", gameDir, "index.html");
  const archivePath = resolve(
    root,
    "public/play",
    gameDir,
    `${gameDir}.tar.gz`,
  );
  const controlMode = game.controlMode || "unknown";

  console.log(`── ${game.title} (${gameDir}, ${controlMode}) ──`);

  if (existsSync(indexPath)) {
    ok("index.html exists");
  } else {
    fail(`${gameDir}: missing index.html`);
    continue;
  }

  const html = readFileSync(indexPath, "utf-8");

  if (existsSync(archivePath)) {
    ok(".tar.gz archive exists");
  } else {
    fail(`${gameDir}: missing .tar.gz archive`);
  }

  const cdnVersion = `pythons.js@${game.cdnVersion || "0.9.3"}`;
  const cdnRegex = new RegExp(
    cdnVersion.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
  );
  if (cdnRegex.test(html)) {
    ok(`CDN version pinned to ${game.cdnVersion || "0.9.3"}`);
  } else {
    fail(`${gameDir}: CDN version "${cdnVersion}" not found`);
  }

  const archiveUrlPattern = new RegExp(
    `${gameDir}\\.tar\\.gz\\?(?:h=[0-9a-f]{64}|v=${ASSET_VERSION.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`,
  );
  if (archiveUrlPattern.test(html)) {
    ok(`archive URL matches game + version`);
  } else {
    const foundH = html.match(new RegExp(`${gameDir}\\.tar\\.gz\\?h=([^"']+)`));
    const foundV = html.match(new RegExp(`${gameDir}\\.tar\\.gz\\?v=([^"']+)`));
    fail(
      `${gameDir}: archive URL has wrong version (${foundH ? "found h=" + foundH[1].slice(0, 12) + "..." : foundV ? "found v=" + foundV[1] : "not found"})`,
    );
  }

  const preloadPattern = new RegExp(
    `rel="preload"[^>]*href="[^"]*${gameDir}\\.tar\\.gz\\?(?:h=[0-9a-f]{64}|v=${ASSET_VERSION.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})"`,
  );
  if (preloadPattern.test(html)) {
    ok("preload link present");
  } else {
    fail(`${gameDir}: missing preload link`);
  }

  // Both Pygbag CDN origins get CORS-anonymous preconnect (matching the
  // cross-origin runtime/dependency fetches) plus DNS fallbacks.
  for (const origin of [
    "https://pygame-web.github.io",
    "https://cdn.pygame.org",
  ]) {
    const escaped = origin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    if (
      new RegExp(
        `rel="preconnect"[^>]*href="${escaped}"[^>]*crossorigin="anonymous"|rel="preconnect"[^>]*crossorigin="anonymous"[^>]*href="${escaped}"`,
      ).test(html)
    ) {
      ok(`preconnect ${origin} (anonymous)`);
    } else {
      fail(`${gameDir}: missing anonymous preconnect for ${origin}`);
    }
    if (new RegExp(`rel="dns-prefetch"[^>]*href="${escaped}"`).test(html)) {
      ok(`dns-prefetch ${origin}`);
    } else {
      fail(`${gameDir}: missing dns-prefetch for ${origin}`);
    }
  }

  if (
    new RegExp(
      `rel="modulepreload"[^>]*href="https://pygame-web\\.github\\.io/cdn/${(game.cdnVersion || "0.9.3").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/pythons\\.js"[^>]*crossorigin="anonymous"`,
    ).test(html)
  ) {
    ok("pinned pythons.js modulepreload (anonymous)");
  } else {
    fail(`${gameDir}: missing pinned anonymous pythons.js modulepreload`);
  }

  for (const { name, pattern } of REQUIRED_INVARIANTS) {
    if (pattern.test(html)) {
      ok(name);
    } else {
      fail(`${gameDir}: missing "${name}"`);
    }
  }

  for (const script of REQUIRED_SHARED_SCRIPTS) {
    const jsPattern = new RegExp(
      `${script.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\?v=${ASSET_VERSION.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`,
    );
    if (jsPattern.test(html)) {
      ok(`shared script: ${script}`);
    } else {
      if (html.includes(script)) {
        const verMatch = html.match(new RegExp(`${script}\\?v=([^"']+)`));
        fail(
          `${gameDir}: ${script} version${verMatch ? " is v" + verMatch[1] + " (expected v" + ASSET_VERSION + ")" : " is unversioned"}`,
        );
      } else {
        fail(`${gameDir}: missing shared script "${script}"`);
      }
    }
  }

  if (html.includes("type: 'module'") || html.includes('type: "module"')) {
    fail(`${gameDir}: SW registration uses module type`);
  }
  if (
    html.includes("updateViaCache: 'none'") ||
    html.includes('updateViaCache: "none"')
  ) {
    ok("SW updateViaCache: none");
  } else {
    fail(`${gameDir}: SW registration missing updateViaCache: none`);
  }

  if (html.includes("pygbag-loading.js")) {
    // PirateArcadeLoading API is defined in the shared pygbag-loading.js
    ok("PirateArcadeLoading via pygbag-loading.js");
  } else {
    fail(`${gameDir}: missing pygbag-loading.js`);
  }

  const controlsPattern = new RegExp(`data-controls="${controlMode}"`);
  if (controlsPattern.test(html)) {
    ok(`data-controls="${controlMode}"`);
  } else {
    fail(`${gameDir}: expected data-controls="${controlMode}"`);
  }

  const manifestMatch = html.match(/<!--\s*\n\s*GAME:\s*(\S+)/);
  if (manifestMatch) {
    const manifestGame = manifestMatch[1];
    if (manifestGame === gameDir) {
      ok("manifest comment matches");
    } else {
      fail(`${gameDir}: manifest says "${manifestGame}"`);
    }
  } else {
    fail(`${gameDir}: missing manifest comment`);
  }

  console.log("");
}

// ── Web-native game checks ──
for (const game of webNativeGames) {
  console.log(
    `── ${game.title} (${game.id}, ${game.controlMode || "unknown"}) ──`,
  );
  ok(`web-native game (no Pygbag shell required)`);
  console.log("");
}

// ── Cross-game checks (Pygbag only) ──
if (pygbagGames.length > 0) {
  console.log("── cross-game (Pygbag) ──");

  const contents = pygbagGames.map((g) => {
    const path = resolve(root, "public/play", g.id, "index.html");
    try {
      return readFileSync(path, "utf-8");
    } catch {
      return "";
    }
  });

  const versionMatches = contents.map((c) => c.match(/\?v=([\w.-]+)/));
  const versions = versionMatches.map((m) => (m ? m[1] : null));
  if (versions.every((v) => v && v === versions[0])) {
    ok(`shared script version consistent (${versions[0]})`);
  } else {
    fail(`shared script version mismatch: ${versions.join(" vs ")}`);
  }

  const langs = contents.map((c) => {
    const m = c.match(/<html\s+lang="([^"]+)"/);
    return m ? m[1] : null;
  });
  if (langs.every((l) => l && l === langs[0])) {
    ok(`html lang consistent (${langs[0]})`);
  } else {
    fail(`html lang mismatch`);
  }
}

// ── CSP checks ──
console.log("");
console.log("── CSP ──");

const headersPath = resolve(root, "public/_headers");
const headers = readFileSync(headersPath, "utf-8");

const globalCSP = headers.match(/^\/\*[\s\S]*?^$/m);
if (globalCSP) {
  const globalBlock = globalCSP[0];
  if (
    globalBlock.includes("unsafe-eval") &&
    !globalBlock.includes("wasm-unsafe-eval")
  ) {
    fail("global CSP contains unsafe-eval");
  } else {
    ok("global CSP is safe (no unsafe-eval)");
  }
}

// Each Pygbag game route must have CSP entries with unsafe-eval
for (const game of pygbagGames) {
  for (const suffix of CSP_ROUTES) {
    const route = `/play/${game.id}${suffix}`;
    const cspBlock = headers.match(
      new RegExp(
        `^${route.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\s\\S]*?^$`,
        "m",
      ),
    );
    if (cspBlock) {
      if (cspBlock[0].includes("unsafe-eval")) {
        ok(`CSP entry for ${route} includes unsafe-eval`);
      } else {
        fail(`${route}: CSP missing unsafe-eval`);
      }
    } else {
      fail(`missing CSP entry for ${route}`);
    }
  }
}

// Web-native games should use global CSP (no unsafe-eval needed)
for (const game of webNativeGames) {
  for (const suffix of CSP_ROUTES) {
    const route = `/play/${game.id}${suffix}`;
    const cspBlock = headers.match(
      new RegExp(
        `^${route.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[\\s\\S]*?^$`,
        "m",
      ),
    );
    if (cspBlock) {
      // Web-native games don't need unsafe-eval, but having a CSP entry is fine
      ok(`CSP entry for ${route} exists (web-native, uses global CSP)`);
    } else {
      ok(`no CSP entry for ${route} (web-native, uses global CSP)`);
    }
  }
}

// ── Service worker checks ──
console.log("");
console.log("── Service Worker ──");

const swPath = resolve(root, "public/sw.js");
const swContent = readFileSync(swPath, "utf-8");

for (const game of pygbagGames) {
  const route = `/play/${game.id}/`;
  const archivePath = `/play/${game.id}/${game.id}.tar.gz`;

  if (swContent.includes(route)) {
    ok(`SW caches ${route}`);
  } else {
    fail(`SW missing cache entry for ${route}`);
  }

  if (!swContent.includes(archivePath)) {
    ok(
      `SW does NOT cache ${archivePath} in install (on-demand via cache-first)`,
    );
  } else {
    fail(
      `SW should NOT cache ${archivePath} in ASSETS_TO_CACHE (on-demand via cache-first)`,
    );
  }
}

// Web-native games should NOT be in ASSETS_TO_CACHE (handled by Vite/Astro)
for (const game of webNativeGames) {
  const route = `/play/${game.id}/`;
  // Should NOT be in ASSETS_TO_CACHE
  const assetsSection = swContent.match(/ASSETS_TO_CACHE[\s\S]*?\];/);
  if (assetsSection && assetsSection[0].includes(route)) {
    fail(`SW should NOT cache ${route} in ASSETS_TO_CACHE (web-native game)`);
  } else {
    ok(`SW correctly excludes ${route} from ASSETS_TO_CACHE (web-native)`);
  }
}

console.log("");
if (failures > 0) {
  console.error(`FAILED: ${failures} check(s) failed.`);
  process.exit(1);
} else {
  console.log("PASSED: All browser-game shell checks passed.");
}
