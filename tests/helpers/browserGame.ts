/**
 * Browser game test helpers for Pirate Arcade Pygbag/WASM games.
 *
 * These helpers exist to catch:
 *  - JavaScript console errors (EvalError, CSP violations, fetch failures)
 *  - Page errors and unhandled promise rejections
 *  - Network failures for WASM, tar.gz, and other critical game assets
 *  - Pygbag runtime startup problems
 *  - Canvas rendering issues
 *  - Touch control wiring problems
 *  - Rotate-device overlay issues
 *
 * They intentionally do NOT depend on exact scores or exact animation
 * frames. Tests should remain stable across small game tweaks.
 *
 * For diagnostics collection (errors, requests, CSP, etc.), use
 * tests/helpers/diagnostics.ts (createDiagnosticCollector, blockingErrors).
 */

import { test, expect, type Page } from "@playwright/test";

export interface FailedRequest {
  url: string;
  failureText: string;
}

export interface BadResponse {
  url: string;
  status: number;
  statusText: string;
}

/**
 * Wait for the Pygbag runtime to finish booting. We use multiple
 * independent signals because pygbag internals have changed across
 * versions and we don't want to be brittle:
 *
 *  - canvas#canvas, #infobox, #transfer exist in the DOM
 *  - #transfer is hidden (Python started custom_site setup)
 *  - canvas is visible and has reasonable dimensions (>10x10)
 *  - PirateArcadeLoading.getState().ready === true
 *
 * Total wait is up to ~180s. The function returns once *any* of
 * these signals indicates the runtime is up, whichever comes first.
 */
export async function waitForPygbagRuntime(page: Page): Promise<void> {
  // Confirm the static DOM is wired up
  await Promise.all([
    page.waitForSelector("canvas#canvas", {
      state: "attached",
      timeout: 15000,
    }),
    page.waitForSelector("#infobox", { state: "attached", timeout: 15000 }),
    page.waitForSelector("#transfer", { state: "attached", timeout: 15000 }),
  ]);

  // Wait for one of the runtime signals. The infobox is now hidden
  // by default (aria-hidden="true", display:none). We rely on:
  //   1. PirateArcadeLoading.getState().ready === true (preferred)
  //   2. Canvas resized to real game dimensions (>10x10)
  await page.waitForFunction(
    () => {
      const c = document.getElementById("canvas") as HTMLCanvasElement | null;
      const tr = document.getElementById("transfer");
      const ib = document.getElementById("infobox");

      if (!c || !tr || !ib) return false;

      // Error state — set a global flag for the outer function to
      // detect and throw.
      const pal = (window as any).PirateArcadeLoading;
      if (pal && typeof pal.getState === "function") {
        const st = pal.getState();
        if (st.errored) {
          (window as any).__pygbagError = "PirateArcadeLoading error state";
          return false;
        }
        if (st.ready === true) return true;
      }

      // Canvas has been resized to real game dimensions. This is
      // the most reliable signal because it only happens once the
      // game has set up pygame's display mode.
      if (c.width > 10 && c.height > 10) {
        const cs = window.getComputedStyle(c);
        if (cs.visibility === "visible" && cs.display !== "none") return true;
      }

      // #transfer hidden = custom_site started. We treat this as
      // a WEAK signal (not sufficient on its own) because Pygbag's
      // custom_onload can set transfer.hidden before the game has
      // actually started. The canvas size or loading API must also
      // happen for the test to proceed.
      return false;
    },
    { timeout: 180000, polling: 500 },
  );

  // After waitForFunction completes (by canvas size, loading API,
  // or timeout), check whether it was because of an error state.
  const pygbagError = await page.evaluate(
    () => (window as any).__pygbagError as string | undefined,
  );
  if (pygbagError) {
    throw new Error(
      `Game runtime entered error state. Infobox content: "${pygbagError}". ` +
        `This may indicate a failed Pygbag startup, missing CDN assets, or a ` +
        `runtime exception. Check the diagnostics report for blocking errors.`,
    );
  }
}

