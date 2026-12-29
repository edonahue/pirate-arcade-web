# Testing

**This file documents the Playwright test harness.** For the manual
real-device smoke checklist, see
[`tests/TESTING_CHECKLIST.md`](tests/TESTING_CHECKLIST.md).

For the **Post-Change Hardening Pass** checklist (CI checks, local parity, cache validation), run:

```bash
# Run the full validation suite
npm run test:service-worker
npm run test:css-tokens

# Compare repo against live site (post-deploy, informational)
ALLOW_STALE_LIVE=1 npm run test:live-parity
```

---

## Overview

The test suite uses [Playwright](https://playwright.dev) Test with
TypeScript. It runs against a real build of the site served by
`astro preview` (port 4327), so it exercises the production code path
including the static-asset build.

> **Important:** `astro preview` does NOT serve Cloudflare Pages
> `_headers` rules. Header checks are done via a static parser
> (`scripts/check-cloudflare-headers.mjs`) that simulates Cloudflare's
> matching algorithm.

---

## Quick start

```bash
# Local development
npm run dev

# Production build
npm run build

# Preview the built site
npm run preview

# Type checking and formatting
npm run typecheck
npm run format
npm run format:check

# SEO and indexing helpers
npm run seo:audit
npm run indexnow:submit

# Full local check (format, typecheck, build, SEO audit)
npm run check

# Full Playwright run (all projects, all suites)
npm run test:e2e

# Web-native game smoke tests (desktop browsers)
npm run test:web-native-games

# Web-native game smoke tests (Chromium only)
npm run test:web-native-games:chromium

# Game match tests
npm run test:game-matches

# Accessibility (axe-core)
npm run test:a11y

# Built HTML structure (jsdom — no server required, all BaseLayout pages)
npm run test:html-structure

# Service worker compatibility + cache versioning + HTML consistency
# (classic SW, no top-level imports, WARM_CACHE lifecycle, correct
# CACHE_VERSION)
npm run test:service-worker

# Site visual smoke tests (homepage, play, about, build-log)
npm run test:site-theme

# Site game content checks
npm run test:site-game-content

# Captain's Log checks
npm run test:captains-log

# Game prewarm verification (standalone CTAs, GameCard, WARM_CACHE, single-installer, dedup)
npm run test:game-prewarm

# CSS token validation (ensure all var() references are defined)
npm run test:css-tokens

# Dependency hygiene (check for misclassified deps)
npm run check:dependency-hygiene

# Mobile layout (canvas positioning, touch control sizing)
npm run test:mobile-layout

# iPad layout checks
npm run test:ipad-layout

# iPad playability checks
npm run test:ipad-playability

# Mobile visual polish (header/nav, game card footer stacking, badge contrast, feature chip overflow, CTA fit)
npm run test:visual-polish

# Visual contrast checks
npm run test:visual-contrast

# Performance budgets
npm run test:performance-budgets

# Cache versioning checks
npm run test:cache-versioning

# Cloudflare _headers checks (static parser)
npm run test:check-headers

# Live deployed header checks (manual, post-deploy)
npm run test:live-headers

# Live/repo parity check (informational, ALLOW_STALE_LIVE=1 to skip failures)
npm run test:live-parity

# Site link checks
npm run test:site-links

# Game registry checks
npm run test:game-registry

# Public domain art checks
npm run test:public-domain-art

# Game theming source checks
npm run test:game-theming-source

# Race ship asset checks
npm run test:race-ship-assets

# Copy tone checks
npm run test:copy-tone

# Repository docs checks
npm run test:docs

# Screenshot assets — IHDR/format/size/distinctness validator (no deps)
npm run test:screenshot-assets

# Refresh production screenshots (real browser-gameplay frames, 1280x720 PNG)
npm run capture:screenshots

# Unit tests
npm run test:unit
npm run test:unit:js
npm run test:unit:python
npm run test:python-games
npm run test:unit:watch

# Exit lifecycle checks
npm run test:pygbag-exit-lifecycle

# Release verification
npm run verify:release:fast
npm run verify:release:full

# HTML report of the most recent run
npm run test:e2e:report
```

All of the above scripts run against the **chromium-desktop** project by
default unless a `--project=...` flag is passed. To target a different
project explicitly, pass `--project=firefox-desktop` (or any project
name from `playwright.config.ts`).

---

## Test architecture

```
playwright.config.ts            # Playwright projects + webServer (astro preview)
tests/
  unit/                         # Vitest and Python unit tests
  TESTING_CHECKLIST.md          # Manual real-device checklist
```

### Projects

`playwright.config.ts` defines seven browser projects:

- `chromium-desktop` — Desktop Chrome (Playwright `Desktop Chrome`)
- `firefox-desktop` — Desktop Firefox
- `webkit-desktop` — Desktop Safari (Playwright `Desktop Safari`)
- `mobile-chrome` — Pixel 5 profile
- `mobile-safari` — iPhone 13 profile
- `ipad-safari` — iPad Safari (portrait)
- `ipad-landscape` — iPad Safari (landscape)

> **Mobile emulation is not real-device testing.** Playwright's device
> descriptors emulate viewport, user-agent, and pointer characteristics,
> but they do not reproduce:
>
> - iOS Safari's stricter autoplay policy
> - Real GPU rasterization differences
> - Real touch gesture timing (real devices have a longer "tap" threshold)
> - Hardware-mediated orientation events
>
> Use the Playwright suite as a CI-friendly smoke baseline, then run
> [`tests/TESTING_CHECKLIST.md`](tests/TESTING_CHECKLIST.md) on real
> hardware before each release.

### WebServer

The Playwright config runs `npm run build && npm run preview` against
port 4327 before tests start. If a server is already running on that
port (`reuseExistingServer: true`), Playwright reuses it. This makes
debugging with `npm run preview` outside of Playwright convenient.

### Workers

`workers: 1` and `fullyParallel: false` are set in the config.

### Python unit tests (`npm run test:unit:python`)

Python publisher, game-source contract, and game-specific tests run via the
custom test runner (`scripts/run-python-game-tests.py`) using `unittest`:

| File                                       | Tests | Purpose                                                                                                                                                                                                                           |
| ------------------------------------------ | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tests/unit/test_pa_state.py`              | 34    | `StatePublisher` lazy API: factory call counting, event-key change detection, active/static heartbeat, dedup, force publish, counter reconciliation, on-demand stats snapshot                                                     |
| `tests/unit/test_game_source_contract.py`  | 33    | Game source ownership (shared publisher import, no direct DOM/JSON/builtins), API pattern (`_state_event_key`, `_build_game_state`, lazy factory), event-key exclusion of continuous values, Breakout scan removal from `_update` |
| `tests/unit/test_runner_self.py`           | 11    | Runner infrastructure self-tests: parse_test_counts, alias resolution                                                                                                                                                             |
| `tests/unit/test_pa_loop.py`               | 37    | `FixedStepTimer`, `LoopMetrics`, `PageHidden`, `PresentGate`, `should_draw`                                                                                                                                                       |
| `tests/unit/test_cannonball_clash.py`      | 68    | Cannonball Clash game mechanics                                                                                                                                                                                                   |
| `tests/unit/test_treasure_cove.py`         | 110   | Treasure Cove game mechanics                                                                                                                                                                                                      |
| `tests/unit/test_kraken_stress.py`         | 8     | Kraken's Wake stress tests (non-NaN, no crash, phase transitions)                                                                                                                                                                 |
| `tests/unit/test_game_runtime_contract.py` | 7-11  | Runtime contract per game (instantiation, update, draw, pause, game-over, stage/paddle/ball)                                                                                                                                      |

Run with:

```sh
npm run test:unit:python  # all Python tests
npm run test:python-games # same Python test runner
npm run test:unit:js      # JS unit tests
npm run test:unit          # JS + Python combined
npm run test:unit:watch    # JS unit tests in watch mode
```

---

## What each test catches

### `tests/a11y.spec.ts` (accessibility)

- Uses `@axe-core/playwright` to scan all 4 browser game pages on initial DOM
  (Kraken's Wake and Race to Treasure Island added in Phase 8).
- All 5 static pages scanned: `/`, `/play/`, `/about/`, `/source/`, `/credits/`.
- All 5 game detail pages scanned: `/games/*/`.
- Four keyboard-navigation tests: skip-to-content link, visible focus indicators
  on all focusable elements, main nav link reachability, homepage tab focus
  visibility, `/play/` tab-focus trap detection.
- Asserts no **critical** or **serious** WCAG 2.1 AA violations.
- Rules disabled (game shells only): `color-contrast` — canvas overlays
  have fixed non-theme colors; `meta-viewport` — `user-scalable=no` required
  for game canvases; `region` — overlays above canvas are not in landmarks.
- Static pages (/, /play/, /about/, /source/, /credits/) and game detail pages
  (/games/\*/) run with **no rules disabled** — color-contrast is enforced.

