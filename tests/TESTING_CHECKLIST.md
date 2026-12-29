# Manual Real-Device Smoke Test Checklist

This is a companion to the Playwright test suite in
`tests/a11y.spec.ts`. Playwright
emulates iOS Safari and Android Chrome, but real devices behave
differently for several things that matter for these games:

- Audio autoplay policies are stricter on real iOS Safari
- Touch event timing, gesture model, and overscroll behave differently
- Orientation lock CSS `@media (orientation: portrait)` is reliable
  on emulated mobile, but real device orientation transitions have
  timing quirks
- Hardware acceleration and GPU rasterization differences affect performance

Use this checklist before each release to catch what automation misses.

## When to run this checklist

- Before merging a change to `public/_headers` (CSP)
- Before each Cloudflare Pages deploy that touches a game in `src/games/` or its page in `src/pages/play/`

## Release Candidate Quick Path (10-minute smoke pass)

For a quick confidence check before sharing or deploying:

- [ ] `npm run verify:release:fast` passes (static checks + build)
- [ ] Desktop: open `/` → click "Get the Arcade" → confirm `/play/` loads
- [ ] Desktop: open `/play/cannonball-clash/` → tap canvas → press Enter → confirm paddle moves with ArrowUp/ArrowDown
- [ ] Desktop: open `/play/treasure-cove/` → tap canvas → press Space → confirm ball launches
- [ ] Desktop: open `/play/krakens-wake/` → tap canvas → press ArrowUp → confirm thrust works
- [ ] Desktop: open `/play/race-to-treasure-island/` → confirm the countdown starts → confirm steering works with ArrowLeft/ArrowRight
- [ ] All four games: pause → resume → confirm no stuck controls
- [ ] Back to Arcade link works from all game pages
- [ ] Repeat load: reload any game page → confirm loads faster from cache (under 15s)
- [ ] Audio: first tap unlocks audio on all devices

If all above pass → ready to share/deploy. If any fail → run full checklist below.

## Devices to test

At minimum, run through this on:

- iPhone (latest iOS, Safari) - real device, not simulator
- Android (latest, Chrome) - real device
- iPad (latest iOS, Safari) - real device
- Desktop (Chrome, Firefox, Safari) - any of these is fine

## Per-game, per-device checklist

### 1. Page load (cold cache)

- [ ] Open the game URL in a private/incognito window
- [ ] Confirm the page returns 200 (no 404 or 5xx)
- [ ] Note the wall-clock time from page open to first frame; should
      be under 60 seconds on a typical broadband connection

### 2. Game start (user gesture)

- [ ] Tap or click the canvas
- [ ] Audio is unlocked (try: hit a wall, fire a cannon, etc.)
- [ ] Press Enter to start a new game (from menu)
- [ ] For Race to Treasure Island, confirm the countdown runs and the race begins
- [ ] Game state transitions from menu -> playing within 2 seconds

### 3. Cannonball Clash - desktop controls

- [ ] `ArrowUp` / `W` moves the right paddle up
- [ ] `ArrowDown` / `S` moves the right paddle down
- [ ] `Space` pauses and resumes
- [ ] `Escape` pauses and resumes
- [ ] `Enter` confirms menu options

### 4. Treasure Cove - desktop controls

- [ ] `ArrowLeft` / `A` moves the paddle left
- [ ] `ArrowRight` / `D` moves the paddle right
- [ ] `Space` launches the ball
- [ ] `Escape` pauses and resumes
- [ ] `Enter` confirms menu options

### 5. Kraken's Wake - desktop controls

- [ ] `ArrowLeft` / `A` rotates the ship port (counter-clockwise)
- [ ] `ArrowRight` / `D` rotates the ship starboard (clockwise)
- [ ] `ArrowUp` / `W` applies thrust
- [ ] `Space` fires cannons
- [ ] `Escape` pauses and resumes
- [ ] `P` toggles pause
- [ ] `Enter` confirms menu options

### 6. Race to Treasure Island - desktop controls

- [ ] `ArrowLeft` / `A` steers left
- [ ] `ArrowRight` / `D` steers right
- [ ] `Space` or `Shift` boosts
- [ ] `Escape` pauses and resumes during the race
- [ ] `P` toggles pause
- [ ] `Enter` restarts after the race ends
- [ ] On the result screen, `Escape` returns to the Arcade

### 7. Mobile landscape canvas size

- [ ] Verify `viewport-fit=cover` in meta viewport tag (notched devices)
- [ ] In landscape orientation, canvas fills most of viewport height (≥90%)
- [ ] Canvas aspect ratio is preserved (not stretched or distorted)
- [ ] Rotating portrait → landscape re-fits canvas within 500ms
- [ ] No part of the canvas extends beyond the visible viewport
- [ ] `env(safe-area-inset-*)` respected on notched devices

### 8. Pause and resume