/**
 * Hold a single button by dispatching real production pointer events
 * against the resolved locator. This is the canonical helper for
 * regression tests that need to exercise `mobile-controls.js` with
 * the exact event names and payload iOS Safari uses.
 *
 * Unlike `dispatchTouchSequence`, this helper resolves a Playwright
 * `Locator` (not just a CSS selector), so it can target a specific
 * `.btn-*` button. It also reads the button's bounding box to set
 * `clientX` / `clientY` to the button's center, matching the
 * coordinates a real touch would have.
 *
 * After the up, optionally fires `lostpointercapture`,
 * `pointercancel`, and `pointerleave` to exercise the full
 * teardown path (matches the iPhone 16 Pro Max Safari bug).
 */
export async function pointerHoldButton(
  page: Page,
  selector: string,
  holdMs: number = 150,
  options: {
    fireLostPointerCapture?: boolean;
  } = {},
): Promise<void> {
  const locator = page.locator(selector).first();
  await expect(locator).toBeVisible();

  const box = await locator.boundingBox();
  if (!box) {
    throw new Error(`No bounding box for ${selector}`);
  }

  const clientX = box.x + box.width / 2;
  const clientY = box.y + box.height / 2;

  await locator.dispatchEvent("pointerdown", {
    pointerId: 1,
    pointerType: "touch",
    isPrimary: true,
    clientX,
    clientY,
    button: 0,
    buttons: 1,
    bubbles: true,
    cancelable: true,
  });

  await page.waitForTimeout(holdMs);

  await locator.dispatchEvent("pointerup", {
    pointerId: 1,
    pointerType: "touch",
    isPrimary: true,
    clientX,
    clientY,
    button: 0,
    buttons: 0,
    bubbles: true,
    cancelable: true,
  });

  if (options.fireLostPointerCapture ?? true) {
    await locator.dispatchEvent("lostpointercapture", {
      pointerId: 1,
      pointerType: "touch",
      isPrimary: true,
      bubbles: true,
      cancelable: false,
    });
    await locator.dispatchEvent("pointercancel", {
      pointerId: 1,
      pointerType: "touch",
      isPrimary: true,
      bubbles: true,
      cancelable: false,
    });
    await locator.dispatchEvent("pointerleave", {
      clientX,
      clientY,
      pointerId: 1,
      pointerType: "touch",
      isPrimary: true,
      bubbles: true,
      cancelable: false,
    });
  }
}

/**
 * Get a snapshot of current canvas pixel data for change detection.
 */
export async function getCanvasPixelSample(
  page: Page,
  sampleWidth: number = 20,
  sampleHeight: number = 20,
): Promise<{ data: Uint8ClampedArray; width: number; height: number } | null> {
  return page.evaluate(
    ({ sampleWidth, sampleHeight }) => {
      const c = document.getElementById("canvas") as HTMLCanvasElement | null;
      if (!c) return null;

      const ctx = c.getContext("2d");
      if (!ctx) return null;

      const w = Math.min(c.width, sampleWidth);
      const h = Math.min(c.height, sampleHeight);
      if (w < 1 || h < 1) return null;

      try {
        return ctx.getImageData(0, 0, w, h);
      } catch {
        return null;
      }
    },
    { sampleWidth, sampleHeight },
  );
}

/**
 * Read PirateArcadeInput debug log from the page.
 */
export async function readPirateInputDebug(
  page: Page,
): Promise<{ events: any[]; bridgeCalls: any[]; domEvents: any[] }> {
  return page.evaluate(() => {
    const d = (window as any).__paInputDebug;
    if (!d) return { events: [], bridgeCalls: [], domEvents: [] };
    return {
      events: d.events,
      bridgeCalls: d.bridgeCalls,
      domEvents: d.domEvents,
    };
  });
}

