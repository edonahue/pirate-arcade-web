# Maintenance

## Game data

`src/data/games.json` is the single source of truth for all games.
Browser-playable entries have `browserUrl`; desktop-only entries do not.
Game status (`browser-playable` / `desktop-available`) is read by the site
and by multiple scripts (`check-game-cache-versioning.mjs`,
`capture-browser-game-screenshots.mjs`, `check-screenshot-assets.mjs`).

**Rules:**

- Never hardcode a game list in a script — read from `games.json` and filter
  by `status === "browser-playable"`.
- All public games are browser-playable; do not add a desktop-only entry
  unless a real product decision restores one.
- Game IDs must match directory names in `public/play/<id>/`.

## Original Python sources

The original Python games in `scripts/pygbag-port/` came from Pygbag.
The referee lives in `scripts/port-referee/`.
Their tests still run with `npm run test:unit:python`.

## Browser game screenshots

Production screenshots (`public/images/screenshot-<id>.png`, 1280x720 PNG)
are committed static assets — never generated at build time.

### Capture

```sh
npm run capture:screenshots   # builds + previews + captures all browser-playable games
```

The script (`scripts/capture-browser-game-screenshots.mjs`):

1. Reads game list from `games.json` (browser-playable only).
2. Builds the site, starts `astro preview`, polls HTTP for readiness.
3. For each game, opens headless Chromium at 1280x720, waits for the
   game to be ready, presses the start key, waits 3s, snaps
   `canvas.toDataURL("image/png")`.
4. Resizes 1600x900 → 1280x720 via Sharp.
5. Always kills the preview process.

Capture only browser-playable games from `/play/`.

### Validation

```sh
npm run test:screenshot-assets  # file format + pixel content check
```

The validator (`scripts/check-screenshot-assets.mjs`):

- Reads game list from `games.json`.
- Checks: file exists, size 5KB–2MB, PNG signature, IHDR (≥1280x720,
  aspect within 2% of 16:9, 8-bit RGB/RGBA).
- Decompresses IDAT with built-in zlib, defilters scanlines, samples pixels
  for brightness (avg > 15) and color diversity (range > 5) — catches
  blank/dark/uniform screenshots.
- SHA-256 distinctness check (no accidental duplicate).

## Release gates

Three local verification commands (defined in `scripts/verify-release.mjs`):

```sh
npm run verify:release:fast   # deterministic checks
npm run verify:release:full   # fast + Playwright tests
npm run test:lhci             # Lighthouse CI audit (requires build)
```

The fast gate checks:

- format (`npm run format:check`)
- typecheck (`npm run typecheck`)
- build (`npm run build`)
- SEO audit (`npm run seo:audit`)
- copy tone (`npm run test:copy-tone`)
- CSS tokens (`npm run test:css-tokens`)
- visual contrast (`npm run test:visual-contrast`)
- dependency hygiene (`npm run check:dependency-hygiene`)
- cloudflare headers (`npm run test:check-headers`)
- browser game consistency
- service worker (`npm run test:service-worker`)
- cache versioning (`npm run test:cache-versioning`)
- HTML structure (`npm run test:html-structure`)
- public domain art (`npm run test:public-domain-art`)
- game theming source (`npm run test:game-theming-source`)
- screenshot assets (`npm run test:screenshot-assets`)
- performance budgets (`npm run test:performance-budgets`)
- site links (`npm run test:site-links`)
- game registry (`npm run test:game-registry`)
- repository docs (`npm run test:docs`)
- race ship assets (`npm run test:race-ship-assets`)

The full gate adds:

- site theme (`npm run test:site-theme`)
- a11y, with axe scans and strict color-contrast on all non-game pages (`npm run test:a11y`)
- mobile layout (`npm run test:mobile-layout`)
- iPad layout (`npm run test:ipad-layout`)
- iPad playability (`npm run test:ipad-playability`)
- web native game tests (`npm run test:web-native-games`)
- game prewarm (`npm run test:game-prewarm`)
- Captain's Log (`npm run test:captains-log`)
- keyboard interaction tests
- Lighthouse CI (`npm run test:lhci`)

**Before pushing, always run:**

```sh
npm run verify:release:fast
```

## Lighthouse CI

Lighthouse runs in GitHub Actions as a smoke and baseline audit:

