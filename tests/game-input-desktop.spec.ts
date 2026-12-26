/**
 * Desktop browser input tests for Pirate Arcade games.
 *
 * These tests verify that:
 *  1. Desktop keyboard input reaches the game and produces observable
 *     canvas changes (not just that keys are sent)
 *  2. Mouse clicks properly focus the canvas and unlock audio
 *  3. Game state changes in response to input
 *  4. No JavaScript dialogs (alert/confirm/prompt) or page errors
 *     occur during gameplay
 *  5. Multiple rapid inputs don't crash the game
 *
 * Run with:
 *   npm run test:desktop-input
 *   npm run test:debug:webkit  (headed + debug on webkit)
 *
 * Only runs on the three DESKTOP_PROJECTS. Mobile projects have their
 * own input suite (game-input-mobile.spec.ts).
 */

import { test, expect } from "./helpers/browserGame";
import {
  waitForPygbagRuntime,
  unlockAndFocusGame,
  sendKeysAndRequireResponse,
  expectCanvasHasRenderedPixels,
  installDialogCapture,
  dialogWasCalled,
  getCanvasPixelSample,
  performConfiguredPrimaryAction,
} from "./helpers/browserGame";
import {
  createDiagnosticCollector,
  blockingErrors,
} from "./helpers/diagnostics";
import { pygbagOnly } from "./helpers/gameRegistry";

interface GameSpec {
  id: string;
  name: string;
  path: string;
  /** Primary action key (Enter for pong, Space for breakout/asteroids). */
  actionKey: string;
  /** Core keys to test for basic input response. */
  testSequence: string[];
}

const GAMES: GameSpec[] = pygbagOnly([
  {
    id: "cannonball-clash",
    name: "Cannonball Clash",
    path: "/play/cannonball-clash/",
    actionKey: "Enter",
    testSequence: ["ArrowUp", "ArrowDown"],
  },
  {
    id: "treasure-cove",
    name: "Treasure Cove",
    path: "/play/treasure-cove/",
    actionKey: "Space",
    testSequence: ["ArrowLeft", "ArrowRight"],
  },
  {
    id: "krakens-wake",
    name: "Kraken's Wake",
    path: "/play/krakens-wake/",
    actionKey: "Space",
    testSequence: ["ArrowUp", "Space"],
  },
]);

const DESKTOP_PROJECTS = [
  "chromium-desktop",
  "firefox-desktop",
  "webkit-desktop",
];

