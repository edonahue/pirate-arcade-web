import { test, expect, type Page } from "@playwright/test";

const GAME_PATH = "/play/race-to-treasure-island/";

type GameState = {
  phase?: string;
  time?: number;
  meS?: number;
  meX?: number;
  rivalS?: number;
  wind?: number;
  boosting?: boolean;
  level?: number;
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

async function startRace(page: Page): Promise<void> {
  await waitForMenu(page);
  await page.locator("#start").dispatchEvent("click");
  await expect.poll(async () => (await readState(page))?.phase).toBe("playing");
}

test("the page loads with no Python or Phaser requests, no page errors, shows the title before the race, and hides the card after start", async ({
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
      url.includes(".apk") ||
      url.includes("phaser")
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
  await expect(title).toContainText("Race to Treasure Island");
  await expect(page.locator("#card")).toBeVisible();

  await page.locator("#start").dispatchEvent("click");
  await expect.poll(async () => (await readState(page))?.phase).toBe("playing");
  await expect(page.locator("#card")).toBeHidden();

  expect(badRequests).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test("Enter starts a race, and meS grows by itself", async ({ page }) => {
  await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
  await waitForMenu(page);

  await page.keyboard.press("Enter");

  await expect.poll(async () => (await readState(page))?.phase).toBe("playing");

  const started = await readState(page);
  const meSWhenStarted = started?.meS ?? 0;

  await expect
    .poll(async () => (await readState(page))?.meS ?? 0)
    .toBeGreaterThan(meSWhenStarted);
});

test("holding ArrowRight grows meX, and holding ArrowLeft shrinks it again", async ({
  page,
}) => {
  await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
  await startRace(page);

  const started = await readState(page);
  const xBefore = started?.meX ?? 0;

  await page.keyboard.down("ArrowRight");
  try {
    await expect
      .poll(async () => (await readState(page))?.meX ?? 0)
      .toBeGreaterThan(xBefore + 1);
  } finally {
    await page.keyboard.up("ArrowRight");
  }

  const peak = await readState(page);
  const xPeak = peak?.meX ?? 0;

  await page.keyboard.down("ArrowLeft");
  try {
    await expect
      .poll(async () => (await readState(page))?.meX ?? 0)
      .toBeLessThan(xPeak);
  } finally {
    await page.keyboard.up("ArrowLeft");
  }
});

test("holding Space gives full sail: boosting on and wind falling, then off", async ({
  page,
}) => {
  await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
  await startRace(page);

  const started = await readState(page);
  const windBefore = started?.wind ?? 100;

  await page.keyboard.down(" ");
  try {
    await expect
      .poll(async () => {
        const state = await readState(page);
        const wind = state?.wind ?? 100;
        return state?.boosting === true && wind < windBefore;
      })
      .toBe(true);
  } finally {
    await page.keyboard.up(" ");
  }

  await expect.poll(async () => (await readState(page))?.boosting).toBe(false);
});

test("a finger sliding on the canvas steers right and boosts when sliding up", async ({
  page,
}) => {
  await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
  await startRace(page);

  const box = await page.locator("#game-canvas").boundingBox();
  if (!box) throw new Error("canvas has no bounding box");

  const startX = box.x + box.width * 0.5;
  const startY = box.y + box.height * 0.5;
  const endX = startX + 100;
  const endY = startY - 90;

  const started = await readState(page);
  const xBefore = started?.meX ?? 0;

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
      .poll(async () => (await readState(page))?.meX ?? 0)
      .toBeGreaterThan(xBefore + 1);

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
      { x: endX, y: endY },
    );

    await expect.poll(async () => (await readState(page))?.boosting).toBe(true);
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
      { x: endX, y: endY },
    );
  }

  await expect.poll(async () => (await readState(page))?.boosting).toBe(false);
});

test("Escape pauses the race, meS stops for half a second, then Continue resumes", async ({
  page,
}) => {
  await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
  await startRace(page);

  await page.keyboard.press("Escape");

  await expect.poll(async () => (await readState(page))?.phase).toBe("paused");
  await expect(page.locator("#menu")).toBeVisible();

  const paused = await readState(page);
  const meSWhenPaused = paused?.meS ?? 0;

  await page.waitForTimeout(500);

  const still = await readState(page);
  expect(still?.meS).toBe(meSWhenPaused);

  await page.locator("#continue").dispatchEvent("click");

  await expect.poll(async () => (await readState(page))?.phase).toBe("playing");
  await expect(page.locator("#menu")).toBeHidden();
});

test("a best time saved before loading is shown in #best", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("race-chase-level", "3");
    localStorage.setItem("pa-race-chase-best-3", "754");
  });

  await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
  await waitForMenu(page);

  const best = page.locator("#best");
  await expect(best).toBeVisible();
  await expect(best).toContainText("1:15.4");
});

test("the sound switch stays off after reload, start and pause again", async ({
  page,
}) => {
  await page.goto(GAME_PATH, { waitUntil: "domcontentloaded" });
  await startRace(page);

  await page.keyboard.press("Escape");
  await expect(page.locator("#menu")).toBeVisible();

  await page.locator("#sound").dispatchEvent("click");
  await expect(page.locator("#sound")).toHaveAttribute("aria-pressed", "false");

  await page.reload({ waitUntil: "domcontentloaded" });
  await waitForMenu(page);

  await startRace(page);
  await page.keyboard.press("Escape");
  await expect(page.locator("#menu")).toBeVisible();
  await expect(page.locator("#sound")).toHaveAttribute("aria-pressed", "false");
});