### `npm run test:web-native-games` (web-native game smoke tests)

- Runs the Playwright suite for the browser-playable games on desktop browsers.
- Covers the four current games: Cannonball Clash, Treasure Cove, Kraken's Wake, and Race to Treasure Island.
- Use `npm run test:web-native-games:chromium` for a faster Chromium-only pass.

### `npm run test:game-matches` (game match tests)

- Runs Playwright match-level tests for the browser games.
- Use this when changing game rules, scoring, or match flow.

### `npm run test:site-theme` (site visual smoke)

- Checks the main site pages render with the expected theme and layout.

### `npm run test:site-game-content` (site game content)

- Checks game pages and listings against the shared game data.

### `npm run test:captains-log` (Captain's Log)

- Checks the Captain's Log page and its content.

### `npm run test:game-prewarm` (game prewarm)

- Checks game prewarm behavior, including standalone calls to action, game card prewarm, and warm cache deduplication.

### `npm run test:mobile-layout` (mobile layout)

- Checks mobile layout for the game pages, including canvas positioning and on-screen control sizing.

### `npm run test:ipad-layout` and `npm run test:ipad-playability` (iPad)

- `test:ipad-layout` checks iPad layout in portrait and landscape.
- `test:ipad-playability` checks that the games remain playable on iPad Safari.

