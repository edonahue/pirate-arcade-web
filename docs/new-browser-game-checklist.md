# New Browser Game Readiness Checklist

This checklist covers all steps to add a new browser-playable game to Pirate Arcade. Follow in order.

## Before you start

A new browser game is a page in `src/pages/play/` with its code in `src/games/<name>/`, made with three.js.

- [ ] Game concept chosen and approved
- [ ] Game ID chosen (lowercase kebab-case, e.g. `my-new-game`)

## 1. Create the game

```bash
# Create game code
mkdir -p src/games/<game-id>/
# Add your game code under src/games/<game-id>/.
# Add a play page at src/pages/play/<game-id>.astro with canvas#game-canvas and GameMenu.
# Publish state in window.__pa_game_state_json.
# Add tests in tests/<game-id>-match.spec.ts.
# See src/games/race-to-treasure-island/ and src/pages/play/ for examples.
```

No separate build step is needed. The site build bundles the game.

## 2. Update game data

```bash
# Edit src/data/games.json
# Add entry:
{
  "id": "<game-id>",
  "title": "<Game Title>",
  "classic": "<Classic Game Reference>",
  "description": "<One-sentence pitch>",
  "status": "browser-playable",
  "statusLabel": "Play in browser now",
  "browserUrl": "/play/<game-id>/",
  "desktopUrl": "https://github.com/edonahue/pirate-arcade/releases",
  "screenshot": "/images/screenshot-<game-id>.png",
  "controlMode": "<pong|breakout|asteroids|custom>",
  "engine": "three",
  "touchDifficulty": "easy|medium|harder",
  "touchDifficultyLabel": "Easiest on touch|Medium on touch|Harder on touch",
  "touchControls": "<Touch control summary>",
  "keyboardControls": "<Keyboard control summary>",
  "howToPlay": "<2-3 sentences for game detail page>",
  "tips": "<1-2 practical tips>",
  "firstPlayTip": "<One-liner for /play/ page>",
  "availabilityNote": "Playable in browser now, and also included in the desktop release.",
  "seoDescription": "<150-160 chars for meta description>",
  "features": ["Feature 1", "Feature 2", "Feature 3"]
}
```

## 3. Update service worker cache list

```bash
# Edit public/sw.js
# Add to ASSETS_TO_CACHE:
#   "/play/<game-id>/",
```

## 4. Update CSP headers

```bash
# Edit public/_headers
# Add entries for the new game:
# /play/<game-id>/
# /play/<game-id>/index.html
# /play/<game-id>/*
# Copy the CSP from an existing browser game and adjust it.
# Web-native games do not need unsafe-eval.
```

## 5. Run validation checks

```bash
npm run test:service-worker
npm run test:cache-versioning
npm run test:public-domain-art
npm run test:game-theming-source
```

## 6. Capture screenshots

```bash
# Build and capture real in-game screenshots
npm run capture:screenshots
# Output: public/images/screenshot-<game-id>.png (1280x720 PNG)
```

## 7. Validate screenshots

```bash
npm run test:screenshot-assets
# Validates: PNG format, 1280x720, aspect ratio, brightness, diversity, distinctness
```

## 8. Update SEO and discoverability

```bash
# These are automatically updated from games.json:
npm run build  # regenerates sitemap.xml with new routes
# Verify:
npm run seo:audit
```

## 9. Full validation

```bash
npm run verify:release:fast
# Or full gate with Playwright:
npm run verify:release:full
```

## 10. Manual testing

```bash
# Follow tests/TESTING_CHECKLIST.md
# Test on:
# - iPhone Safari (real device)
# - Android Chrome (real device)
# - iPad Safari (real device) - landscape
# - Desktop Chrome/Firefox/Safari
```

## Post-release verification

