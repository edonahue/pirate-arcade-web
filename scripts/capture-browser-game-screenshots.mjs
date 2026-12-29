#!/usr/bin/env node
/**
 * Capture real in-game screenshots from all browser-playable games
 * by booting each game shell in headless Chromium via Playwright,
 * waiting for the runtime to signal ready, simulating a start
 * input, hiding the shell UI, and snapshotting the live canvas.
 *
 * Supports both Pygbag games (via __paBootMetrics) and web-native
 * Phaser games (via canvas detection in game-container).
 *
 * Game list is read from `src/data/games.json` (filtering to
 * browser-playable). Start keys and post-start inputs are in small
 * per-game maps. Preview readiness is detected via HTTP polling rather
 * than stdout parsing. Console errors are classified with an allowlist
 * of known harmless noise.
 *
 * Output: `public/images/screenshot-<id>.png` at exactly 1280x720 PNG.
 *
 * Usage:
 *   npm run build
 *   node scripts/capture-browser-game-screenshots.mjs
 *   node scripts/capture-browser-game-screenshots.mjs --only=cannonball-clash,treasure-cove
 *
 * Curated states (Fever rally, Stage-3 breach, Kraken boss wave) use the
 * existing one-shot test seams via localStorage pre-seeds and wait for
 * published gameplay state instead of a fixed timeout.
 *
 * The package script `npm run capture:screenshots` chains the build.
 *
 * Only browser-playable registry games are captured here.
 */

import { chromium } from "playwright";
import sharp from "sharp";
import { spawn } from "node:child_process";
import { mkdir, stat } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..");
const OUT_DIR = resolve(REPO_ROOT, "public", "images");

const gamesMeta = JSON.parse(
  readFileSync(resolve(REPO_ROOT, "src/data/games.json"), "utf-8"),
);
const START_KEYS = {
  "cannonball-clash": "Enter",
  "treasure-cove": "Enter",
  "krakens-wake": "Enter",
  "race-to-treasure-island": "Enter",
};
const GAMES = gamesMeta
  .filter((g) => g.status === "browser-playable")
  .map((g) => ({
    id: g.id,
    title: g.title,
    startKey: START_KEYS[g.id] ?? "Enter",
    engine: g.engine || "pygbag",
  }));

const OUT_W = 1280;
const OUT_H = 720;

/**
 * Optional per-game curated capture state. Uses the existing one-shot
 * test seams (consumed via pa_store.take(), no gameplay-source changes)
 * to reach a representative moment, then waits for the published game
 * state instead of an arbitrary timeout.
 *
 * - preSeed: localStorage key/value set before boot (fresh context per
 *   game, consumed one-shot, no leakage, best-score suppressed by seam).
 * - waitForState: JS expression over published state; polled bounded.
 * - postStateDelayMs: short composition settle after the state lands.
 */
const CAPTURE_STATE = {
  "krakens-wake": {
    preSeed: { key: "pa-kraken-test-wave", value: "2" },
  },
};
const PREVIEW_PORT = Number(process.env.PA_CAPTURE_PORT || 4321);
const PREVIEW_HOST = process.env.PA_CAPTURE_HOST || "127.0.0.1";
const PREVIEW_URL = `http://${PREVIEW_HOST}:${PREVIEW_PORT}`;
const READY_TIMEOUT_MS = 90_000;
const POST_START_SETTLE_MS = 8_000;
const PREVIEW_START_TIMEOUT_MS = 15_000;
const HIDE_UI_SELECTORS = [
  "#back-link",
  "#controls-hint",
  "#infobox",
  "#touch-overlay",
  "#touch-controls",
  ".hud-overlay",
];

/** Known harmless console.error patterns from game shells. */
const ALLOWED_ERROR_PATTERNS = [
  /PyMain: BrowserFS not found/i,
  /pygbag.*failed to load sound/i,
  /pygbag.*sound.*not supported/i,
  /Pygbag.*unable to/i,
  /404.*favicon/i,
  /404.*\.ico/i,
];

async function waitForHttpOk(url, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok || res.status === 304) return;
    } catch {
      // not ready yet
    }
    await wait(500);
  }
  throw new Error(
    `Preview at ${url} not ready within ${timeoutMs}ms (process may have failed to start or port is in use)`,
  );
}

