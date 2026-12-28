import { test, expect, type Page } from "@playwright/test";

type GameState = {
  phase?: string;
  score?: number;
  lives?: number;
};

type Game = {
  path: string;
  bestKey: string;
  testWave?: boolean;
  lose: (page: Page) => Promise<void>;
};

async function readState(page: Page): Promise<GameState | null> {
  return page.evaluate(() => {
    const raw = (window as unknown as { __pa_game_state_json?: string })
      .__pa_game_state_json;
    if (typeof raw !== "string") return null;
    try {
      return JSON.parse(raw) as GameState;
    } catch {
      return null;
    }
  });
}

async function go(page: Page, frames: number): Promise<void> {
  await page.evaluate((count) => {
    const run = (window as unknown as { __go?: (n: number) => void }).__go;
    if (typeof run === "function") {
      run(count);
    }
  }, frames);
}

async function installClock(page: Page, withTestWave: boolean): Promise<void> {
  await page.addInitScript(
    ({ wave }) => {
      let time = 0;
      let callbacks: FrameRequestCallback[] = [];

      window.requestAnimationFrame = (
        callback: FrameRequestCallback,
      ): number => {
        callbacks.push(callback);
        return callbacks.length;
      };
      window.cancelAnimationFrame = (): void => {};
      performance.now = () => time;

      const noop = (): void => {};
      if (typeof WebGL2RenderingContext !== "undefined") {
        const proto = WebGL2RenderingContext.prototype as unknown as Record<
          string,
          unknown
        >;
        for (const name of [
          "drawElements",
          "drawArrays",
          "drawElementsInstanced",
          "drawArraysInstanced",
        ]) {
          proto[name] = noop;
        }
      }

      const phase = (): string => {
        const raw = (window as unknown as { __pa_game_state_json?: string })
          .__pa_game_state_json;
        if (typeof raw !== "string") return "";
        try {
          const parsed = JSON.parse(raw) as { phase?: unknown };
          return typeof parsed.phase === "string" ? parsed.phase : "";
        } catch {
          return "";
        }
      };

      (window as unknown as { __go?: (n: number) => void }).__go = (
        frames: number,
      ): void => {
        for (let i = 0; i < frames; i += 1) {
          time += 1000 / 60;
          const pending = callbacks;
          callbacks = [];
          for (const callback of pending) {
            callback(time);
          }
          if (phase() === "game-over") {
            return;
          }
        }
      };

      if (wave) {
        try {
          if (sessionStorage.getItem("pa-game-over-wave") === null) {
            sessionStorage.setItem("pa-game-over-wave", "1");
            localStorage.setItem("pa-kraken-test-wave", "9");
          }
        } catch {
          // Storage may be blocked.
        }
      }
    },
    { wave: withTestWave },
  );
}

async function waitForMenu(page: Page): Promise<void> {
  await expect
    .poll(async () => {
      await go(page, 1);
      return (await readState(page))?.phase;
    })
    .toBe("menu");
}

async function openGame(page: Page, game: Game): Promise<void> {
  await installClock(page, game.testWave === true);
  await page.goto(game.path, { waitUntil: "domcontentloaded" });
  await waitForMenu(page);
}

async function startGame(page: Page): Promise<void> {
  await page.locator("#start").click();
  await go(page, 2);
  await expect.poll(async () => (await readState(page))?.phase).toBe("playing");
}

async function reloadToMenu(page: Page): Promise<void> {
  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForMenu(page);
}

async function loseTreasureCove(page: Page): Promise<void> {
  for (let i = 0; i < 150; i += 1) {
    await page.keyboard.press("Space");
    await go(page, 200);
    if ((await readState(page))?.phase === "game-over") {
      return;
    }
  }
  throw new Error("Treasure Cove did not end");
}

async function loseKrakensWake(page: Page): Promise<void> {
  await page.keyboard.down("Space");
  await page.keyboard.down("ArrowLeft");
  try {
    for (let i = 0; i < 150; i += 1) {
      await go(page, 200);
      if ((await readState(page))?.phase === "game-over") {
        return;
      }
    }
  } finally {
    await page.keyboard.up("Space");
    await page.keyboard.up("ArrowLeft");
  }
  throw new Error("Kraken's Wake did not end");
}

const GAMES: Game[] = [
  {
    path: "/play/treasure-cove/",
    bestKey: "pa-treasure-score",
    lose: loseTreasureCove,
  },
  {
    path: "/play/krakens-wake/",
    bestKey: "pa-kraken-best",
    testWave: true,
    lose: loseKrakensWake,
  },
];

test.describe("game over in three.js games", () => {
  for (const game of GAMES) {
    test(`${game.path} keeps a best score over a reload and ignores a worse game`, async ({
      page,
    }) => {
      await openGame(page, game);
      await startGame(page);
      await game.lose(page);

      await expect
        .poll(async () => (await readState(page))?.phase)
        .toBe("game-over");
      const first = await readState(page);
      const score = first?.score ?? 0;
      expect(score).toBeGreaterThan(0);
      await expect(page.locator("#result-best")).toHaveText("A new best!");

      await reloadToMenu(page);
      await expect(page.locator("#best")).toContainText(String(score));

      await page.evaluate(({ key }) => localStorage.setItem(key, "999999"), {
        key: game.bestKey,
      });
      await reloadToMenu(page);
      await startGame(page);
      await game.lose(page);

      await expect
        .poll(async () => (await readState(page))?.phase)
        .toBe("game-over");
      await expect(page.locator("#result-best")).toContainText("999999");
      expect(
        await page.evaluate(({ key }) => localStorage.getItem(key), {
          key: game.bestKey,
        }),
      ).toBe("999999");
    });

    test(`${game.path} keeps a lost game when the screen is turned`, async ({
      page,
    }) => {
      await openGame(page, game);
      await startGame(page);
      await game.lose(page);

      await expect
        .poll(async () => (await readState(page))?.phase)
        .toBe("game-over");
      const before = await readState(page);
      const resultText = await page.locator("#result").textContent();

      const viewport = page.viewportSize() ?? {
        width: await page.evaluate(() => window.innerWidth),
        height: await page.evaluate(() => window.innerHeight),
      };
      await page.setViewportSize({
        width: viewport.height,
        height: viewport.width,
      });
      for (let i = 0; i < 30; i += 1) {
        await go(page, 1);
      }

      const after = await readState(page);
      expect(after?.phase).toBe("game-over");
      expect(after?.score).toBe(before?.score);
      expect(after?.lives).toBe(before?.lives);
      await expect(page.locator("#result")).toBeVisible();
      expect(await page.locator("#result").textContent()).toBe(resultText);
      await expect(page.locator("#start")).toBeVisible();
    });
  }
});