### `npm run test:visual-polish` (mobile visual polish)

- Checks mobile visual details such as header and nav layout, game card stacking, badge contrast, and call-to-action fit.

### `npm run test:visual-contrast` (visual contrast)

- Checks contrast rules for the site.

### `npm run test:html-structure` (built HTML structure)

- Checks the built HTML for all pages that use the shared base layout.
- Runs with jsdom and does not need a running server.

### `npm run test:service-worker` (service worker)

- Checks service worker compatibility, cache versioning, and HTML consistency.
- Confirms the service worker stays a classic script with the expected cache lifecycle.

### `npm run test:cache-versioning` (cache versioning)

- Checks that cache versioning stays consistent.

### `npm run test:css-tokens` (CSS tokens)

- Checks that CSS variable references resolve to defined tokens.

### `npm run test:public-domain-art` (public domain art)

- Checks public domain art assets and their metadata.

### `npm run test:game-theming-source` (game theming source)

- Checks game theming values in source.

### `npm run test:performance-budgets` (performance budgets)

- Checks asset and route size budgets.

### `npm run test:site-links` (site links)

- Checks internal site links.

### `npm run test:game-registry` (game registry)

- Checks that game registry data stays consistent.

### `npm run test:race-ship-assets` (race ship assets)

- Checks the ship assets used by Race to Treasure Island.

### `npm run test:copy-tone` (copy tone)

- Checks site copy against the project's tone rules.

### `npm run test:docs` (repository docs)

- Checks repository documentation for expected structure and content.

### `npm run test:check-headers` and `npm run test:live-headers` (headers)

- `test:check-headers` runs the static parser for `public/_headers`.
- `test:live-headers` checks the deployed site's response headers.

### `npm run test:pygbag-exit-lifecycle` (exit lifecycle)

- Checks exit lifecycle behavior on game pages.

### `npm run verify:release:fast` and `npm run verify:release:full` (release verification)

- `verify:release:fast` runs the fast release checks.
- `verify:release:full` runs the full release verification pass.

---

## CSP headers

The game pages require `'unsafe-eval'` in their `script-src` CSP directive.
Non-game routes (home page, arcade index) do NOT need `'unsafe-eval'`.

The CSP is configured in `public/_headers`, which is only interpreted by
Cloudflare Pages — not by `astro preview`. This created a subtle bug:

### Root cause: Cloudflare merges, browser enforces strictest

When a URL matches multiple `_headers` rules, Cloudflare **merges** headers
from all matching rules. Previously, the global `/*` CSP (without
`'unsafe-eval'`) was merged with the `/play/cannonball-clash/*` CSP (with
`'unsafe-eval'`). The browser received TWO `Content-Security-Policy`
headers and enforced the **stricter** one, which blocked `eval()`.

### Fix: `!` prefix to detach inherited CSP

Each game route now uses:

```
/play/cannonball-clash/*
  ! Content-Security-Policy
  Content-Security-Policy: ...game CSP with 'unsafe-eval'...
```

The `! Content-Security-Policy` line tells Cloudflare "do not inherit
the CSP from less specific rules." The subsequent `Content-Security-Policy`
line sets the correct game CSP. Only one effective CSP reaches the browser.

Three URL variants are covered for each game (directory path, `index.html`
file, and `*` glob) to handle all possible Cloudflare matching behaviors.

### Testing