export interface ArcadeGameState {
  gameId: string;
  phase:
    | "loading"
    | "menu"
    | "ready"
    | "playing"
    | "paused"
    | "round-over"
    | "game-over"
    | "error";
  score?: number;
  secondaryScore?: number;
  playerPosition?: number;
  secondaryPosition?: number;
  actionReady?: boolean;
  projectileCount?: number;
  lives?: number;
  ballLaunched?: boolean;
  updatedAt?: number;
  ballSpeed?: number;
  shipAngle?: number;
  shipSpeed?: number;
  stage?: number;
  recoveredErrorCount?: number;
  lastRecoveredPhase?: string;
  maxStage?: number;
  ballsActive?: number;
  ballSpeeds?: number[];
  underlyingBallSpeed?: number;
  effectiveBallSpeed?: number;
  initialBallSpeed?: number;
  maxBallSpeed?: number;
  bricksRemaining?: number;
  standardBricksRemaining?: number;
  reinforcedBricksRemaining?: number;
  powderKegsRemaining?: number;
  treasureBricksRemaining?: number;
  fallingPickupCount?: number;
  lastPickupType?: string;
  widePaddleActive?: boolean;
  widePaddleRemainingMs?: number;
  slowMotionActive?: boolean;
  slowMotionRemainingMs?: number;
  stageTransitionActive?: boolean;
  round?: number;
  roundPhase?: string;
  brickDestructionCounts?: Record<string, number>;
  pickupHistory?: string[];
  lastBreachSize?: number;
  rallyCount?: number;
  currentRally?: number;
  longestRally?: number;
  rallyTier?: number;
  powerupType?: string;
  aiShrinkActive?: boolean;
  aiShrinkRemainingMs?: number;
  aiDifficulty?: number;
  playerPaddleHeight?: number;
  ballX?: number;
  ballY?: number;
  bestScore?: number;
  bestRally?: number;
  newBest?: boolean;
  wave?: number;
  bossActive?: boolean;
  bossPhase?: string;
  bossHp?: number;
  bossMaxHp?: number;
  bossX?: number;
  bossY?: number;
}

/**
 * Read the shared gameplay state from the page.
 * For Pygbag games, this reads via PirateArcadeGameState or the Python bridge.
 * For web-native games (Race), it reads window.__pa_game_state_json directly.
 */