function startPreview() {
  return new Promise((resolveP, rejectP) => {
    const proc = spawn(
      "npx",
      [
        "astro",
        "preview",
        "--ignore-lock",
        "--host",
        PREVIEW_HOST,
        "--port",
        String(PREVIEW_PORT),
      ],
      {
        cwd: REPO_ROOT,
        stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env, HOST: PREVIEW_HOST },
        detached: true,
      },
    );
    let settled = false;

    proc.stdout.on("data", (c) => process.stdout.write(`[preview] ${c}`));
    proc.stderr.on("data", (c) => process.stderr.write(`[preview-err] ${c}`));

    proc.on("exit", (code) => {
      if (!settled) {
        settled = true;
        rejectP(
          new Error(
            `astro preview exited early with code ${code ?? "null"} on ${PREVIEW_URL}`,
          ),
        );
      }
    });

    waitForHttpOk(PREVIEW_URL, PREVIEW_START_TIMEOUT_MS)
      .then(() => {
        if (!settled) {
          settled = true;
          resolveP(proc);
        }
      })
      .catch((err) => {
        if (!settled) {
          settled = true;
          rejectP(err);
        }
      });
  });
}

function stopPreview(proc) {
  if (!proc || !proc.pid) return;
  try {
    process.kill(-proc.pid, "SIGTERM");
  } catch {
    // best-effort
  }
}

async function hideShellUI(page) {
  await page.evaluate((selectors) => {
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el) el.style.display = "none";
    }
  }, HIDE_UI_SELECTORS);
}

async function waitForGameReady(page) {
  await page.waitForFunction(
    () => {
      const c = document.getElementById("canvas");
      if (c) {
        // Pygbag game detection
        const tr = document.getElementById("transfer");
        const ov = document.getElementById("game-loading");
        const ib = document.getElementById("infobox");
        if (!c || !tr || !ov || !ib) return false;
        const ready =
          !!window.__paBootMetrics && !!window.__paBootMetrics["game-ready"];
        const overlayHidden = ov.classList.contains("hidden");
        const canvasSized = c.width > 100 && c.height > 100;
        const canvasVisible = (() => {
          const cs = window.getComputedStyle(c);
          return cs.visibility === "visible" && cs.display !== "none";
        })();
        return ready && overlayHidden && canvasSized && canvasVisible;
      }

      // Web-native (Phaser) game detection
      const gc = document.getElementById("game-container");
      const canvas = gc ? gc.querySelector("canvas") : null;
      const loadingEl = document.getElementById("game-loading");
      if (!gc || !canvas) return false;
      const ready =
        !!window.__paBootMetrics && !!window.__paBootMetrics["game-ready"];
      const overlayHidden = loadingEl
        ? loadingEl.classList.contains("hidden")
        : true;
      const canvasSized = canvas.width > 100 && canvas.height > 100;
      return ready && overlayHidden && canvasSized;
    },
    null,
    { timeout: READY_TIMEOUT_MS, polling: 500 },
  );
}

async function captureDiagnostics(page) {
  const bootMetrics = await page
    .evaluate(() => window.__paBootMetrics)
    .catch(() => null);
  const loadingDetail = await page
    .evaluate(() => {
      const el = document.getElementById("game-loading-detail");
      return el ? el.textContent : null;
    })
    .catch(() => null);
  const canvasState = await page
    .evaluate(() => {
      const c = document.getElementById("canvas");
      if (c) return { w: c.width, h: c.height };
      const gc = document.getElementById("game-container");
      const canvas = gc ? gc.querySelector("canvas") : null;
      return canvas ? { w: canvas.width, h: canvas.height } : null;
    })
    .catch(() => null);
  return { bootMetrics, loadingDetail, canvasState };
}

const THREE_GAMES = {
  "cannonball-clash": {
    ready(state) {
      return (
        state.phase === "playing" &&
        typeof state.rallyCount === "number" &&
        state.rallyCount >= 4 &&
        typeof state.ballX === "number" &&
        state.ballX >= 600 &&
        state.ballX <= 1000
      );
    },
    steer(state) {
      if (
        state.phase === "playing" &&
        typeof state.ballY === "number" &&
        typeof state.playerPosition === "number"
      ) {
        if (state.ballY > state.playerPosition + 25) return "ArrowDown";
        if (state.ballY < state.playerPosition - 25) return "ArrowUp";
      }
      return null;
    },
  },
  "treasure-cove": {
    ready(state) {
      return (
        state.phase === "playing" &&
        state.launched === true &&
        typeof state.score === "number" &&
        state.score >= 300 &&
        typeof state.ballY === "number" &&
        state.ballY >= 420 &&
        state.ballY <= 700
      );
    },
    async steer(state, { tap }) {
      if (state.phase === "game-over") {
        await tap("Enter");
        return null;
      }
      if (state.launched === false) {
        await tap("Space");
      }
      if (typeof state.ballX === "number" && typeof state.boatX === "number") {
        if (state.ballX > state.boatX + 25) return "ArrowRight";
        if (state.ballX < state.boatX - 25) return "ArrowLeft";
      }
      return null;
    },
  },
  "krakens-wake": {
    ready(state) {
      return (
        state.phase === "playing" &&
        state.kraken !== null &&
        state.kraken !== undefined &&
        (state.kraken.phase === "tracking" ||
          state.kraken.phase === "telegraph") &&
        state.lives === 3 &&
        state.safe === 0
      );
    },
    async steer(state, { tap }) {
      if (state.phase === "game-over") {
        await tap("Enter");
      }
      return null;
    },
  },
  "race-to-treasure-island": {
    ready(state) {
      return (
        state.phase === "playing" &&
        state.meS >= 250 &&
        state.hits === 0 &&
        state.rivalS - state.meS >= 8 &&
        state.rivalS - state.meS <= 22
      );
    },
    async steer(state, { tap }) {
      if (state.phase === "game-over") {
        await tap("Enter");
        return null;
      }
      if (state.rivalS - state.meS > 14) {
        return "Space";
      }
      return null;
    },
  },
};