- **`npm run test:check-headers`** — runs a static parser
  (`scripts/check-cloudflare-headers.mjs`) that simulates Cloudflare's
  `_headers` matching algorithm and asserts correct CSP per route.
- **`npm run test:live-headers`** — fetches the deployed site and checks
  the live `Content-Security-Policy` header (manual, post-deploy).

### Why `astro preview` did not catch this

Astro's built-in preview server serves static files but does NOT interpret
Cloudflare Pages `_headers`. Our Playwright suite could not detect the
CSP header merging bug because the game pages loaded successfully during
local preview. The bug only manifested on Cloudflare Pages.

---

## Debugging a failing test

1. **Read the error context.** Each failing test gets a
   `diagnostics-summary` and `diagnostics-full` attachment in the HTML
   report. Open them in `npx playwright show-report` (or
   `npm run test:e2e:report`).
2. **Re-run headed with debug.**
   ```bash
   npm run test:e2e:headed
   npm run test:e2e:debug
   ```
3. **Use `--grep` to isolate a single test.**
   ```bash
   npx playwright test --project=chromium-desktop --grep "test name"
   ```
4. **Check the saved trace and video.** Both are retained on failure
   under `test-results/`.

---

## Real-device testing (manual)

Playwright emulation covers most regressions, but it does **not** catch:

- iOS Safari audio policy differences
- Real touch event timing (emulated events are instant)
- iOS-specific browser behavior
- Hardware-mediated orientation events
- Real GPU rasterization performance

For these, see [`tests/TESTING_CHECKLIST.md`](tests/TESTING_CHECKLIST.md).
It walks through what to check on a real iPhone, Android device, and
iPad before each release.

---

## Browser game screenshots

The 4 production browser-game screenshots
(`public/images/screenshot-{cannonball-clash,treasure-cove,krakens-wake,race-to-treasure-island}.png`)
are committed static assets at 1280×720. They are NOT generated at
build time or on user devices — they are refreshed manually when a
game's visuals, theming, or boot path changes.

### Capture (real in-game frames)

```sh
npm run capture:screenshots
```

Chained as: `astro build && node scripts/capture-browser-game-screenshots.mjs`.

The script (`scripts/capture-browser-game-screenshots.mjs`):

1. Starts `astro preview` on `127.0.0.1:4321` (override with
   `PA_CAPTURE_HOST` / `PA_CAPTURE_PORT`).
2. For each of the 4 browser-playable games, launches a headless Chromium context at
   `1280×720` viewport, navigates to `/play/<id>/`, clicks once to
   unlock audio and create a user gesture for autoplay, waits for the
   game canvas to be ready and visible.
3. Presses the per-game start key, waits a few seconds for gameplay
   frames to render, then captures the frame.
4. Reads `canvas.toDataURL("image/png")` in the page, decodes the
   dataURL in Node, resizes the frame down to 1280×720 via Sharp
   (already a dependency), and writes the PNG.
5. Stops `astro preview` (always).

Per-game start key, ready-timeout (90s), and post-start settle (3s)
are constants at the top of the script. Console errors during
capture are logged but non-fatal.

### Validate (no-dep PNG IHDR parser)

```sh
npm run test:screenshot-assets
```

Asserts for each of the 4 browser PNGs:

- File exists at the expected path.
- File size is 5 KB – 2 MB.
- Valid PNG signature (8-byte magic).
- IHDR width ≥ 1280, height ≥ 720, aspect within 2% of 16:9.
- Bit depth 8, color type 2 (RGB) or 6 (RGBA).
- All 4 are byte-distinct (SHA-256 mismatch check).

Exits 0 on success, 1 on any failure. Included in
`verify:release:fast`.

### When to refresh

- A game gained or lost a major visual element (e.g. new paddle
  shape, new brick row, new nebula).
- A game's boot path changed and the previous screenshot might be a
  loading screen or stale state.
- A runtime or rendering change affected canvas behavior
  (resolution, alpha channel, etc.).

Do not refresh for small gameplay tuning — the validator is strict
on dimensions/ratio but the screenshots stay valid across minor
visual tweaks.

### Desktop screenshots

Desktop-only captures are out of scope for this site; only
browser-playable games are captured from `/play/`.

---

## Lighthouse CI

`npm run test:lhci` runs Lighthouse audits on 8 key routes as a **smoke and baseline audit**. Browser resolution: `CHROME_PATH` wins when explicitly supplied; otherwise local testing uses the installed Playwright Chromium (`scripts/run-lhci.mjs`). Run `npx playwright install chromium` if it is missing:

