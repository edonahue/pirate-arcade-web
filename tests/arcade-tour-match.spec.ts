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
  test.setTimeout(120_000);

  const pageErrors: string[] = [];
  page.on("pageerror", (error) => {
    pageErrors.push(String(error));
  });

  for (const game of playableGames) {
    await page.goto("/play/");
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
    await expect(page).toHaveURL(/\/play\/$/);

    await page.goBack();
    await expect.poll(() => readPhase(page)).toMatch(/^(menu|paused|playing)$/);

    if ((await readPhase(page)) === "menu") {
      await page.locator("#start").click();
      await expect.poll(() => readPhase(page)).toBe("playing");
    }
  }

  expect(pageErrors).toEqual([]);
});