- Stable Chrome is installed explicitly via `browser-actions/setup-chrome`
- Reports are uploaded as workflow artifacts (`.lighthouseci/`, retained 7 days)
- Category and timing assertions are currently **warning-level** (minScore 0.5)
- The workflow fails when: Chrome cannot run, Lighthouse collection crashes, assertion execution crashes, or configuration is syntactically invalid
- The workflow does **not** currently fail for ordinary performance-score warnings
- `budget.json` was **removed** — it was never connected to `lighthouserc.cjs`
  (the `budgetsFile` key was absent from the assertion config)

Future calibration work:

- Inspect multiple successful CI artifacts
- Establish representative median and low-percentile scores
- Ratchet one category at a time
- Avoid tuning thresholds from a single run

Rule: "Do not loosen Lighthouse thresholds merely to make CI green without documenting the observed score and the reason."

## Service worker

`public/sw.js` is a classic service worker (no `import` statements).

**Cache version** (`CACHE_VERSION` constant in `public/sw.js`) must match
`CACHE_VERSION` in `scripts/game-asset-versions.mjs`. Both are
`"pirate-arcade-games-v19"`. Bump both when game assets change.

Run `npm run test:cache-versioning` to check that the cache version values stay in sync.

**ASSETS_TO_CACHE** lists stable same-origin assets cached on install.
Currently it contains only `/favicon.svg`.

Validated automatically by `check-service-worker-compat.mjs`.

**Cache behavior:**

- Versioned assets (`?v=` or `?h=` query): **cache-first**.
- Game archive `.tar.gz` files (unversioned fallback): **cache-first**.
- Game shell JS/CSS (identified by `isGameShell` in the fetch strategy):
  **network-first** so updates arrive immediately.
- HTML pages (documents): **network-first**.
- `/favicon.svg`: **cache-first**.
- Everything else (including screenshots): **stale-while-revalidate**.
- `ACTIVATE` lifecycle: deletes all caches not matching the current
  `CACHE_VERSION`.

**When adding a new game, you must update sw.js:**

1. Add `url.pathname.startsWith("/play/<id>/")` to the `isGameShell` block
   in the fetch strategy.

This is validated automatically by `check-service-worker-compat.mjs`.

Screenshots use stale-while-revalidate by default. After a deploy
updates a screenshot, users see the current version after at most one
page load with the new SW active. To force an immediate refresh from a
previous SW version, hard-refresh (Ctrl+Shift+R).

## Game asset versioning

`scripts/game-asset-versions.mjs` is the source of truth for version strings used by game assets.

- `ASSET_VERSION` is the shared asset version string.
- `CACHE_VERSION` is the service worker cache name and must match `CACHE_VERSION` in `public/sw.js`.
- When game assets change, bump the version values and keep the two `CACHE_VERSION` values in sync.

```sh
npm run test:cache-versioning  # checks cache and asset version consistency
```

## Content Security Policy

`public/_headers` defines route-specific CSP:

- **Global (`/*`):** `script-src 'wasm-unsafe-eval'` (NOT `unsafe-eval`).
  - `wasm-unsafe-eval` is allowed globally but may be unnecessary on
    non-game pages. Removing it requires Playwright validation to ensure
    no inline script or Astro feature uses WASM.
- **Game routes (`/play/*`):** CSP is detached via `!` prefix and
  re-added with `unsafe-eval` (required by the game runtime).

`scripts/check-cloudflare-headers.mjs` validates CSP — it derives game
routes from `games.json` dynamically, so adding a new game to the data
file automatically ensures it's checked.

**When adding a new game**, add 3 route blocks to `public/_headers`:
`/play/<id>/`, `/play/<id>/index.html`, `/play/<id>/*`. Each must have
`! Content-Security-Policy` detach and a full permissive CSP.

Run `npm run test:check-headers` to validate CSP.

## Dependency hygiene

`scripts/check-dependency-hygiene.mjs` uses **explicit allowlists**:

- `ALLOWED_RUNTIME_DEPS` — contains **phaser** (production dependency).
  Race to Treasure Island imports it at runtime/build time. Only add to this
  list for genuine runtime packages needed by browser-playable games.
- `ALLOWED_DEV_DEPS` — 56 intentional dev-only packages (build, test,
  lint, validation tooling).

The validator scans every `import`/`require` in `src/` and `scripts/` and
fails if any resolved package is not in the allowlists. It skips Node.js
built-ins, `astro:` imports, and relative/glob imports.

**If you add a new dev dependency:**