async function captureThreeGame(page, game) {
  const captureState = CAPTURE_STATE[game.id];
  if (captureState?.preSeed) {
    const { key: k, value: v } = captureState.preSeed;
    await page.addInitScript(
      ({ k, v }) => {
        try {
          localStorage.setItem(k, v);
        } catch {
          // localStorage may be blocked.
        }
      },
      { k, v },
    );
  }
  const url = `${PREVIEW_URL}/play/${game.id}/?seed=1`;
  await page.goto(url, {
    waitUntil: "domcontentloaded",
    timeout: 30_000,
  });

  await page.waitForFunction(
    () => typeof window.__pa_game_state_json === "string",
    null,
    { timeout: READY_TIMEOUT_MS, polling: 100 },
  );

  await page.keyboard.press(game.startKey);

  const controls = THREE_GAMES[game.id];
  if (!controls) {
    throw new Error(`No three.js capture config for ${game.id}`);
  }

  let held = null;
  const releaseHeld = async () => {
    if (held) {
      await page.keyboard.up(held);
      held = null;
    }
  };

  let lastTap = 0;
  const tap = async (key) => {
    const now = Date.now();
    if (now - lastTap < 300) return;
    lastTap = now;
    await page.keyboard.press(key);
  };

  const deadline = Date.now() + 90_000;
  try {
    while (Date.now() < deadline) {
      const state = await page.evaluate(() => {
        try {
          return JSON.parse(window.__pa_game_state_json);
        } catch {
          return null;
        }
      });

      if (state && typeof state === "object") {
        if (controls.ready(state)) {
          await releaseHeld();
          return await page.screenshot({ type: "png" });
        }

        const want = (await controls.steer(state, { tap })) ?? null;
        if (want !== held) {
          await releaseHeld();
          if (want) {
            await page.keyboard.down(want);
            held = want;
          }
        }
      } else {
        await releaseHeld();
      }

      await wait(30);
    }
  } finally {
    await releaseHeld();
  }

  throw new Error(
    `Timed out after 90s waiting for a capturable three.js state (${game.id})`,
  );
}