```bash
# After Cloudflare Pages deploy:
# 1. Visit https://pirate-arcade.com/play/<game-id>/
# 2. Verify CSP headers with: npm run test:check-headers
# 3. Run live parity: ALLOW_STALE_LIVE=1 npm run test:live-parity
# 4. Verify screenshots: npm run test:screenshot-assets
```

## Automated vs manual steps

| Step                      | Automated                         | Manual                                          |
| ------------------------- | --------------------------------- | ----------------------------------------------- |
| Sitemap generation        | ✅ `generate-sitemap.mjs`         |                                                 |
| SEO audit                 | ✅ `seo-audit.mjs`                |                                                 |
| CSP validation            | ✅ `check-cloudflare-headers.mjs` |                                                 |
| CSP header creation       |                                   | ✅ Edit `public/_headers`                       |
| Service worker cache list |                                   | ✅ Edit `public/sw.js`                          |
| Screenshot capture        | ✅ `capture:screenshots`          |                                                 |
| Screenshot validation     | ✅ `check-screenshot-assets.mjs`  |                                                 |
| Sitemap/llms.txt          |                                   | ✅ Edit manually                                |
| Play page and game code   |                                   | ✅ Create in `src/pages/play/` and `src/games/` |
| CSP header blocks         |                                   | ✅ Add to `public/_headers`                     |
| Service worker cache      |                                   | ✅ Edit `public/sw.js`                          |

## Template files reference

| File                 | Purpose                  | Location                          |
| -------------------- | ------------------------ | --------------------------------- |
| Play page            | Mounts a browser game    | `src/pages/play/`                 |
| Game code            | Game logic and rendering | `src/games/`                      |
| Game data entry      | Schema reference         | `src/data/games.json`             |
| Game detail page     | Auto-generates from data | `src/pages/games/[id].astro`      |
| CSP headers          | Per-game CSP blocks      | `public/_headers`                 |
| Service worker       | Cache list               | `public/sw.js`                    |
| Asset versions       | Version constants        | `scripts/game-asset-versions.mjs` |
| Game theming markers | Source verification      | `scripts/check-game-theming.mjs`  |

## Common pitfalls

| Issue                                          | Cause                              | Fix                                             |
| ---------------------------------------------- | ---------------------------------- | ----------------------------------------------- |
| CSP missing `! Content-Security-Policy` detach | Forgot detach line                 | Add `!` line before game CSP                    |
| Screenshot too dark                            | Captured before the game was ready | Wait for the game to fully load before capture  |
| SW doesn't cache game                          | Forgot to add to `ASSETS_TO_CACHE` | Edit `public/sw.js`                             |
| Sitemap missing route                          | Forgot to add to `games.json`      | Add `browserUrl` to game entry                  |
| `llms.txt` outdated                            | Manual file                        | Update `public/llms.txt` and `llms-full.txt`    |
| Desktop game shows browser link                | `browserUrl` set on desktop-only   | Ensure `browserUrl` only for `browser-playable` |

## Version bumping guide

| Change                        | Bump                                                    |
| ----------------------------- | ------------------------------------------------------- |
| Shared asset changed (CSS/JS) | `ASSET_VERSION` (e.g., `mobile-v5` → `mobile-v6`)       |
| SW behavior changed           | `CACHE_VERSION` (e.g., `pirate-arcade-games-v8` → `v9`) |
| New game added                | `ASSET_VERSION` if shared assets updated                |

## Quick reference commands

```bash
# Full new-game validation
npm run verify:release:fast

# Individual checks
npm run test:service-worker
npm run test:cache-versioning
npm run test:public-domain-art
npm run test:game-theming-source
npm run test:screenshot-assets
npm run test:performance-budgets
npm run test:visual-contrast
npm run test:copy-tone
npm run test:check-headers
npm run seo:audit
npm run test:css-tokens
npm run test:site-links
npm run test:game-registry
npm run test:html-structure

# Build & screenshot
npm run capture:screenshots
npm run test:screenshot-assets

# Full gate
npm run verify:release:full
```