- [ ] On each game, pause during gameplay
- [ ] Confirm the pause state appears (game is visibly paused)
- [ ] Resume and confirm the game continues correctly
- [ ] Repeat sequence: play → pause → resume → play (3 cycles)
- [ ] Pause and resume do not leave stuck movement or actions
- [ ] `#back-link` remains tappable while paused
- [ ] On Kraken's Wake specifically: pause then fire/thrust still works after resume
- [ ] On Cannonball Clash specifically: pause then paddle movement still works after resume
- [ ] On Treasure Cove specifically: pause then paddle movement and ball launch still work after resume
- [ ] On Race to Treasure Island specifically: pause then steering and boost still work after resume

### 9. Audio

- [ ] First user interaction unlocks audio (browser policy)
- [ ] Sound effects are audible during gameplay
- [ ] No audio before user interaction (verify with audio panel
      showing "blocked" or silence)
- [ ] Audio remains consistent after pausing and resuming
- [ ] Audio resumes after switching tabs and returning

### 10. Orientation (mobile only)

- [ ] Hold the device in portrait and confirm the page communicates landscape orientation
- [ ] Rotate to landscape and confirm the game is usable
- [ ] The game resumes correctly when rotating back to landscape

### 11. Background/foreground

- [ ] Switch to another app for 10 seconds, then return
- [ ] Game is still running, no error overlay
- [ ] Audio resumed appropriately (paused if other app uses audio)
- [ ] Repeat with the device locked, then unlocked

### 12. Reload and refresh

- [ ] Reload the page (F5 / pull-to-refresh)
- [ ] Game starts cleanly
- [ ] No console errors in Web Inspector / DevTools

### 13. Performance

- [ ] Frame rate is smooth (>30 FPS typical) on a mid-range device
- [ ] No visible stuttering during normal gameplay
- [ ] Memory usage stays stable over 5 minutes of play
      (check in browser dev tools)

### 14. Network errors

- [ ] Open DevTools Network tab
- [ ] All requests return 2xx (or expected redirects)
- [ ] No 4xx / 5xx on critical assets (css, js)
- [ ] No CSP violation reports in the console

### 15. Caching behavior

- [ ] First cold load: assets are fetched from network
- [ ] After the service worker installs, reload the page
- [ ] Second load: assets are served from cache where expected
- [ ] JS/CSS should show `(from ServiceWorker)` on repeat visits
- [ ] HTML page should show `(from ServiceWorker)` with `(from cache)` only if offline

### 16. CSP headers

- [ ] Open DevTools -> Network -> click the page request
- [ ] Inspect Response Headers
- [ ] `Content-Security-Policy` is present
- [ ] The CSP for game routes does NOT contain a comma-separated
      duplicate from the global `/*` rule (if it does, the `!` detach
      in `_headers` is broken)
- [ ] No `unsafe-eval` appears unless a route truly needs it

### 17. Mobile touch controls

- [ ] On a touch device, open each game in landscape
- [ ] Confirm touch controls respond and the game is playable
- [ ] Cannonball Clash: dragging on the game area moves the paddle
- [ ] Treasure Cove: touch controls move the paddle and launch the ball
- [ ] Kraken's Wake: touch controls steer, thrust, and fire
- [ ] Race to Treasure Island: touch controls steer and boost
- [ ] Releasing a control stops the action
- [ ] Touch controls do not block the back link
- [ ] No stuck movement after lifting a finger or after a cancelled touch
- [ ] On iPad, confirm touch controls work in landscape
- [ ] Pause and restart controls work on touch devices

### 18. Saved values

- [ ] Open a game in a private window and confirm it starts with no saved data errors
- [ ] Break a saved value in local storage and reload; the game should still start
- [ ] Confirm one bad saved value does not clear other saved values
- [ ] Confirm the game still works when local storage is unavailable

## After a game source or page change

- [ ] `npm run test:web-native-games` passes for the affected browser projects
- [ ] `npm run test:web-native-games:chromium` passes for a quicker browser smoke check
- [ ] `npm run test:game-matches` passes when match logic changed
- [ ] `npm run test:mobile-layout` passes when layout or touch behavior changed
- [ ] `npm run test:ipad-layout` passes when iPad layout changed
- [ ] `npm run test:ipad-playability` passes when iPad touch play changed
- [ ] `npm run test:site-game-content` passes when game page content changed
- [ ] `npm run test:a11y` passes when page structure changed
- [ ] `npm run test:site-theme` passes when shared styles or game pages changed
- [ ] `npm run test:visual-polish` passes when visual layout changed
- [ ] `npm run test:performance-budgets` passes when assets or loading changed

## Reporting issues

If you find a regression, capture:

- Device + OS version + browser version
- URL of the game
- Time to first frame
- Console errors / warnings
- Network failures
- Screenshot or screen recording
- A clear "Expected" vs "Actual" description

File as a GitHub issue with the label `bug: real-device` and link to
the relevant Playwright test if it should have caught this.

## Why Playwright is not enough

These specific things are NOT covered by the Playwright suite:

