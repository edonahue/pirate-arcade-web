# Web-Native Browser Game Checklist

This checklist covers the steps to add a web-native (three.js/Astro) browser game to Pirate Arcade, as distinct from the Pygbag path documented in `docs/new-browser-game-checklist.md`.

## Prerequisites

- [ ] Game designed and scoped (MVP scope)
- [ ] Art assets sourced (CC0 or original, documented in ASSET_CREDITS.md)

## Implementation

- [ ] Create game directory: `src/games/<id>/`
- [ ] Implement game as TypeScript three.js scene and render loop
- [ ] Export a factory function or class for the Astro page to use
- [ ] Add game to `src/data/games.json` with `status: "browser-playable"` and `engine: "three"`
- [ ] Add/update control mode in `src/data/games.ts` (e.g. `"racer"`)
- [ ] Create `src/pages/play/<id>.astro` with `canvas#game-canvas` and `GameMenu`
- [ ] Publish state in `window.__pa_game_state_json`
- [ ] Wire game to `__paBootMetrics` for screenshot/test detection

## Validation Integration

- [ ] `check-browser-game-shells.mjs` — ensure skips web-native games (no shell HTML, no archive, no Pygbag invariants)
- [ ] `check-service-worker-compat.mjs` — ensure web-native game NOT in ASSETS_TO_CACHE or isGameShell (handled by Vite/Astro)
- [ ] `check-cloudflare-headers.mjs` — ensure no CSP rule needed (global CSP suffices; no `unsafe-eval`)
- [ ] `check-performance-budgets.mjs` — adjust `dist/assets` JS budget for three.js bundle
- [ ] `seo-audit.mjs` — auto-detects from `games.json` (should pass automatically)
- [ ] `generate-sitemap.mjs` — auto-detects from `games.json`
- [ ] `check-screenshot-assets.mjs` — auto-detects (run after screenshot captured)

## Screenshot Pipeline

- [ ] Extend `capture-browser-game-screenshots.mjs` to handle web-native games:
  - [ ] Detect game-ready via `window.__pa_game_state_json` (not `__paBootMetrics`)
  - [ ] Use seed mode (`?seed=test&screenshot=1`) for deterministic output
  - [ ] Hide shell UI overlays
  - [ ] Press start key, wait for gameplay frames
  - [ ] Capture canvas.toDataURL
- [ ] Run `npm run capture:screenshots` → commit screenshot
- [ ] Run `npm run test:screenshot-assets` to validate

## Playwright Tests

- [ ] Add tests in `tests/<id>-match.spec.ts` for the game
- [ ] Test: page loads, canvas renders, game responds to input
- [ ] Test: no JS errors during boot
- [ ] Test: seed mode produces consistent output

## Documentation

- [ ] Update `src/pages/play.astro` copy to be engine-agnostic (not just "Pygbag/WebAssembly")
- [ ] Update `COPY_GUIDE.md` if needed for new game tone
- [ ] Update `docs/adr/0001-fourth-browser-game-architecture.md` to reference ADR 0002
- [ ] Add ASSET_CREDITS.md in game directory for art sources

## Release

- [ ] Run `npm run verify:release:fast` (deterministic checks)
- [ ] Run `npm run verify:release:full` (includes Playwright)
- [ ] Commit with descriptive message