async function captureGame(browser, game) {
  const isPhaser = game.engine === "phaser";
  const screenshotParam = isPhaser ? "?seed=screenshot&screenshot=1" : "";
  const url = `${PREVIEW_URL}/play/${game.id}/${screenshotParam}`;
  const ctx = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    deviceScaleFactor: 1,
    hasTouch: false,
    isMobile: false,
  });
  const page = await ctx.newPage();
  const allowlistedErrors = [];
  const criticalErrors = [];
  page.on("pageerror", (err) =>
    criticalErrors.push(`pageerror: ${err.message}`),
  );
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      const text = msg.text();
      if (ALLOWED_ERROR_PATTERNS.some((p) => p.test(text))) {
        allowlistedErrors.push(text);
      } else {
        criticalErrors.push(`console.error: ${text}`);
      }
    }
  });

  const captureState = CAPTURE_STATE[game.id];

  try {
    if (game.engine === "three") {
      const buf = await captureThreeGame(page, game);
      const outPath = resolve(OUT_DIR, `screenshot-${game.id}.png`);
      await sharp(buf)
        .resize(OUT_W, OUT_H, { fit: "fill" })
        .png({ compressionLevel: 9 })
        .toFile(outPath);
      const s = await stat(outPath);
      console.log(
        `  \u2713 ${game.id}: ${OUT_W}x${OUT_H} ${(s.size / 1024).toFixed(1)} KB`,
      );

      if (allowlistedErrors.length) {
        console.warn(
          `  [allowlisted] ${allowlistedErrors.length} known harmless error(s):`,
        );
        for (const e of allowlistedErrors.slice(0, 3)) console.warn(`    ${e}`);
      }
      return;
    }

    await page.goto(url, {
      waitUntil: "domcontentloaded",
      timeout: 30_000,
    });

    // Unlock audio + create a user gesture for autoplay policy.
    await page.locator("body").click({
      position: { x: 10, y: 10 },
      timeout: 5_000,
    });

    await waitForGameReady(page);
    await hideShellUI(page);
    await page.keyboard.press(game.startKey);
    if (captureState?.waitForState) {
      await waitForCaptureState(
        page,
        captureState.waitForState,
        captureState.stateTimeoutMs ?? 90_000,
      );
      await wait(captureState.postStateDelayMs ?? 0);
    } else {
      await wait(POST_START_SETTLE_MS);
    }
    await hideShellUI(page);

    // Check that the game didn't crash or revert to loading
    const diag = await captureDiagnostics(page);
    if (
      diag.canvasState &&
      (diag.canvasState.w < 100 || diag.canvasState.h < 100)
    ) {
      throw new Error(
        `canvas shrank to ${diag.canvasState.w}x${diag.canvasState.h} after start — game may have crashed`,
      );
    }

    const dataURL = await page.evaluate(() => {
      // Try Pygbag canvas first
      const c = document.getElementById("canvas");
      if (c && c.width >= 100) {
        return c.toDataURL("image/png");
      }
      // Try web-native (Phaser) canvas
      const gc = document.getElementById("game-container");
      const canvas = gc ? gc.querySelector("canvas") : null;
      if (canvas && canvas.width >= 100) {
        return canvas.toDataURL("image/png");
      }
      throw new Error("no sized canvas found to capture");
    });

    const b64 = dataURL.replace(/^data:image\/png;base64,/, "");
    const buf = Buffer.from(b64, "base64");

    const outPath = resolve(OUT_DIR, `screenshot-${game.id}.png`);
    await sharp(buf)
      .resize(OUT_W, OUT_H, { fit: "fill" })
      .png({ compressionLevel: 9 })
      .toFile(outPath);
    const s = await stat(outPath);
    console.log(
      `  \u2713 ${game.id}: ${OUT_W}x${OUT_H} ${(s.size / 1024).toFixed(1)} KB`,
    );

    if (allowlistedErrors.length) {
      console.warn(
        `  [allowlisted] ${allowlistedErrors.length} known harmless error(s):`,
      );
      for (const e of allowlistedErrors.slice(0, 3)) console.warn(`    ${e}`);
    }
  } catch (err) {
    const diag = await captureDiagnostics(page).catch(() => ({}));
    console.error(`  \u2717 failed: ${err.message}`);
    if (diag.bootMetrics) {
      console.error(`    __paBootMetrics: ${JSON.stringify(diag.bootMetrics)}`);
    }
    if (diag.loadingDetail) {
      console.error(`    #game-loading-detail: "${diag.loadingDetail}"`);
    }
    if (diag.canvasState) {
      console.error(`    canvas: ${diag.canvasState.w}x${diag.canvasState.h}`);
    }
    throw err;
  } finally {
    await page.close();
    await ctx.close();
  }
}

/** Poll a published-state expression until true (bounded). */
async function waitForCaptureState(page, expression, timeoutMs) {
  await page.waitForFunction(
    (expr) => {
      const gs = window.PirateArcadeGameState;
      if (!gs) return false;
      try {
        gs.refresh();
        const state = gs.getState();
        return new Function("state", `return (${expr})`)(state) === true;
      } catch {
        return false;
      }
    },
    expression,
    { timeout: timeoutMs, polling: 250 },
  );
}

async function main() {
  const onlyArg = process.argv.find((a) => a.startsWith("--only="));
  const onlyIds = onlyArg
    ? onlyArg
        .slice("--only=".length)
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    : null;
  const targets = onlyIds ? GAMES.filter((g) => onlyIds.includes(g.id)) : GAMES;
  if (onlyIds) {
    const unknown = onlyIds.filter((id) => !GAMES.some((g) => g.id === id));
    if (unknown.length) {
      throw new Error(`Unknown game id(s) for --only: ${unknown.join(", ")}`);
    }
  }
  const distMarker = resolve(
    REPO_ROOT,
    "dist",
    "play",
    "cannonball-clash",
    "index.html",
  );
  if (!existsSync(distMarker)) {
    throw new Error(
      `dist/ missing or stale (${distMarker} not found). Run \`npm run build\` first.`,
    );
  }
  await mkdir(OUT_DIR, { recursive: true });

  console.log(`Starting astro preview at ${PREVIEW_URL} ...`);
  const preview = await startPreview();
  console.log(`Preview ready.`);
  let exitCode = 0;
  try {
    const browser = await chromium.launch({ headless: true });
    try {
      for (const game of targets) {
        console.log(`\n\u2192 ${game.title} (${game.id}, ${game.engine})`);
        await captureGame(browser, game);
      }
    } finally {
      await browser.close();
    }
  } catch (err) {
    console.error(`\n\u2717 capture failed: ${err.message}`);
    exitCode = 1;
  } finally {
    stopPreview(preview);
  }
  process.exit(exitCode);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
