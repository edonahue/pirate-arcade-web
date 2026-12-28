import { test, expect, type Page } from "@playwright/test";

const GAME_PATH = "/play/krakens-wake/";

type GameState = {
  phase?: string;
  score?: number;
  lives?: number;
  wave?: number;
  shipX?: number;
  shipY?: number;
  shipAngle?: number;
  balls?: number;
  barrels?: number;
  barrelX?: number | null;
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

test.describe("Kraken's Wake (three.js)", () => {
  test("page loads without python requests, no page errors, and shows title before start but hides it after", async ({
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

    const title = page.locator("#title");
    await expect(title).toBeVisible();
    await expect(title).toContainText("Kraken's Wake");

    await page.locator("#start").click();
    await expect
      .poll(async () => (await readState(page))?.phase)
      .toBe("playing");
    await expect(title).toBeHidden();

    expect(badRequests).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test("Start button starts the game", async ({ page }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await waitForMenu(page);

    await startGame(page);

    await expect
      .poll(async () => (await readState(page))?.phase)
      .toBe("playing");
  });

  test("Enter starts a game with 3 lives at wave 1", async ({ page }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await waitForMenu(page);

    await page.keyboard.press("Enter");

    await expect
      .poll(async () => (await readState(page))?.phase)
      .toBe("playing");
    await expect.poll(async () => (await readState(page))?.lives).toBe(3);
    await expect.poll(async () => (await readState(page))?.wave).toBe(1);
  });

  test("a new game starts with score 0", async ({ page }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await startGame(page);

    await expect.poll(async () => (await readState(page))?.score).toBe(0);
  });

  test("holding ArrowRight changes shipAngle, and holding ArrowUp then moves the ship", async ({
    page,
  }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await startGame(page);

    const beforeTurn = await readState(page);
    const angleBefore = beforeTurn?.shipAngle ?? 0;

    await page.keyboard.down("ArrowRight");
    try {
      await expect
        .poll(async () => (await readState(page))?.shipAngle ?? 0)
        .not.toBe(angleBefore);
    } finally {
      await page.keyboard.up("ArrowRight");
    }

    const afterTurn = await readState(page);
    const xBefore = afterTurn?.shipX ?? 0;
    const yBefore = afterTurn?.shipY ?? 0;

    await page.keyboard.down("ArrowUp");
    try {
      await expect
        .poll(async () => {
          const state = await readState(page);
          const dx = Math.abs((state?.shipX ?? 0) - xBefore);
          const dy = Math.abs((state?.shipY ?? 0) - yBefore);
          return Math.max(dx, dy);
        })
        .toBeGreaterThan(5);
    } finally {
      await page.keyboard.up("ArrowUp");
    }
  });

  test("holding Space fires: balls becomes more than 0", async ({ page }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await startGame(page);

    await page.keyboard.down("Space");
    try {
      await expect
        .poll(async () => (await readState(page))?.balls ?? 0)
        .toBeGreaterThan(0);
    } finally {
      await page.keyboard.up("Space");
    }
  });

  test("a finger that goes down on the canvas and slides 80 pixels to the right turns the ship toward 90 degrees and moves it", async ({
    page,
  }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await startGame(page);

    const box = await page.locator("#game-canvas").boundingBox();
    if (!box) throw new Error("canvas has no bounding box");

    const before = await readState(page);
    const xBefore = before?.shipX ?? 0;
    const angleBefore = before?.shipAngle ?? 0;

    const startX = box.x + box.width * 0.5;
    const startY = box.y + box.height * 0.5;
    const endX = startX + 80;

    await page.locator("#game-canvas").dispatchEvent("pointerdown", {
      pointerId: 1,
      pointerType: "touch",
      isPrimary: true,
      clientX: startX,
      clientY: startY,
      button: 0,
      buttons: 1,
      bubbles: true,
    });

    await page.evaluate(
      ({ x, y }) => {
        window.dispatchEvent(
          new PointerEvent("pointermove", {
            pointerId: 1,
            pointerType: "touch",
            isPrimary: true,
            clientX: x,
            clientY: y,
            button: 0,
            buttons: 1,
            bubbles: true,
          }),
        );
      },
      { x: endX, y: startY },
    );

    try {
      await expect
        .poll(async () => {
          const state = await readState(page);
          const angle = state?.shipAngle ?? 0;
          const turnedTowardRight = angle > angleBefore;
          const movedRight = (state?.shipX ?? 0) > xBefore + 10;
          return turnedTowardRight && movedRight;
        })
        .toBe(true);
    } finally {
      await page.evaluate(
        ({ x, y }) => {
          window.dispatchEvent(
            new PointerEvent("pointerup", {
              pointerId: 1,
              pointerType: "touch",
              isPrimary: true,
              clientX: x,
              clientY: y,
              button: 0,
              buttons: 0,
              bubbles: true,
            }),
          );
        },
        { x: endX, y: startY },
      );
    }
  });

  test("pause button opens the pause menu", async ({ page }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await startGame(page);

    await page.locator("#pause").click();

    await expect
      .poll(async () => (await readState(page))?.phase)
      .toBe("paused");
    await expect(page.locator("#menu")).toBeVisible();
  });

  test("Escape pauses a running game, barrelX stays the same for half a second, Continue resumes", async ({
    page,
  }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await startGame(page);

    await expect
      .poll(async () => (await readState(page))?.barrelX)
      .not.toBeNull();

    await page.keyboard.press("Escape");

    await expect
      .poll(async () => (await readState(page))?.phase)
      .toBe("paused");
    await expect(page.locator("#menu")).toBeVisible();

    const paused = await readState(page);
    const pausedBarrelX = paused?.barrelX;

    await page.waitForTimeout(500);

    const still = await readState(page);
    expect(still?.barrelX).toBe(pausedBarrelX);

    await page.locator("#continue").click();

    await expect
      .poll(async () => (await readState(page))?.phase)
      .toBe("playing");
    await expect(page.locator("#menu")).toBeHidden();
  });

  test("Start over from the pause menu returns to the title screen", async ({
    page,
  }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await startGame(page);

    await page.keyboard.press("Escape");
    await expect(page.locator("#menu")).toBeVisible();

    await page.locator("#restart").click();

    await expect.poll(async () => (await readState(page))?.phase).toBe("menu");
    await expect(page.locator("#menu")).toBeHidden();
    await expect(page.locator("#start")).toBeVisible();
    await expect(page.locator("#title")).toBeVisible();
  });

  test("pause menu shows Continue, Start over, Sound, and Back to the arcade", async ({
    page,
  }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await startGame(page);

    await page.keyboard.press("Escape");
    await expect(page.locator("#menu")).toBeVisible();

    await expect(page.locator("#continue")).toBeVisible();
    await expect(page.locator("#continue")).toHaveText("Continue");
    await expect(page.locator("#restart")).toBeVisible();
    await expect(page.locator("#restart")).toHaveText("Start over");
    await expect(page.locator("#sound")).toBeVisible();
    await expect(page.locator("#leave")).toBeVisible();
    await expect(page.locator("#leave")).toHaveText("Back to the arcade");
  });

  test("Back link on the title screen points to /play/", async ({ page }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await waitForMenu(page);

    await expect(page.locator("#back")).toHaveAttribute("href", "/play/");
  });

  test("a best score saved by the old game is shown in #best", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem(
        "pa-kraken-scores",
        JSON.stringify({ asteroids: { score: 8585, date: "2026-01-02" } }),
      );
    });

    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await waitForMenu(page);

    const best = page.locator("#best");
    await expect(best).toBeVisible();
    await expect(best).toContainText("8585");
  });

  test("sound switched off in pause menu stays off after reload and #back leads to /play/", async ({
    page,
  }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await startGame(page);

    await page.keyboard.press("Escape");
    await expect(page.locator("#menu")).toBeVisible();

    await page.locator("#sound").click();
    await expect(page.locator("#sound")).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    await page.reload({ waitUntil: "domcontentloaded" });
    await waitForMenu(page);

    await expect(page.locator("#back")).toHaveAttribute("href", "/play/");

    await startGame(page);
    await page.keyboard.press("Escape");
    await expect(page.locator("#menu")).toBeVisible();
    await expect(page.locator("#sound")).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  test("continue resumes the game after pausing with the pause button", async ({
    page,
  }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await startGame(page);

    await page.locator("#pause").click();
    await expect
      .poll(async () => (await readState(page))?.phase)
      .toBe("paused");

    await page.locator("#continue").click();

    await expect
      .poll(async () => (await readState(page))?.phase)
      .toBe("playing");
    await expect(page.locator("#menu")).toBeHidden();
  });

  test("starting a game hides the back link and the title and shows the pause button", async ({
    page,
  }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await waitForMenu(page);

    await expect(page.locator("#back")).toBeVisible();
    await expect(page.locator("#title")).toBeVisible();
    await expect(page.locator("#pause")).toBeHidden();

    await startGame(page);

    await expect(page.locator("#back")).toBeHidden();
    await expect(page.locator("#title")).toBeHidden();
    await expect(page.locator("#pause")).toBeVisible();
  });
});