export async function readGameState(
  page: Page,
): Promise<ArcadeGameState | null> {
  return page.evaluate(() => {
    // Try the shared PirateArcadeGameState API first (available in Pygbag shells)
    if ((window as any).PirateArcadeGameState) {
      (window as any).PirateArcadeGameState.refresh();
      return (window as any).PirateArcadeGameState.getState();
    }
    // Fallback: direct JSON (set by web-native games like Race)
    const direct = (window as any).__pa_game_state_json;
    if (typeof direct === "string") {
      try {
        return JSON.parse(direct);
      } catch {
        return null;
      }
    }
    // Last resort: read via Python bridge
    try {
      (window as any).python?.PyRun_SimpleString?.(
        "import json, builtins\n" +
          'open("/tmp/_pa_gs.json","w").write(getattr(builtins,"__pa_game_state_json","{}"))',
      );
      const raw = (window as any).python?.FS?.readFile?.("/tmp/_pa_gs.json", {
        encoding: "utf8",
      });
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
}

/** Assert that a game phase transition occurs within a timeout. */
export async function expectGamePhase(
  page: Page,
  expectedPhase: string,
  timeout = 15000,
): Promise<void> {
  await expect
    .poll(async () => (await readGameState(page))?.phase, {
      timeout,
      message: `expected phase "${expectedPhase}"`,
    })
    .toBe(expectedPhase);
}

/**
 * Dispatch a touch-style drag across viewport points.
 * Fires pointerdown at the first point, then pointermove at each
 * intermediate point (if any), then pointerup at the final point.
 * All coordinates are absolute viewport positions (clientX/Y).
 */
export async function pointerTouchDrag(
  page: Page,
  points: { x: number; y: number }[],
  options?: { selector?: string; moveSteps?: number },
): Promise<void> {
  if (points.length < 2) throw new Error("Need at least 2 points for a drag");
  const selector = options?.selector ?? "#touch-overlay";
  const moveSteps = options?.moveSteps ?? 5;

  // pointerdown at first point
  const start = points[0];
  await page.dispatchEvent(selector, "pointerdown", {
    clientX: start.x,
    clientY: start.y,
    pointerId: 1,
    pointerType: "touch",
    isPrimary: true,
    button: 0,
    buttons: 1,
    pressure: 0.5,
    bubbles: true,
    cancelable: true,
  });

  // pointermove along intermediate points
  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    await page.dispatchEvent(selector, "pointermove", {
      clientX: p.x,
      clientY: p.y,
      pointerId: 1,
      pointerType: "touch",
      isPrimary: true,
      button: 0,
      buttons: 1,
      pressure: 0.5,
      bubbles: true,
      cancelable: true,
    });
    await page.waitForTimeout(30);
  }

  // pointerup at final point
  const end = points[points.length - 1];
  await page.dispatchEvent(selector, "pointerup", {
    clientX: end.x,
    clientY: end.y,
    pointerId: 1,
    pointerType: "touch",
    isPrimary: true,
    button: 0,
    buttons: 0,
    pressure: 0,
    bubbles: true,
    cancelable: true,
  });
}

// ── State-driven game helpers ──────────────────────────────────
//
// These helpers prefer game-state deltas over bridge-count or
// canvas-digest signals:
//   - Bridge-count proves input delivery, not game behavior.
//   - Canvas-digest proves rendering changed, not correct behavior.
//   - Gameplay tests should prefer explicit game-state deltas.

/**
 * Wait for the game phase to reach a specific value.
 * Uses bounded polling on PirateArcadeGameState.
 * Attaches state on failure for diagnostics.
 */
export async function waitForGamePhase(
  page: Page,
  expectedPhase: string,
  timeoutMs: number = 15000,
): Promise<void> {
  try {
    await expect
      .poll(async () => (await readGameState(page))?.phase, {
        timeout: timeoutMs,
        message: `waitForGamePhase: expected "${expectedPhase}"`,
      })
      .toBe(expectedPhase);
  } catch (e) {
    const gs = await readGameState(page);
    const ls = await page.evaluate(() =>
      (window as any).PirateArcadeLoading?.getState?.(),
    );
    const lc = await page.evaluate(() =>
      (window as any).PirateArcadeLifecycle?.getState?.(),
    );
    throw new Error(
      `waitForGamePhase failed. Expected phase "${expectedPhase}". ` +
        `Current state: ${JSON.stringify(gs)}. ` +
        `Loading: ${JSON.stringify(ls)}. ` +
        `Lifecycle: ${JSON.stringify(lc)}. URL: ${page.url()}.`,
    );
  }
}

/**
 * Wait until a predicate over game state returns true.
 * predicateSource is a string of JS source that receives
 * (state) and must return boolean.
 */
export async function waitForGameStatePredicate(
  page: Page,
  predicateSource: string,
  timeoutMs: number = 15000,
): Promise<void> {
  // Support both arrow-function form ("state => ...") and raw expression ("state.phase === 'paused'").
  // new Function("state", code) creates function(state) { code } — without "return" the
  // arrow-function expression is evaluated but not invoked, always returning undefined.
  let expr = predicateSource;
  if (expr.startsWith("state =>")) {
    expr = expr.replace(/^state\s*=>\s*/, "");
  }
  const body = "return " + expr;
  try {
    await expect
      .poll(
        async () => {
          const state = await readGameState(page);
          return new Function("state", body)(state) as boolean;
        },
        {
          timeout: timeoutMs,
          message: `waitForGameStatePredicate: "${predicateSource}"`,
        },
      )
      .toBe(true);
  } catch (e) {
    const gs = await readGameState(page);
    throw new Error(
      `waitForGameStatePredicate failed. Predicate: "${predicateSource}". ` +
        `Current state: ${JSON.stringify(gs)}. URL: ${page.url()}.`,
    );
  }
}

/**
 * Press a key down, wait holdMs, then release the key.
 * Always releases key in a finally block.
 */
export async function pressKeyDownUp(
  page: Page,
  key: string,
  holdMs: number = 200,
): Promise<void> {
  await page.keyboard.down(key);
  try {
    await page.waitForTimeout(holdMs);
  } finally {
    await page.keyboard.up(key);
  }
}

/**
 * Start a game from its menu by pressing actionKey.
 * Waits for phase === "playing" after the action.
 */
export async function startGameFromMenu(
  page: Page,
  actionKey: string = "Space",
  timeoutMs: number = 15000,
): Promise<void> {
  await page.locator("canvas#canvas").click({ position: { x: 10, y: 10 } });
  await page.locator("canvas#canvas").focus();
  await page.waitForTimeout(200);
  await pressKeyDownUp(page, actionKey, 300);
  await waitForGamePhase(page, "playing", timeoutMs);
}

/**
 * Hold a key until a game-state predicate becomes true.
 * Always releases all keys in a finally block.
 */
/**
 * Keys that the DOM event system (page.keyboard.down) fails to
 * reliably deliver to Pygbag's SDL event queue in headless
 * Playwright. Use the Python bridge (PirateArcadeInput) instead.
 *
 * Note: The bridge delivers the key event to the game's
 * _handle_key method, but downstream state publication
 * (PirateArcadeGameState phase changes) is not always
 * observable in headless Playwright. Use Python unit tests
 * for deterministic state-machine verification of pause/escape
 * semantics.
 */
const BRIDGE_KEYS = new Set(["Escape"]);

export async function holdKeyUntilState(
  page: Page,
  key: string,
  predicateSource: string,
  timeoutMs: number = 10000,
): Promise<void> {
  await page.evaluate(() => {
    document.getElementById("canvas")?.focus();
  });

  const useBridge = BRIDGE_KEYS.has(key);

  if (useBridge) {
    // Python bridge bypasses DOM event system — call PirateArcadeInput.keyDown
    await page.evaluate((k) => {
      (window as any).PirateArcadeInput?.keyDown(k);
    }, key);
  } else {
    await page.keyboard.down(key);
  }

  try {
    await waitForGameStatePredicate(page, predicateSource, timeoutMs);
  } finally {
    if (useBridge) {
      await page.evaluate((k) => {
        (window as any).PirateArcadeInput?.keyUp(k);
      }, key);
    } else {
      await page.keyboard.up(key);
    }
  }
}

/**
 * Assert that the game has no runtime errors by checking:
 * - PirateArcadeLoading.errored === false
 * - recoveredErrorCount === 0 (for Kraken's Wake)
 * - No page error events (if accessible)
 */
export async function expectNoRuntimeErrors(page: Page): Promise<void> {
  const ls = await page.evaluate(() =>
    (window as any).PirateArcadeLoading?.getState?.(),
  );
  expect(ls?.errored).toBe(false);

  const gs = await readGameState(page);
  if (gs && "recoveredErrorCount" in gs) {
    expect((gs as any).recoveredErrorCount).toBe(0);
  }
}

/**
 * Dead-runtime invariant: a Pygbag game whose run() coroutine has completed
 * (boot stage "game-exited") while the browser is still on its game page
 * with no exit navigation in flight is stranded — the canvas is frozen and
 * no input can revive it. Fails with full diagnostics.
 */
export async function expectNoStrandedGameRuntime(
  page: Page,
  gameId: string,
): Promise<void> {
  const snap = await page.evaluate(() => ({
    url: location.pathname,
    stage: (window as any).PirateArcadeMetrics?.getBootStage?.() ?? null,
    lifecycle: (window as any).PirateArcadeLifecycle?.getState?.() ?? null,
    gameState: (window as any).PirateArcadeGameState?.getState?.() ?? null,
    loading: (window as any).PirateArcadeLoading?.getState?.() ?? null,
  }));
  const stranded =
    snap.stage === "game-exited" &&
    snap.url === `/play/${gameId}/` &&
    snap.lifecycle?.navigationDone === false;
  expect(
    stranded,
    `stranded game runtime on /play/${gameId}/: ${JSON.stringify(snap)}`,
  ).toBe(false);
}

export { test, expect };
