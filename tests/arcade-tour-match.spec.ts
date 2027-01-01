import { test, expect, type Page } from "@playwright/test";
import games from "../src/data/games.json" with { type: "json" };

type Game = {
  status: string;
  browserUrl: string;
};

const playableGames = (games as Game[]).filter(
  (game) => game.status === "browser-playable",
);

async function readPhase(page: Page): Promise<string | undefined> {
  return page.evaluate(() => {
    const raw = (window as unknown as { __pa_game_state_json?: string })
      .__pa_game_state_json;
    if (typeof raw !== "string") return undefined;
    try {
      return (JSON.parse(raw) as { phase?: string }).phase;
    } catch {
      return undefined;
    }
  });
}

test("each game leaves the next one ready to start", async ({ page }) => {
  test.setTimeout(240_000);

  const pageErrors: string[] = [];
  page.on("pageerror", (error) => {
    pageErrors.push(String(error));
  });

  for (const game of playableGames) {
    await page.goto("/");
    const link = page.locator(`a[href="${game.browserUrl}"]:visible`).first();
    await link.evaluate((element) => {
      element.setAttribute("target", "_self");
    });
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${game.browserUrl}$`));

    await expect.poll(() => readPhase(page)).toBe("menu");

    await page.locator("#start").click();
    await expect.poll(() => readPhase(page)).toBe("playing");

    await page.keyboard.press("Escape");
    await expect.poll(() => readPhase(page)).toBe("paused");

    await page.locator("#leave").click();
    await expect(page).toHaveURL((url) => new URL(url).pathname === "/");

    await page.goBack();
    await expect.poll(() => readPhase(page)).toMatch(/^(menu|paused|playing)$/);

    const phase = await readPhase(page);
    if (phase === "menu") {
      await page.locator("#start").click();
    } else if (phase === "paused") {
      await page.locator("#continue").click();
    }
    await expect.poll(() => readPhase(page)).toBe("playing");

    const readState = () =>
      page.evaluate(() => {
        const raw = (window as unknown as { __pa_game_state_json?: string })
          .__pa_game_state_json;
        if (typeof raw !== "string") return raw;
        const state = JSON.parse(raw) as Record<string, unknown>;
        delete state.updatedAt;
        return JSON.stringify(state);
      });
    await page.keyboard.down("ArrowRight");
    try {
      const first = await readState();
      await expect.poll(readState).not.toBe(first);
    } finally {
      await page.keyboard.up("ArrowRight");
    }
  }

  expect(pageErrors).toEqual([]);
});