1. `npm install --save-dev <package>` (never `--save`)
2. Add the package name to `ALLOWED_DEV_DEPS` in `check-dependency-hygiene.mjs`
3. Run `npm run check:dependency-hygiene` to verify

## Dependabot

`.github/dependabot.yml` runs weekly (Monday) for npm and GitHub Actions.
Grouped by dependency type (dev vs production for npm). Labels: `dependencies`.

## CI pipeline

`.github/workflows/ci.yml` has four jobs:

| Job          | Steps                                                                   | Duration |
| ------------ | ----------------------------------------------------------------------- | -------- |
| `verify`     | Full fast release gate (format, typecheck, build, 24 post-build checks) | ~1 min   |
| `playwright` | Playwright browser tests (chromium)                                     | ~10 min  |
| `shell-test` | Cross-browser tests (chromium, WebKit, iPad)                            | ~3 min   |
| `lighthouse` | Lighthouse CI smoke/baseline audit                                      | ~2 min   |

The `verify` job runs the complete fast gate via `npm run verify:release:fast`.
All downstream jobs (`playwright`, `shell-test`, `lighthouse`) also build from
source (the ~3s build time makes artifact reuse offer negligible savings).

## Performance budgets

### Asset-size budgets (`scripts/check-performance-budgets.mjs`)

- Total CSS size < 50 KB (gzipped).
- Total JS size < 500 KB (gzipped, includes Phaser).
- Total HTML size < 100 KB (gzipped per page).
- Total image size < 3 MB (raw).
- Budgets are computed **recursively** from `dist/` (all subdirectories scanned).
- Supports `--json-output` flag for CI consumption.
- Budget-checking functions are exported for **unit testing** (16 tests in `tests/unit/check-performance-budgets.test.ts`).
- Runs from `dist/` after build.

```sh
npm run test:performance-budgets
```

Lighthouse route budgets (`budget.json`) have been **removed** — the file was never loaded by `lighthouserc.cjs`. Asset-size budgets are the sole budget enforcement mechanism.

## HTML structure

```sh
npm run test:html-structure
```

Checks the built HTML output.

## Public domain art

```sh
npm run test:public-domain-art
```

Checks the public domain art assets and metadata.

## Game theming source

```sh
npm run test:game-theming-source
```

Checks the game theming source files.

## Site links

```sh
npm run test:site-links
```

Checks internal site links.

## Game registry

```sh
npm run test:game-registry
```

Checks that the game registry and game data stay consistent.

## Repository docs

```sh
npm run test:docs
```

Checks repository documentation rules.

## Race ship assets

```sh
npm run test:race-ship-assets
```

Checks the Race to Treasure Island ship assets.

## Copy tone

```sh
npm run test:copy-tone
```

Checks site copy against the project tone rules.

## New browser game architecture & checklist

- **ADR 0001** (`docs/adr/0001-fourth-browser-game-architecture.md`):
  Original fourth-browser-game decision (Pygame in browser). **Superseded by ADR 0002.**
- **ADR 0002** (`docs/adr/0002-race-to-treasure-island-phaser.md`):
  Documents the decision to build Race to Treasure Island as a web-native
  Phaser 3 game instead of continuing with the previous browser runtime.
- **New game checklist** (`docs/new-browser-game-checklist.md`): 22-step
  checklist covering everything from source setup through post-release
  verification.
- **Scaffold script** (`scripts/create-browser-game-scaffold.mjs`):
  Dry-run-first tool that creates a new game shell from template. Run
  with `--id <game-id> --title "Game Title"` to preview, add `--apply`
  to write files.

## Other commands

```sh
npm run dev
npm run preview
npm run format
npm run check
npm run indexnow:submit
npm run test:unit
npm run test:unit:js
npm run test:python-games
npm run test:unit:watch
npm run test:e2e
npm run test:e2e:headed
npm run test:e2e:debug
npm run test:e2e:report
npm run test:web-native-games:chromium
npm run test:game-matches
npm run test:site-game-content
npm run test:visual-polish
npm run test:live-headers
npm run test:live-parity
npm run test:pygbag-exit-lifecycle
```

## CSS tokens

```sh
npm run test:css-tokens
```

Checks that CSS uses the expected theme tokens.

## Visual contrast

`scripts/check-visual-contrast.mjs` checks theme tokens for WCAG AA
compliance (4.5:1 for normal text, 3:1 for large text). Run after
CSS token changes.

```sh
npm run test:visual-contrast
```
