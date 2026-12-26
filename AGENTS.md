# Pirate Arcade Web: agent guide

A static Astro 7 site on Cloudflare Pages' free tier with four browser games. Free and local models write the code. No ads, tracking, accounts, backends or paid services.

This guide is short on purpose. Open a linked page only when your task needs it.

## How to work

These come from this repository's own history ([evidence](./docs/free-models.md)).

1. **Do one thing.** Finish it, check it, stop. Leave other problems you notice alone and name them in your answer.
2. **Read the files you will change, then edit early.** Don't tour the repository first.
3. **Check as you go.** Run the test nearest to your change, then `npm run format:check` and `npm run typecheck`. Run `npm run verify:release:fast` before anything is pushed.
4. **Never make a check easier to pass.** Don't lower a limit, skip a test or loosen an assertion. If a check is wrong, say why and stop.
5. **See a new test fail first.** A test that passes without your change proves nothing.
6. **Reproduce a CI failure here before you push a fix.** Don't push guesses.
7. **After two failed tries, stop patching.** Go back to the last good version and take another way, or report what you know.
8. **Fix it everywhere.** Three games share one design. When you fix one, search the others for the same fault.
9. **Say what you didn't check,** and report a failing check as failing.

## Traps that keep coming back

- **Browser storage** can be blocked, empty or broken. Nothing may throw because of it, and one bad value never throws away the good ones beside it.
- **Hashes, versions and game lists** come from their source (`games.json`, `game-asset-versions.mjs`, the generated shell). Never type a second copy.
- **Browser tests wait for a state, not for time.** Poll the game's published state. It doesn't refresh while a game is paused, and keys are ignored in the short pause between points.
- **A key, button or touch that goes down always gets its release,** also when the page is hidden or the touch is cancelled.

## Handle with care

- `public/play/cannonball-clash`, `treasure-cove` and `krakens-wake` hold **generated** shells. Never edit them by hand. Change `scripts/pygbag-shell-template.mjs` or `scripts/pygbag-game-config.mjs`, then run `npm run generate:pygbag-shells`. Pygbag stays at 0.9.3.
- `scripts/pygbag-boot-program.mjs` is the only source of the Python boot code, and `public/play/shared/pygbag-loading.js` the only loading screen.
- `public/_headers`: `unsafe-eval` only on `/play/*`. Everything else stays strict.
- `public/sw.js` is a classic service worker without imports.
- `src/data/games.json` is the source of truth for all four games: cannonball-clash, treasure-cove, krakens-wake and race-to-treasure-island (Phaser 4.3, no Python).
- `public/images/screenshot-*.png` change only through `npm run capture:screenshots`.
- A new package needs a person's yes, and an entry in `scripts/check-dependency-hygiene.mjs`.
- Styles are plain CSS with the site's tokens. No Tailwind, no CSS-in-JS.

## Read when you need it

| Your task                                        | Read                                                                       |
| ------------------------------------------------ | -------------------------------------------------------------------------- |
| A 3D game, a camera, light or touch steering     | `.opencode/skills/arcade-3d/SKILL.md`                                      |
| Boot, state bridge, loops, shells or screenshots | [docs/pygbag-internals.md](./docs/pygbag-internals.md)                     |
| Words on the site                                | [COPY_GUIDE.md](./COPY_GUIDE.md), then `npm run test:copy-tone`            |
| Tests                                            | [TESTING.md](./TESTING.md)                                                 |
| Releases and upkeep                              | [MAINTENANCE.md](./MAINTENANCE.md)                                         |
| A new game                                       | [docs/new-browser-game-checklist.md](./docs/new-browser-game-checklist.md) |
| Giving work to a free model                      | [docs/free-models.md](./docs/free-models.md)                               |
| A new picture, sound or 3D model file            | Stop and ask. The owner brings them in, with their license and credit      |
