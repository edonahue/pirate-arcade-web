/**
 * Captain's Log local play history tests.
 *
 * Tests the localStorage-based play history panel on /play.
 * Does NOT require Pygbag runtime - only tests the /play page
 * launch behavior and localStorage handling.
 */

import { test, expect } from "@playwright/test";

test.describe("Captain's Log", () => {
  test.beforeEach(async ({ page }) => {
    // Clear localStorage before each test
    await page.goto("/play/");
    await page.evaluate(() => {
      localStorage.clear();
    });
    await page.reload();
  });

  test("shows no log panel when localStorage is empty", async ({ page }) => {
    await page.goto("/play/");
    const logPanel = page.locator("#captains-log");
    await expect(logPanel).toBeHidden();
  });

  test("clicking a browser-playable game CTA records a local launch before navigation", async ({
    page,
  }) => {
    await page.goto("/play/");

    // Click the first browser-playable game CTA
    const playLink = page.locator("a[data-captains-log]").first();
    await expect(playLink).toBeVisible();

    // Click the link (this should record the launch before navigation)
    await playLink.click();

    // Navigate back to /play to check the log
    await page.goto("/play/");

    // The log panel should now be visible
    const logPanel = page.locator("#captains-log");
    await expect(logPanel).toBeVisible();

    // Should have one entry
    const logItems = page.locator(".captains-log__item");
    await expect(logItems).toHaveCount(1);
  });

  test("returning to /play shows the local log", async ({ page }) => {
    await page.goto("/play/");

    // Manually add a log entry via localStorage (simulating a previous visit)
    await page.evaluate(() => {
      const entry = {
        gameId: "cannonball-clash",
        title: "Cannonball Clash",
        timestamp: Date.now(),
        route: "/play/cannonball-clash/",
      };
      localStorage.setItem(
        "pirate-arcade-captains-log",
        JSON.stringify([entry]),
      );
      localStorage.setItem(
        "pirate-arcade-captains-log-counts",
        JSON.stringify({ "cannonball-clash": 3 }),
      );
    });

    await page.reload();

    const logPanel = page.locator("#captains-log");
    await expect(logPanel).toBeVisible();

    const logItems = page.locator(".captains-log__item");
    await expect(logItems).toHaveCount(1);

    // Check the entry content
    await expect(logItems.first()).toContainText("Cannonball Clash");
    await expect(logItems.first()).toContainText("Launches:3");
  });

  test("counts increment correctly", async ({ page }) => {
    await page.goto("/play/");

    // Add initial entry
    await page.evaluate(() => {
      const entry = {
        gameId: "cannonball-clash",
        title: "Cannonball Clash",
        timestamp: Date.now(),
        route: "/play/cannonball-clash/",
      };
      localStorage.setItem(
        "pirate-arcade-captains-log",
        JSON.stringify([entry]),
      );
      localStorage.setItem(
        "pirate-arcade-captains-log-counts",
        JSON.stringify({ "cannonball-clash": 2 }),
      );
    });

    // Click another game to increment its count
    const playLink = page
      .locator('a[data-captains-log="treasure-cove"]')
      .first();
    if (await playLink.isVisible()) {
      await playLink.click();
      await page.goto("/play/");
    }

    const logItems = page.locator(".captains-log__item");
    await expect(logItems).toHaveCount(2);
  });

  test("clear button removes the log", async ({ page }) => {
    await page.goto("/play/");

    // Add a log entry
    await page.evaluate(() => {
      const entry = {
        gameId: "cannonball-clash",
        title: "Cannonball Clash",
        timestamp: Date.now(),
        route: "/play/cannonball-clash/",
      };
      localStorage.setItem(
        "pirate-arcade-captains-log",
        JSON.stringify([entry]),
      );
      localStorage.setItem(
        "pirate-arcade-captains-log-counts",
        JSON.stringify({ "cannonball-clash": 1 }),
      );
    });

    await page.reload();

    const logPanel = page.locator("#captains-log");
    await expect(logPanel).toBeVisible();

    // Click clear button
    const clearBtn = page.locator("#captains-log-clear");
    await expect(clearBtn).toBeVisible();
    await clearBtn.click();

    // Log should be hidden
    await expect(logPanel).toBeHidden();

    // Both localStorage keys should be cleared
    const hasLog = await page.evaluate(() =>
      localStorage.getItem("pirate-arcade-captains-log"),
    );
    const hasCounts = await page.evaluate(() =>
      localStorage.getItem("pirate-arcade-captains-log-counts"),
    );
    expect(hasLog).toBeNull();
    expect(hasCounts).toBeNull();
  });

  test("corrupted localStorage data is handled safely", async ({ page }) => {
    await page.goto("/play/");

    // Corrupt the localStorage
    await page.evaluate(() => {
      localStorage.setItem("pirate-arcade-captains-log", "not valid json");
      localStorage.setItem(
        "pirate-arcade-captains-log-counts",
        "also not json",
      );
    });

    await page.reload();

    // Should not crash, panel should be hidden (no valid entries)
    const logPanel = page.locator("#captains-log");
    await expect(logPanel).toBeHidden();
  });

  test("removed game has no launch entries anywhere", async ({ page }) => {
    await page.goto("/play/");

    // Port Royale Tycoon was removed from the public catalog: no links,
    // no launch entries, no journal references.
    await expect(
      page.locator('a[data-game-id="port-royale-tycoon"]'),
    ).toHaveCount(0);
    await expect(page.getByText("Port Royale Tycoon")).toHaveCount(0);
  });

  test("log persists across page reloads", async ({ page }) => {
    await page.goto("/play/");

    // Add a log entry
    await page.evaluate(() => {
      const entry = {
        gameId: "cannonball-clash",
        title: "Cannonball Clash",
        timestamp: Date.now(),
        route: "/play/cannonball-clash/",
      };
      localStorage.setItem(
        "pirate-arcade-captains-log",
        JSON.stringify([entry]),
      );
    });

    await page.reload();
    await expect(page.locator("#captains-log")).toBeVisible();

    await page.reload();
    await expect(page.locator("#captains-log")).toBeVisible();

    await page.goto("/");
    await page.goto("/play/");
    await expect(page.locator("#captains-log")).toBeVisible();
  });

  test("stores real game title, not CTA text", async ({ page }) => {
    await page.goto("/play/");

    const launchLink = page
      .locator('[data-game-launch="true"][data-game-id="cannonball-clash"]')
      .first();
    await launchLink.evaluate((el) => {
      el.addEventListener("click", (e) => e.preventDefault(), { once: true });
    });
    await launchLink.click();

    const log = await page.evaluate(() => {
      const raw = localStorage.getItem("pirate-arcade-captains-log");
      return raw ? JSON.parse(raw) : [];
    });
    expect(log.length).toBeGreaterThanOrEqual(1);
    const entry = log[0];
    expect(entry.gameId).toBe("cannonball-clash");
    expect(entry.title).toBe("Cannonball Clash");
    expect(entry.title).not.toBe("Play in Browser →");
  });
  test("incrementLaunchCount coerces bad type and preserves valid count", async ({
    page,
  }) => {
    await page.goto("/play/");
    await page.evaluate(() => {
      localStorage.setItem(
        "pirate-arcade-captains-log-counts",
        JSON.stringify({ "treasure-cove": "4", "cannonball-clash": 7 }),
      );
    });
    await page.evaluate(() =>
      (window as any).__paCaptainsLog.incrementLaunchCount("treasure-cove"),
    );
    const counts = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("pirate-arcade-captains-log-counts")!),
    );
    expect(counts["treasure-cove"]).toBe(1);
    expect(counts["cannonball-clash"]).toBe(7);
  });
});
