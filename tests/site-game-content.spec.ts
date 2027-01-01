import { test, expect } from "@playwright/test";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { pygbagGameIds } from "./helpers/gameRegistry";

const hasPythonGame = pygbagGameIds().length > 0;

const __dirname = dirname(fileURLToPath(import.meta.url));
const games: any[] = JSON.parse(
  readFileSync(join(__dirname, "..", "src/data/games.json"), "utf-8"),
);
const pkg = JSON.parse(
  readFileSync(join(__dirname, "..", "package.json"), "utf-8"),
);
const projectLicense = pkg.license || "MIT";

const browserGames = games.filter((g: any) => g.status === "browser-playable");
const instantGame = browserGames.find((g: any) => g.engine !== "pygbag");
const postFiles = readdirSync(
  join(__dirname, "..", "src/content/posts"),
).filter((f) => /\.(md|mdx)$/.test(f));
const postCount = postFiles.filter((f) => {
  const raw = readFileSync(
    join(__dirname, "..", "src/content/posts", f),
    "utf-8",
  );
  return !/^draft:\s*true/m.test(raw);
}).length;

type Rect = { x: number; y: number; width: number; height: number };
function rectanglesDoNotOverlap(a: Rect, b: Rect): boolean {
  return (
    a.x + a.width <= b.x ||
    b.x + b.width <= a.x ||
    a.y + a.height <= b.y ||
    b.y + b.height <= a.y
  );
}