- `/` (homepage), `/play/` (game listing), `/about/` (static info)
- `/play/cannonball-clash/` (game page)
- `/play/race-to-treasure-island/` (game page)
- `/games/cannonball-clash/` (game detail page)

The `budget.json` route budgets file has been **removed** — it was never loaded by `lighthouserc.cjs` and the `budgetsFile` key was absent from the config. Asset-size budgets are now checked exclusively by `check-performance-budgets.mjs`.

Current CI behavior:

- Chrome installed via `browser-actions/setup-chrome` (stable)
- `CHROME_PATH: /usr/bin/google-chrome` explicitly set
- Separate `lhci collect` and `lhci assert` steps
- Category/timing assertions are **warning-level** (minScore 0.5)
- Reports uploaded as workflow artifacts (`.lighthouseci/`, 7-day retention)
- Desktop preset, 2 runs per URL. Requires built `dist/`.

This is a **smoke/baseline check** — Lighthouse execution and report generation are release-critical; current quality thresholds are intentionally permissive pending CI artifact calibration. Stronger thresholds will be calibrated from stored CI artifacts.

> `budget.json` was removed — it was never loaded by `lighthouserc.cjs`. Route-specific resource-size limits are now enforced exclusively by `check-performance-budgets.mjs`.

## When to add a new test

- **Behavior changed in production code?** Add a regression test in
  the appropriate test file.
- **New browser game added?** Add its entry to `src/data/games.json`.
- **New CSP directive or CDN URL?** Update `tests/TESTING_CHECKLIST.md`
  and consider adding a dedicated CSP check.

---

## Recent changes (2025-06-14)

### Ball speed tuning

- **Pong (Cannonball Clash):** `BALL_SPEED_INITIAL` 500 → 650
- **Breakout (Treasure Cove):** `BALL_BREAKOUT_SPEED` 450 → 650
- Progression unchanged: Pong `BALL_SPEED_INCREMENT=0.05`, `BALL_MAX_SPEED=1200`; Breakout `BALL_BREAKOUT_SPEED_INCREMENT=0.02`, `BALL_BREAKOUT_MAX_SPEED=800`
- Rally counting added to Pong (`rallyCount` resets per round)

### iPad test cleanup

- Removed conditional assertions (`if (stateBefore && stateAfter)`)
- Removed early returns after required assertions (`if (!box) return`)
- All outcome tests now require explicit state and numeric diffs

## Recent changes (2025-06-14)

### Treasure Cove — Fortress Siege + 3-stage system

- **Data model**: `self.ball` → `self.balls: list[Ball]`, `self.stage` (1-3), `self.max_stage=3`
- **Stage speeds**: 650 (Stage 1 Outer Wall) → 700 (Stage 2 Inner Fortress) → 750 (Stage 3 Treasure Vault)
- **4 brick types**: Standard (1-hit), Reinforced (2-hit, `BRICK_REINFORCED=1`), Powder-Keg (`BRICK_POWDER_KEG=2`, chain-explosion 1.5× grid radius, max 20 bricks), Treasure (`BRICK_TREASURE=3`, drops falling pickup)
- **Falling pickups** (`Pickup` class in `pickup.py`): Multiball (gold, creates 2 extra balls), Wide Paddle (cyan, 1.6× width, 8s), Slow Seas (green, 72% speed, 6s). Fall speed 180, lifetime 8s, label banner on collection.
- **Multi-ball**: `ball.clone()` with ±30–45° angle offsets, 3-ball cap, life lost only on final ball
- **Stage transition**: `stage_transition_phase` ("breached"→2s→"enter"→1.5s→playing), `run_complete` flag
- **HUD**: Stage (1/3), ball count when >1, power-up remaining time, crew lives (♠), score popups, flash panel

### Cannonball Clash — Rally Fever + Cursed Powder

- **Rally Fever**: Milestones at rally 5/10/15/20 (`RALLY_MILESTONES=[5,10,15,20]`); labels: RALLY 5, CANNONBALL FEVER, HIGH SEAS RALLY, LEGENDARY RALLY; ball glow tint tiers (gold→orange→red→magenta); trail length and particle count increase per tier
- **Cursed Powder**: `POWERUP_TYPE_CURSED_POWDER=1`, shrinks AI paddle to 65% height for 7s (purple icon/visual), timer refresh on recollect
- **Two pickup types**: Large paddle (gold chest) and Cursed Powder (purple icon, `POWERUP_SYMBOLS`)
- **AI paddle**: Height restored on timer expiry, pulse border while shrunk
