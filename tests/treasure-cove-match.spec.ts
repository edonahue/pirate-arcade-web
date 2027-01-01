import { test, expect, type Page } from "@playwright/test";

const GAME_PATH = "/play/treasure-cove/";

type GameState = {
  phase?: string;
  score?: number;
  lives?: number;
  stage?: number;
  boatX?: number;
  boatWidth?: number;
  ballX?: number;
  ballY?: number;
  ballVy?: number;
  launched?: boolean;
  bricks?: number;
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

test.describe("Treasure Cove (three.js)", () => {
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
    await expect(title).toContainText("Treasure Cove");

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

  test("Enter starts a game with 3 lives at stage 1", async ({ page }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await waitForMenu(page);

    await page.keyboard.press("Enter");

    await expect
      .poll(async () => (await readState(page))?.phase)
      .toBe("playing");
    await expect.poll(async () => (await readState(page))?.lives).toBe(3);
    await expect.poll(async () => (await readState(page))?.stage).toBe(1);
  });

  test("a new game starts with score 0 and the ball not launched", async ({
    page,
  }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await startGame(page);

    await expect.poll(async () => (await readState(page))?.score).toBe(0);
    await expect
      .poll(async () => (await readState(page))?.launched)
      .toBe(false);
  });

  test("holding ArrowLeft makes boatX smaller and holding ArrowRight makes it larger again", async ({
    page,
  }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await startGame(page);

    const before = (await readState(page))?.boatX ?? 0;

    await page.keyboard.down("ArrowLeft");
    try {
      await expect
        .poll(async () => (await readState(page))?.boatX ?? 0)
        .toBeLessThan(before);
    } finally {
      await page.keyboard.up("ArrowLeft");
    }

    const afterLeft = (await readState(page))?.boatX ?? 0;

    await page.keyboard.down("ArrowRight");
    try {
      await expect
        .poll(async () => (await readState(page))?.boatX ?? 0)
        .toBeGreaterThan(afterLeft);
    } finally {
      await page.keyboard.up("ArrowRight");
    }
  });

  test("Space fires: launched becomes true and ballY changes", async ({
    page,
  }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await startGame(page);

    const before = await readState(page);
    expect(before?.launched).toBe(false);

    await page.keyboard.press("Space");

    await expect.poll(async () => (await readState(page))?.launched).toBe(true);
    await expect
      .poll(async () => (await readState(page))?.ballY)
      .not.toBe(before?.ballY);
  });

  test("a finger sliding over the canvas moves the ship along x", async ({
    page,
  }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await startGame(page);

    const box = await page.locator("#game-canvas").boundingBox();
    if (!box) throw new Error("canvas has no bounding box");

    const before = (await readState(page))?.boatX ?? 0;
    const startX = box.x + box.width * 0.5;
    const startY = box.y + box.height * 0.7;
    const step = 40;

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

    for (let i = 1; i <= 6; i++) {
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
        { x: startX + step * i, y: startY },
      );
    }

    await expect
      .poll(async () => (await readState(page))?.boatX ?? 0)
      .toBeGreaterThan(before);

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
      { x: startX + step * 6, y: startY },
    );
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

  test("after firing, Escape pauses and the ball stays put for half a second, Continue resumes", async ({
    page,
  }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await startGame(page);

    await page.keyboard.press("Space");
    await expect.poll(async () => (await readState(page))?.launched).toBe(true);

    // Ensure the ball is moving before pausing.
    const moving = await readState(page);
    await expect
      .poll(async () => (await readState(page))?.ballY)
      .not.toBe(moving?.ballY);

    await page.keyboard.press("Escape");

    await expect
      .poll(async () => (await readState(page))?.phase)
      .toBe("paused");
    await expect(page.locator("#menu")).toBeVisible();

    const paused = await readState(page);
    const pausedX = paused?.ballX;
    const pausedY = paused?.ballY;

    await page.waitForTimeout(500);

    const still = await readState(page);
    expect(still?.ballX).toBe(pausedX);
    expect(still?.ballY).toBe(pausedY);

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

  test("Back link on the title screen points to /", async ({ page }) => {
    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await waitForMenu(page);

    await expect(page.locator("#back")).toHaveAttribute("href", "/");
  });

  test("best score saved under pa-treasure-score is shown in #best", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem("pa-treasure-score", "8585");
    });

    await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
    await waitForMenu(page);

    const best = page.locator("#best");
    await expect(best).toBeVisible();
    await expect(best).toContainText("8585");
  });

  test("sound switched off in pause menu stays off after reload and pause menu way back leads to /", async ({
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

    await startGame(page);
    await page.keyboard.press("Escape");
    await expect(page.locator("#menu")).toBeVisible();
    await expect(page.locator("#sound")).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    await page.locator("#leave").click();
    await expect(page).toHaveURL((url) => new URL(url).pathname === "/");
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
});
