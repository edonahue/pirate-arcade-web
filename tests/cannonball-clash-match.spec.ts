import { test, expect, type Page } from "@playwright/test";

const GAME_PATH = "/play/cannonball-clash/";

type GameState = {
  phase?: string;
  playerPosition?: number;
  ballSpeed?: number;
  ballX?: number;
  ballY?: number;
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

async function waitForMenu(page: Page): Promise<void> {
  await expect.poll(async () => (await readState(page))?.phase).toBe("menu");
}

async function startGame(page: Page): Promise<void> {
  await page.locator("#start").click();
  await expect.poll(async () => (await readState(page))?.phase).toBe("playing");
}

test.describe("Cannonball Clash (three.js)", () => {
  test("page loads without python requests, no page errors, and ball has speed after start", async ({
    page,
  }) => {
    const badRequests: string[] = [];
    const pageErrors: string[] = [];

    page.on("request", (request) => {
      const url = request.url().toLowerCase();
      if (
        url.includes("pygame") ||
        url.includes("pygbag") ||
        url.includes(".tar.gz") ||
        url.includes(".apk")
      ) {
        badRequests.push(request.url());
      }
    });
    page.on("pageerror", (error) => {
      pageErrors.push(String(error));
    });

    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await waitForMenu(page);

    await page.locator("#start").click();
    await expect
      .poll(async () => (await readState(page))?.ballSpeed ?? 0)
      .toBeGreaterThan(0);

    expect(badRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("Enter starts a match", async ({ page }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await waitForMenu(page);

    await page.keyboard.press("Enter");

    await expect
      .poll(async () => (await readState(page))?.phase)
      .toBe("playing");
  });

  test("ArrowDown moves the ship one way and ArrowUp moves it back", async ({
    page,
  }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await startGame(page);

    const before = (await readState(page))?.playerPosition ?? 0;

    await page.keyboard.down("ArrowDown");
    try {
      await expect
        .poll(async () => (await readState(page))?.playerPosition ?? 0)
        .toBeGreaterThan(before);
    } finally {
      await page.keyboard.up("ArrowDown");
    }

    const afterDown = (await readState(page))?.playerPosition ?? 0;

    await page.keyboard.up("ArrowDown");
    await page.keyboard.down("ArrowUp");
    try {
      await expect
        .poll(async () => (await readState(page))?.playerPosition ?? 0)
        .toBeLessThan(afterDown);
    } finally {
      await page.keyboard.up("ArrowUp");
    }
  });

  test("touch slide on the canvas moves the ship along the correct axis", async ({
    page,
  }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await startGame(page);

    const box = await page.locator("#game-canvas").boundingBox();
    if (!box) throw new Error("canvas has no bounding box");

    const tall = box.height > box.width;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const step = 40;
    const before = (await readState(page))?.playerPosition ?? 0;

    await page.locator("#game-canvas").dispatchEvent("pointerdown", {
      pointerId: 1,
      pointerType: "touch",
      isPrimary: true,
      clientX: cx,
      clientY: cy,
      button: 0,
      buttons: 1,
      bubbles: true,
    });

    for (let i = 1; i <= 6; i++) {
      await page.locator("#game-canvas").dispatchEvent("pointermove", {
        pointerId: 1,
        pointerType: "touch",
        isPrimary: true,
        clientX: tall ? cx + step * i : cx,
        clientY: tall ? cy : cy + step * i,
        button: 0,
        buttons: 1,
        bubbles: true,
      });
    }

    await expect
      .poll(async () => (await readState(page))?.playerPosition ?? 0)
      .toBeGreaterThan(before);

    await page.locator("#game-canvas").dispatchEvent("pointerup", {
      pointerId: 1,
      pointerType: "touch",
      isPrimary: true,
      clientX: tall ? cx + step * 6 : cx,
      clientY: tall ? cy : cy + step * 6,
      button: 0,
      buttons: 0,
      bubbles: true,
    });
  });

  test("Escape pauses, ball stays put for half a second, Continue resumes", async ({
    page,
  }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await startGame(page);

    await expect
      .poll(async () => (await readState(page))?.ballSpeed ?? 0)
      .toBeGreaterThan(0);

    await page.keyboard.press("Escape");

    await expect(page.locator("#menu")).toBeVisible();
    await expect
      .poll(async () => (await readState(page))?.phase)
      .toBe("paused");

    const paused = await readState(page);
    const pausedX = paused?.ballX;
    const pausedY = paused?.ballY;

    await page.waitForTimeout(500);

    const still = await readState(page);
    expect(still?.ballX).toBe(pausedX);
    expect(still?.ballY).toBe(pausedY);

    await page.locator("#continue").click();

    await expect(page.locator("#menu")).toBeHidden();
    await expect
      .poll(async () => (await readState(page))?.phase)
      .toBe("playing");

    await expect
      .poll(async () => {
        const s = await readState(page);
        return s?.ballX !== pausedX || s?.ballY !== pausedY;
      })
      .toBe(true);
  });

  test("chosen level is still chosen after reload", async ({ page }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await waitForMenu(page);

    await page.locator('#levels button[data-level="hard"]').click();
    await expect(
      page.locator('#levels button[data-level="hard"]'),
    ).toHaveAttribute("aria-pressed", "true");

    await page.reload({ waitUntil: "domcontentloaded" });
    await waitForMenu(page);

    await expect(
      page.locator('#levels button[data-level="hard"]'),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(
      page.locator('#levels button[data-level="medium"]'),
    ).toHaveAttribute("aria-pressed", "false");
  });

  test("best rally saved under pa-cannonball-rally is shown in #best", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem("pa-cannonball-rally", "7");
    });

    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await waitForMenu(page);

    const best = page.locator("#best");
    await expect(best).toBeVisible();
    await expect(best).toContainText("7");
  });

  test("pause button and then the way back lead to /", async ({ page }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await startGame(page);

    await page.locator("#pause").click();
    await expect(page.locator("#menu")).toBeVisible();

    await page.locator("#leave").click();
    await expect(page).toHaveURL((url) => new URL(url).pathname === "/");
  });
});