- iOS audio policy edge cases (real device, not emulated WebKit)
- Touch event timing (Playwright's tap is synthetic and instant)
- Hardware GPU behavior differences
- Cloudflare Pages `_headers` header merging (same-CSP-policy stacking
  bug — `astro preview` does not serve `_headers`)

## Visual / art direction smoke checklist

Optional manual pass to verify game visuals after a theming update.

- [ ] Cannonball Clash: player paddle (left) reads as a ship, not a rectangle
- [ ] Cannonball Clash: AI paddle (right) has distinct red/rum accent
- [ ] Cannonball Clash: power-up state adds gold glow
- [ ] Treasure Cove: longboat paddle reads as a skiff/barge, not a rectangle
- [ ] Treasure Cove: treasure cargo crate is visible amidships
- [ ] Treasure Cove: bricks have stone bevel appearance, not plain rectangles
- [ ] Treasure Cove: bricks show row-specific stone palette
- [ ] Kraken's Wake: ship has layered polygon sprite, sails, and flame effect
- [ ] Ball collision still feels aligned with visual paddle (no misleading
      wide hitbox)
- [ ] Mobile landscape: ship/longboat still readable at reduced scale
- [ ] `prefers-reduced-motion` respected (no unnecessary animation)
- [ ] Screenshots reflect new visuals if captured

The Playwright suite catches:

- DOM regression (missing elements, broken classes)
- Console error pattern regressions (TypeError, CSP, etc.)
- Basic keyboard input routing
- a11y violations via axe-core
- Lighthouse performance regressions (via `@lhci/cli`)

### CSP/header gap: how we compensate

Because Playwright runs against `astro preview` (not Cloudflare), CSP
header merging bugs are invisible to normal browser tests. We use two
compensations:

1. **Static parser** (`scripts/check-cloudflare-headers.mjs`) — simulates
   Cloudflare's `_headers` matching algorithm, reads `public/_headers`,
   and asserts correct CSP per route. Run with `npm run test:check-headers`.
2. **Live header checker** (`scripts/check-live-game-headers.mjs`) — fetches
   the deployed site and inspects the actual `Content-Security-Policy`
   header. Run manually after each deploy.

---

## Post-Change Hardening Pass

Run these after any change to `public/sw.js`, game pages, asset
versions, or prewarm logic:

```bash
# 1. Validate (static checks — no browser required)
npm run test:service-worker         # SW compat + cache versioning + HTML consistency
npm run test:css-tokens             # all CSS var() references defined
npm run check:dependency-hygiene    # dep classification (dev vs runtime)

# 2. Browser E2E checks (chromium-desktop)
npm run test:site-theme             # visual smoke + prewarm verification
npm run test:game-prewarm           # prewarm data attributes + WARM_CACHE

# 3. Mobile E2E checks
npm run test:mobile-layout          # canvas positioning and layout geometry on mobile viewports

# 4. Compare repo against live site (post-deploy, informational)
ALLOW_STALE_LIVE=1 npm run test:live-parity
```

### What each check guards against

| Check                      | Guards against                                                                                |
| -------------------------- | --------------------------------------------------------------------------------------------- |
| `test:service-worker`      | Broken SW (top-level imports, wrong cache name, WARM_CACHE lifecycle, ?v= queries)            |
| `test:css-tokens`          | Undefined CSS custom properties causing silent rendering issues                               |
| `check:dependency-hygiene` | Misclassified dev dependencies leaking into runtime                                           |
| `test:game-prewarm`        | Missing prewarm data attributes on CTAs, duplicate prefetch links, and single-installer guard |
| `test:mobile-layout`       | Canvas positioning and layout geometry on mobile viewports                                    |
| `test:live-parity`         | Live site drift from repo — local checks are blocking, live is informational                  |

### Key patterns (WARM_CACHE, prewarm)

- **Centralized `/play/` prewarm**: A single `<script>` in `src/pages/play.astro` handles all prewarm logic. It uses `define:vars` to inject `ASSET_VERSION` (the build-time source of truth from `scripts/game-asset-versions.mjs`). It guards against duplicate installation via `window.__paGamePrewarmInstalled`. On `pointerenter`/`focus`/`touchstart` (passive, no `preventDefault()`), it inserts `<link rel="prefetch">` tags and sends a `WARM_CACHE` postMessage. Duplicate events per game ID are deduplicated. The old per-GameCard script was removed to prevent duplicate listeners and hardcoded versions.
- **WARM_CACHE lifecycle**: The SW's `message` listener must be at **top-level scope** (not nested inside `activate`). It validates same-origin, normalizes relative URLs, caches only HTTP 200 responses, and posts `WARM_CACHE_RESULT` back to the client. See `scripts/check-service-worker-compat.mjs` for the exact assertions.
- **`/play/` prewarm**: Browser-playable game CTAs (both GameCard and standalone) have `data-game-id`, `data-browser-playable="true"`, and `data-game-page` (same-origin game URL). Hovering/focusing/touching triggers a single `<link rel="prefetch">` insertion per URL and a `WARM_CACHE` postMessage to the SW controller. Prewarm fires only for browser-playable games; there are no desktop-only games on the site.
- **Why `preventDefault()` is NOT called on `touchstart`**: The centralized prewarm script uses `{ passive: true }` for `touchstart`. Calling `preventDefault()` would block mobile navigation — the browser would not follow the link after the touch. Prewarm is opportunistic, not blocking.