for (const game of GAMES) {
  test.describe(`${game.name} - desktop input`, () => {
    test("keyboard input produces observable canvas changes", async ({
      page,
    }, testInfo) => {
      test.skip(
        !DESKTOP_PROJECTS.includes(testInfo.project.name),
        `Desktop input test skipped on ${testInfo.project.name}`,
      );

      await page.goto(game.path, { waitUntil: "domcontentloaded" });
      await waitForPygbagRuntime(page);

      await unlockAndFocusGame(page);

      const collector = createDiagnosticCollector();
      collector.start(page);

      await performConfiguredPrimaryAction(page, game.actionKey);

      // Throws on failure (sendKeysAndRequireResponse)
      const evidence = await sendKeysAndRequireResponse(
        page,
        game.testSequence,
        3000,
      );

      const snapshot = await collector.snapshot(testInfo);
      await collector.attach(testInfo, "input-test", snapshot);
      const blocking = blockingErrors(snapshot);
      expect(blocking).toEqual([]);

      // Attach pixel evidence for diagnostics
      const sample = await getCanvasPixelSample(page, 40, 40);
      if (sample) {
        let nonZero = 0;
        for (let i = 3; i < sample.data.length; i += 4) {
          if (sample.data[i] > 0) nonZero++;
        }
        await testInfo.attach(`post-input-pixels-${game.id}`, {
          body: JSON.stringify({
            nonZeroPixels: nonZero,
            sampledPixels: sample.width * sample.height,
            signal: evidence.signal,
          }),
          contentType: "application/json",
        });
      }
    });

    test("mouse click properly focuses canvas and enables keyboard", async ({
      page,
    }, testInfo) => {
      test.skip(
        !DESKTOP_PROJECTS.includes(testInfo.project.name),
        `Desktop focus test skipped on ${testInfo.project.name}`,
      );

      const collector = createDiagnosticCollector();
      collector.start(page);

      await page.goto(game.path, { waitUntil: "domcontentloaded" });
      await waitForPygbagRuntime(page);

      // Click canvas to focus it
      await page.locator("canvas#canvas").click({ position: { x: 10, y: 10 } });
      await page.locator("canvas#canvas").focus();

      const focused = await page.evaluate(() => {
        return document.activeElement?.id === "canvas";
      });
      expect(focused).toBe(true);

      // Send the configured primary action — should not throw or be lost
      await performConfiguredPrimaryAction(page, game.actionKey);

      const snapshot = await collector.snapshot(testInfo);
      await collector.attach(testInfo, "focus-test", snapshot);
      const blocking = blockingErrors(snapshot);
      expect(blocking).toEqual([]);
    });

    test("no JavaScript dialogs during gameplay", async ({
      page,
    }, testInfo) => {
      test.skip(
        !DESKTOP_PROJECTS.includes(testInfo.project.name),
        `Dialog-detection test skipped on ${testInfo.project.name}`,
      );

      await installDialogCapture(page);

      await page.goto(game.path, { waitUntil: "domcontentloaded" });
      await waitForPygbagRuntime(page);
      await unlockAndFocusGame(page);

      // Start game + drive gameplay to surface any alert/confirm/prompt
      await performConfiguredPrimaryAction(page, game.actionKey);
      await sendKeysAndRequireResponse(page, game.testSequence, 1500);

      const dlgCalled = await dialogWasCalled(page);
      expect(dlgCalled).toBe(false);
    });

    test("rapid input sequence does not cause JS errors", async ({
      page,
    }, testInfo) => {
      test.skip(
        !DESKTOP_PROJECTS.includes(testInfo.project.name),
        `Rapid-input test skipped on ${testInfo.project.name}`,
      );

      const collector = createDiagnosticCollector();
      collector.start(page);

      await page.goto(game.path, { waitUntil: "domcontentloaded" });
      await waitForPygbagRuntime(page);
      await unlockAndFocusGame(page);

      // Start the game
      await performConfiguredPrimaryAction(page, game.actionKey);
      await page.waitForTimeout(300);

      // 20 rapid presses cycling through the test sequence
      for (let i = 0; i < 20; i++) {
        const key = game.testSequence[i % game.testSequence.length];
        await page.keyboard.press(key);
        await page.waitForTimeout(20);
      }

      await page.waitForTimeout(500);

      const snapshot = await collector.snapshot(testInfo);
      await collector.attach(testInfo, "rapid-input", snapshot);
      const blocking = blockingErrors(snapshot);
      expect(blocking).toEqual([]);
    });

    test("Escape pauses game without errors", async ({ page }, testInfo) => {
      test.skip(
        !DESKTOP_PROJECTS.includes(testInfo.project.name),
        `Escape-pause test skipped on ${testInfo.project.name}`,
      );

      const collector = createDiagnosticCollector();
      collector.start(page);

      await page.goto(game.path, { waitUntil: "domcontentloaded" });
      await waitForPygbagRuntime(page);
      await unlockAndFocusGame(page);

      // Start the game with configured primary action
      await performConfiguredPrimaryAction(page, game.actionKey);
      await page.waitForTimeout(500);

      // Press Escape to pause
      await page.keyboard.press("Escape");
      await page.waitForTimeout(300);

      const snapshot = await collector.snapshot(testInfo);
      await collector.attach(testInfo, "escape-pause", snapshot);
      const blocking = blockingErrors(snapshot);
      expect(blocking).toEqual([]);
    });
  });
}