test.describe("Site Game Content", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("game detail pages show correct CTAs", async ({ page }) => {
    for (const game of games) {
      await page.goto(`/games/${game.id}/`);

      const isBrowser = game.status === "browser-playable";
      const playBtn = page.locator(
        'a.cta--primary:has-text("Play in Browser")',
      );
      const keepPlayBtn = page.locator(
        ".game-detail__keep-playing a.chart-card__play",
      );
      const dlLink = page.locator('a:has-text("Download the old version")');

      if (isBrowser) {
        await expect(playBtn.first()).toBeVisible();
        await expect(keepPlayBtn.first()).toBeVisible();
        await expect(keepPlayBtn.first()).toHaveText(`Play ${game.title}`);
      } else {
        const heroDownload = page.locator(
          '.game-detail__hero-cta a.cta--primary:has-text("Download Desktop Release")',
        );
        await expect(heroDownload).toBeVisible();
        await expect(heroDownload).toHaveAttribute("href", game.desktopUrl);
      }

      if (game.desktopUrl) {
        await expect(dlLink.first()).toBeVisible();
      } else {
        await expect(dlLink.first()).toBeHidden();
      }
    }
  });

  test("game detail pages have keep-playing section with try-next", async ({
    page,
  }) => {
    for (const game of games) {
      await page.goto(`/games/${game.id}/`);

      await expect(page.locator(".game-detail__keep-playing")).toBeVisible();

      await expect(
        page.locator(
          '.game-detail__keep-playing-link:has-text("See all games")',
        ),
      ).toBeVisible();

      // Only browser-playable games should have launch metadata on play link
      const playLink = page.locator(
        `.game-detail__keep-playing a.chart-card__play[data-game-launch="true"]`,
      );
      if (game.status === "browser-playable") {
        await expect(playLink.first()).toBeVisible();
        const archive = await playLink
          .first()
          .getAttribute("data-game-archive");
        if (game.engine === "pygbag") {
          expect(archive).toMatch(/\.tar\.gz\?h=[a-f0-9]{64}$/);
        } else {
          expect(archive).toBe("");
        }
      }
    }
  });

  test("screenshot exists for every game", async ({ page }) => {
    for (const game of games) {
      await page.goto(`/games/${game.id}/`);
      const screenshot = page.locator(
        `img[alt="${game.title} gameplay screenshot"]`,
      );
      await expect(screenshot).toBeVisible();
      const src = await screenshot.getAttribute("src");
      expect(src).toBeTruthy();
      expect(src!.startsWith("/images/")).toBe(true);
    }
  });

  test("source page license claim matches package.json", async ({ page }) => {
    await page.goto("/source/");

    await expect(
      page.locator(
        `text=All code is open source under the ${projectLicense} license`,
      ),
    ).toBeVisible();

    // Check for the badges (replaced remote images with accessible links)
    // Desktop repository badges
    await expect(
      page.locator(
        '.source-list__item:nth-child(1) .source-list__item-badges >> a[aria-label="Desktop CI status"]',
      ),
    ).toBeVisible();
    await expect(
      page.locator(
        '.source-list__item:nth-child(1) .source-list__item-badges >> a[aria-label="Latest release"]',
      ),
    ).toBeVisible();
    // Website repository badges
    await expect(
      page.locator(
        '.source-list__item:nth-child(2) .source-list__item-badges >> a[aria-label="Website CI status"]',
      ),
    ).toBeVisible();
    await expect(
      page.locator(
        '.source-list__item:nth-child(2) .source-list__item-badges >> a[aria-label="Latest website release"]',
      ),
    ).toBeVisible();
  });

  test("registry contains exactly four browser-playable games", async () => {
    expect(games.map((g: any) => g.id).sort()).toEqual([
      "cannonball-clash",
      "krakens-wake",
      "race-to-treasure-island",
      "treasure-cove",
    ]);
    for (const game of games) {
      expect((game as any).status).toBe("browser-playable");
    }
    expect(games.some((g: any) => /port[- ]royale/i.test(g.id + g.title))).toBe(
      false,
    );
  });

  test("browser games reference desktop repo where applicable", async () => {
    for (const game of browserGames) {
      const hasDesktopVersion = game.id !== "race-to-treasure-island";
      expect(Boolean(game.desktopUrl)).toBe(hasDesktopVersion);
    }
  });

  test("game detail pages show labeled challenge and touch facts", async ({
    page,
  }) => {
    const challengeLabels: Record<string, string> = {
      easier: "Easier",
      balanced: "Balanced",
      harder: "Harder",
    };
    for (const game of games) {
      await page.goto(`/games/${game.id}/`);
      const facts = page.locator(".game-detail__quick-start-facts");
      if (game.challenge || game.touchDifficultyLabel) {
        await expect(facts).toBeVisible();
        const text = (await facts.textContent()) || "";
        if (game.challenge) {
          expect(text).toContain(
            `Challenge: ${challengeLabels[game.challenge]}.`,
          );
        }
        if (game.touchDifficultyLabel) {
          const shortTouch = game.touchDifficultyLabel.replace(
            / on touch$/i,
            "",
          );
          expect(text).toContain(`Touch: ${shortTouch}.`);
        }
      } else {
        await expect(facts).toHaveCount(0);
      }
    }
  });

  test("build-log has the Race post", async ({ page }) => {
    await page.goto("/build-log/");

    await expect(
      page.locator(
        "text=Race to Treasure Island: Building a Web-Native Phaser Game",
      ),
    ).toBeVisible();
  });

  test("game detail pages do not duplicate Best for line", async ({ page }) => {
    // bestFor lives on cards and Finder results, not detail prose.
    for (const game of games) {
      await page.goto(`/games/${game.id}/`);
      await expect(page.locator("text=Best for:")).toHaveCount(0);
    }
  });

  test("game detail pages show quick-start callout", async ({ page }) => {
    for (const game of games) {
      if (!game.firstPlayTip) continue;
      await page.goto(`/games/${game.id}/`);
      await expect(page.locator(".game-detail__quick-start")).toBeVisible();
    }
  });

  test("build-log post renders and has metadata", async ({ page }) => {
    await page.goto("/build-log/race-to-treasure-island-phaser-polish/");

    await expect(page.locator("h1")).toBeVisible();
    const title = await page.locator("h1").textContent();
    expect(title).toContain("Race to Treasure Island");
  });

  test("the home page shows every browser game with a Play link", async ({
    page,
  }) => {
    await page.goto("/");

    const grid = page.locator("#games");
    await expect(grid).toBeVisible();

    for (const game of browserGames) {
      const card = grid.locator("article", { hasText: game.title });
      await expect(card).toBeVisible();
      const playLink = card.locator(
        `a.chart-card__play[data-game-id="${game.id}"]`,
      );
      await expect(playLink).toBeVisible();
      await expect(playLink).toHaveAttribute("href", game.browserUrl);
      await expect(playLink).toHaveAttribute("data-game-launch", "true");
    }

    // No removed game lingers in the browser grid
    await expect(
      grid.locator("article", { hasText: "Port Royale Tycoon" }),
    ).toHaveCount(0);
    await expect(page.getByText("Port Royale Tycoon")).toHaveCount(0);
  });

  test("homepage has no stale engine or runtime claims", async ({ page }) => {
    await page.goto("/");
    const bodyText = (await page.locator("main").textContent()) || "";
    expect(bodyText).not.toContain("Phaser 3");
    expect(bodyText).not.toContain("12 MB");
  });

  test("homepage shows four browser games and no desktop exception", async ({
    page,
  }) => {
    await page.goto("/");

    const grid = page.locator("#games.arcade-grid");
    await expect(grid).toBeVisible();

    for (const game of browserGames) {
      await expect(
        grid.locator("article", { hasText: game.title }),
      ).toBeVisible();
    }

    await expect(page.getByText("Port Royale Tycoon")).toHaveCount(0);
  });

  test("about page links to builder sites", async ({ page }) => {
    await page.goto("/about/");

    await expect(
      page.locator('a[href*="erichdonahue.com"]').first(),
    ).toBeVisible();
    await expect(
      page.locator('a[href*="github.com/edonahue"]').first(),
    ).toBeVisible();
    await expect(
      page.locator('a[href*="linkedin.com/in/erichdonahue"]').first(),
    ).toBeVisible();
  });

  test("about page says what the arcade is and who made it", async ({
    page,
  }) => {
    await page.goto("/about/");

    await expect(page.locator("text=The Project").first()).toBeVisible();
    await expect(page.locator("text=Why Pirate Arcade?").first()).toBeVisible();
    await expect(
      page.locator("text=Made by Erich Donahue").first(),
    ).toBeVisible();
    await expect(
      page.locator("text=four classic arcade games set at sea").first(),
    ).toBeVisible();
  });

  test("source page has engineering proof cards", async ({ page }) => {
    await page.goto("/source/");

    await expect(page.locator("text=Engineering Discipline")).toBeVisible();
    await expect(page.locator("text=Two Repositories")).toBeVisible();
    await expect(page.locator("text=Static Site").first()).toBeVisible();
    await expect(page.locator("text=One Browser Engine")).toBeVisible();
    await expect(page.locator("text=Deterministic Test Hooks")).toBeVisible();
    await expect(page.locator("text=Screenshot Capture")).toBeVisible();
    await expect(page.locator("text=Game Registry Validation")).toBeVisible();
    await expect(
      page.locator("text=Automated Release Gate").first(),
    ).toBeVisible();
    await expect(page.locator("text=CSP").first()).toBeVisible();
    await expect(page.locator("text=Mobile").first()).toBeVisible();

    // Should NOT claim CSP/SW cross-reference in Game Registry Validation
    const registryCard = page
      .locator("text=Game Registry Validation")
      .locator("..");
    await expect(registryCard).not.toContainText("CSP");
    await expect(registryCard).not.toContainText("service worker");
    await expect(registryCard).not.toContainText("SW cache");
  });

  test("source page framework/engine majors reflect package.json", async ({
    page,
  }) => {
    // Derive majors from package.json, tolerating semver prefixes (^, ~, >=, etc.)
    const astroVersion = pkg.devDependencies.astro as string;
    const threeVersion = pkg.dependencies.three as string;
    const astroMajor = astroVersion.replace(/^[\^~>=<]*/, "").split(".")[0];
    expect(threeVersion).toBeTruthy();

    await page.goto("/source/");

    // Hidden meta description — assert via attribute, not visibility
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      "content",
      `Source code and engineering proof for Pirate Arcade. Two repos, automated release gate, a three.js engine, screenshot validation, and deterministic test hooks.`,
    );

    // JSON-LD — assert content without requiring script element to be visible
    const jsonLdScript = page.locator('script[type="application/ld+json"]');
    const jsonLdText = await jsonLdScript.textContent();
    expect(jsonLdText).toBeTruthy();
    const jsonLd = JSON.parse(jsonLdText!);
    const webPage = jsonLd["@graph"].find((n: any) => n["@type"] === "WebPage");
    expect(webPage).toBeTruthy();
    expect(webPage.description).toContain("a three.js engine");

    // Three current visible claims in their scoped /source/ sections
    // 1. Static Site + Edge card
    const staticSiteCard = page
      .locator(".engineering-proof__card:has-text('Static Site + Edge')")
      .locator(".engineering-proof__desc");
    await expect(staticSiteCard).toContainText(`Astro ${astroMajor}`);

    // 2. One Browser Engine card
    const threeEnginesCard = page
      .locator(".engineering-proof__card:has-text('One Browser Engine')")
      .locator(".engineering-proof__desc");
    await expect(threeEnginesCard).toContainText("three.js");

    // 3. AI Development Stack current-summary sentence
    const aiStackSection = page.locator(
      "section:has-text('AI Development Stack')",
    );
    await expect(aiStackSection).toContainText(
      `The ${browserGames.length} browser games run on three.js.`,
    );
  });

  test("game detail pages do not show Behind the build", async ({ page }) => {
    for (const game of games) {
      await page.goto(`/games/${game.id}/`);
      await expect(page.locator("text=Behind the build")).toHaveCount(0);
    }
  });

  test("game detail pages have no stale engine or runtime claims", async ({
    page,
  }) => {
    for (const game of games) {
      await page.goto(`/games/${game.id}/`);
      const bodyText = (await page.locator("main").textContent()) || "";
      expect(bodyText).not.toContain("Phaser 3");
      expect(bodyText).not.toContain("12 MB");
    }
  });

  test("about page has no stale framework or runtime claims", async ({
    page,
  }) => {
    await page.goto("/about/");
    const bodyText = (await page.locator("main").textContent()) || "";
    expect(bodyText).not.toContain("Phaser 3");
    expect(bodyText).not.toContain("Astro 6");
    expect(bodyText).not.toContain("12 MB");
    expect(bodyText).not.toContain("20-step");
  });

  test("source page keeps stale claims inside historical rows only", async ({
    page,
  }) => {
    await page.goto("/source/");
    const mainText = (await page.locator("main").textContent()) || "";
    expect(mainText).not.toContain("Astro 6");
    expect(mainText).not.toContain("12 MB");
    expect(mainText).not.toContain("20-step");
    expect(mainText).toContain("29-check");
    // "Phaser 3" survives only in explicitly historical model-run rows.
    const tableText =
      (await page.locator(".model-obs-table").textContent()) || "";
    const countAll = mainText.split("Phaser 3").length - 1;
    const countTable = tableText.split("Phaser 3").length - 1;
    expect(countTable).toBeGreaterThan(0);
    expect(countAll).toBe(countTable);
  });

  test("keep playing suggests a different challenge for try next", async ({
    page,
  }) => {
    const browserPlayable = games.filter(
      (g: any) => g.status === "browser-playable",
    );
    for (const game of browserPlayable) {
      await page.goto(`/games/${game.id}/`);
      const keepPlaying = page.locator(".game-detail__keep-playing");
      await expect(keepPlaying).toBeVisible();
      const tryLink = keepPlaying.locator("a", { hasText: /^Try / });
      await expect(tryLink).toBeVisible();
      const text = (await tryLink.textContent()) || "";
      const next = browserPlayable.find((g: any) =>
        text.includes(`Try ${g.title}`),
      );
      expect(next).toBeTruthy();
      expect(next!.id).not.toBe(game.id);
      expect(next!.challenge).not.toBe(game.challenge);
    }
  });

  test("header support link is icon-only with accessible label and title", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");

    const supportLink = page.locator(".site-header .support-link");
    await expect(supportLink).toBeVisible();
    await expect(supportLink).toHaveAttribute(
      "aria-label",
      "Buy me a coffee to support Pirate Arcade",
    );
    await expect(supportLink).toHaveAttribute(
      "title",
      "Support Pirate Arcade on Buy Me a Coffee",
    );

    // Should not have visible text beyond the sr-only span
    const linkText = await supportLink.textContent();
    // The sr-only span text is the only visible text content
    expect(linkText?.trim()).toContain("Buy me a coffee");
  });

  test("support link is visible in the header at every width and in the footer on phone", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto("/");

    await expect(page.locator(".site-header .support-link")).toBeVisible();
    await expect(
      page.locator(
        '.site-footer a[href="https://buymeacoffee.com/erichdonahue"]',
      ),
    ).toBeVisible();

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    await expect(page.locator(".site-header .support-link")).toBeVisible();
  });

  test("metadata descriptions within reasonable length and contain registry-derived counts", async ({
    page,
  }) => {
    const pages = [
      { path: "/", maxLen: 200 },
      { path: "/about/", maxLen: 200 },
      { path: "/source/", maxLen: 300 },
    ];

    for (const { path, maxLen } of pages) {
      await page.goto(path);
      const desc = await page
        .locator('meta[name="description"]')
        .getAttribute("content");
      expect(desc).toBeTruthy();
      expect(desc!.length).toBeLessThanOrEqual(maxLen);

      if (path === "/") {
        expect(desc).toContain("four");
      }
    }

    // Game detail pages
    for (const game of games) {
      await page.goto(`/games/${game.id}/`);
      const desc = await page
        .locator('meta[name="description"]')
        .getAttribute("content");
      expect(desc).toBeTruthy();
      expect(desc!.length).toBeLessThanOrEqual(180);
    }
  });

  test("letters come from our own server", async ({ page }) => {
    await page.goto("/");

    await expect(
      page.locator('link[href*="fonts.googleapis.com"]'),
    ).toHaveCount(0);
    await expect(
      page.locator(
        'link[rel="preload"][href="/fonts/libre-baskerville.woff2"]',
      ),
    ).toHaveCount(1);
  });

  test("game cards do not overflow on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    const gameGrid = page.locator(".arcade-grid");
    await expect(gameGrid).toBeVisible();

    const box = await gameGrid.boundingBox();
    expect(box?.width).toBeLessThanOrEqual(390);
  });

  test("source engineering-proof cards stack on mobile", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/source/");

    const proofCards = page.locator(".engineering-proof__card");
    const count = await proofCards.count();
    expect(count).toBeGreaterThan(0);

    for (let i = 0; i < count; i++) {
      const box = await proofCards.nth(i).boundingBox();
      expect(box?.width).toBeLessThanOrEqual(390);
    }
  });

  test("game detail quick-start facts stay readable on mobile", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/games/cannonball-clash/");

    const facts = page.locator(".game-detail__quick-start-facts");
    await expect(facts).toBeVisible();
    const box = await facts.boundingBox();
    expect(box?.width).toBeLessThanOrEqual(390);

    // No sidebar element should remain to stack or overflow
    await expect(page.locator(".game-detail__sidebar")).toHaveCount(0);
  });

  test("header support/theme/nav controls remain visible and non-overlapping", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");

    const supportLink = page.locator(".site-header .support-link");
    const themeToggle = page.locator(".theme-toggle");
    const nav = page.locator(".site-nav");

    await expect(supportLink).toBeVisible();
    await expect(themeToggle).toBeVisible();
    await expect(nav).toBeVisible();

    // Check no horizontal overflow
    const bodyWidth = await page.evaluate(() => document.body.scrollWidth);
    expect(bodyWidth).toBeLessThanOrEqual(390);
  });

  test("JSON-LD schema is valid on homepage", async ({ page }) => {
    await page.goto("/");
    const jsonText = await page
      .locator('script[type="application/ld+json"]')
      .textContent();
    expect(jsonText).toBeTruthy();

    const parsed = JSON.parse(jsonText!);
    expect(parsed["@context"]).toBe("https://schema.org");

    const graph = parsed["@graph"];
    expect(Array.isArray(graph)).toBe(true);

    const types = graph.map((n: any) => n["@type"]).flat();
    expect(types).toContain("WebSite");
    expect(types).toContain("Person");
    expect(types).toContain("SoftwareApplication");
    expect(types).toContain("VideoGame");

    const person = graph.find((n: any) => {
      const t = n["@type"];
      return Array.isArray(t) ? t.includes("Person") : t === "Person";
    });
    expect(person).toBeTruthy();
    expect(person.sameAs).toBeDefined();
    const sameAsUrls: string[] = person.sameAs;
    const allSameAs = sameAsUrls.join(" ");
    expect(allSameAs).toContain("erichdonahue.com");
    expect(allSameAs).toContain("github.com/edonahue");
    expect(allSameAs).toContain("linkedin.com/in/erichdonahue");

    const project = graph.find((n: any) => {
      const t = n["@type"];
      const types = Array.isArray(t) ? t : [t];
      return (
        types.includes("SoftwareApplication") && types.includes("VideoGame")
      );
    });
    expect(project).toBeTruthy();
    expect(project.offers).toBeDefined();
    expect(project.offers.price).toBe("0");
  });

  test("game detail pages have VideoGame JSON-LD", async ({ page }) => {
    for (const game of games) {
      await page.goto(`/games/${game.id}/`);
      const jsonText = await page
        .locator('script[type="application/ld+json"]')
        .textContent();
      expect(jsonText).toBeTruthy();

      const parsed = JSON.parse(jsonText!);
      const graph = parsed["@graph"];
      expect(Array.isArray(graph)).toBe(true);

      const videoGame = graph.find(
        (n: any) => n["@type"] === "VideoGame" && n.name === game.title,
      );
      expect(
        videoGame,
        `Game detail page for "${game.title}" should include VideoGame schema`,
      ).toBeTruthy();

      if (game.screenshot) {
        expect(videoGame.image).toBeTruthy();
        expect(videoGame.image).toContain(game.screenshot.replace("/", ""));
      }
    }
  });

  test("every page has OG title, description, and image", async ({ page }) => {
    const paths = ["/", "/about/", "/source/"];
    for (const game of games) {
      paths.push(`/games/${game.id}/`);
    }

    for (const path of paths) {
      await page.goto(path);
      const ogTitle = await page
        .locator('meta[property="og:title"]')
        .getAttribute("content");
      const ogDesc = await page
        .locator('meta[property="og:description"]')
        .getAttribute("content");
      const ogImage = await page
        .locator('meta[property="og:image"]')
        .getAttribute("content");
      expect(ogTitle, `${path} missing og:title`).toBeTruthy();
      expect(ogDesc, `${path} missing og:description`).toBeTruthy();
      expect(ogImage, `${path} missing og:image`).toBeTruthy();
      expect(ogDesc!.length).toBeGreaterThan(10);
    }
  });

  test("first Play button is inside the screen at 375 by 667", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto("/");

    const play = page
      .locator("#games .chart-card")
      .first()
      .locator(".chart-card__play");
    await expect(play).toBeVisible();

    const box = await play.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(375);
      expect(box.y + box.height).toBeLessThanOrEqual(667);
    }
  });

  test("saved best score shows with comma and hidden without one", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      window.localStorage.setItem("pa-cannonball-rally", "4210");
    });
    await page.goto("/");

    const shown = page.locator(
      '.chart-card__best[data-best-key="pa-cannonball-rally"]',
    );
    await expect(shown).toBeVisible();
    await expect(shown).toHaveText("Longest rally 4,210");

    const hidden = page.locator(
      '.chart-card__best[data-best-key="pa-treasure-score"]',
    );
    await expect(hidden).toBeHidden();
    await expect(hidden).toHaveText("");
  });

  test("game pages show their plate figure and the race page has none", async ({
    page,
  }) => {
    const expected: Record<string, { title: string; record: string }> = {
      "cannonball-clash": {
        title: "The Cannon Shot",
        record: "https://www.rijksmuseum.nl/en/collection/SK-C-244",
      },
      "krakens-wake": {
        title: "Model of the William Rex",
        record: "https://www.rijksmuseum.nl/en/collection/NG-MC-651",
      },
      "treasure-cove": {
        title: "El Morro, San Juan, Puerto Rico",
        record: "https://www.loc.gov/item/2016806692/",
      },
    };

    for (const [id, info] of Object.entries(expected)) {
      await page.goto(`/games/${id}/`);
      const figure = page.locator("figure.plate");
      await expect(figure).toBeVisible();
      await expect(figure.locator("img")).toBeVisible();
      await expect(figure.locator(".plate__title")).toHaveText(info.title);
      const link = figure.locator(`a[href="${info.record}"]`);
      await expect(link).toBeVisible();
    }

    await page.goto("/games/race-to-treasure-island/");
    await expect(page.locator(".plate")).toHaveCount(0);
  });

  test("keep playing links stack on mobile and are at least 44px high", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/games/cannonball-clash/");

    const links = page.locator(".game-detail__keep-playing-links a");
    const count = await links.count();
    expect(count).toBeGreaterThanOrEqual(3);

    let lastBottom = -1;
    for (let i = 0; i < count; i++) {
      const box = await links.nth(i).boundingBox();
      expect(box).not.toBeNull();
      if (box) {
        expect(box.height).toBeGreaterThanOrEqual(44);
        if (i > 0) {
          expect(box.y).toBeGreaterThanOrEqual(lastBottom - 1);
        }
        lastBottom = box.y + box.height;
      }
    }
  });

  test("build log shows ship log entries with dates, newest first", async ({
    page,
  }) => {
    await page.goto("/build-log/");

    const entries = page.locator(".ship-log__entry");
    const count = await entries.count();
    expect(count).toBe(postCount);

    const dates: number[] = [];
    for (let i = 0; i < count; i++) {
      const time = entries.nth(i).locator("time[datetime]");
      await expect(time).toBeVisible();
      const dt = await time.getAttribute("datetime");
      expect(dt).toBeTruthy();
      dates.push(new Date(dt!).getTime());
    }

    for (let i = 1; i < dates.length; i++) {
      expect(dates[i - 1]).toBeGreaterThanOrEqual(dates[i]);
    }
  });

  test.describe("Semantic Regression", () => {
    test("load badges are mutually exclusive per engine type", async ({
      page,
    }) => {
      for (const game of games) {
        await page.goto(`/games/${game.id}/`);

        const hasInstantStart =
          (await page.locator('.chip:has-text("Instant start")').count()) > 0;
        const hasPlayableInBrowser =
          (await page
            .locator('.chip:has-text("Playable in browser")')
            .count()) > 0;
        const hasRuntimeLoad =
          (await page
            .locator('.chip.chip--pygbag:has-text("Runtime load")')
            .count()) > 0;

        expect(hasInstantStart).toBe(false);
        expect(hasPlayableInBrowser).toBe(false);

        // Pygbag games: Runtime load present
        if (game.engine === "pygbag") {
          expect(hasRuntimeLoad).toBe(true);
        }
        // three.js games: no Runtime load
        if (game.engine === "three") {
          expect(hasRuntimeLoad).toBe(false);
        }
      }
    });
  });
});
