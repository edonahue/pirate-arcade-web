# Asset Credits — Pirate Arcade

Sources, authors, licenses, and transformation notes for all shipped visual assets.

## Public Domain Art

### Howard Pyle — Book of Pirates (1921)

| File                                                     | Source            | License                          | Notes                                  |
| -------------------------------------------------------- | ----------------- | -------------------------------- | -------------------------------------- |
| `public/images/art/pyle-marooned.webp`                   | Wikimedia Commons | Public domain (author died 1911) | 1600×1128, converted from JPEG to WebP |
| `public/images/art/pyle-blackbeard-buries-treasure.webp` | Wikimedia Commons | Public domain                    | 1600×1120, converted from JPEG to WebP |
| `public/images/art/pyle-walking-the-plank.webp`          | Wikimedia Commons | Public domain                    | 1600×1125, converted from JPEG to WebP |
| `public/images/art/pyle-treasure-division.webp`          | Wikimedia Commons | Public domain                    | 1600×979, converted from JPEG to WebP  |

### Louis Rhead — Treasure Island (1915)

| File                                                 | Source            | License                                          | Notes                                                |
| ---------------------------------------------------- | ----------------- | ------------------------------------------------ | ---------------------------------------------------- |
| `public/images/art/rhead-treasure-island-cover.webp` | Project Gutenberg | Public domain (published 1915, author died 1926) | 1000×1491, converted from JPEG to WebP at quality 75 |

### Old pictures and a map

| File                                                 | Title and maker                                                                                                                   | Holder and record                                                            | Rights                               | Notes                                |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------ | ------------------------------------ |
| `public/images/plates/pirates-before-panama.webp`    | The battle between the Spaniards and the buccaneers before Panama — Engraving from Exquemelin, Bucaniers of America, London, 1684 | [Library of Congress](https://www.loc.gov/item/2004672308/)                  | No known restrictions on publication | Cropped, made smaller, saved as WebP |
| `public/images/plates/cannon-shot-van-de-velde.webp` | The Cannon Shot — Willem van de Velde the Younger, about 1680                                                                     | [Rijksmuseum, Amsterdam](https://www.rijksmuseum.nl/en/collection/SK-C-244)  | Public domain (CC0)                  | Cropped, made smaller, saved as WebP |
| `public/images/plates/william-rex-model.webp`        | Model of the William Rex — Made at the dockyards in Vlissingen, 1698                                                              | [Rijksmuseum, Amsterdam](https://www.rijksmuseum.nl/en/collection/NG-MC-651) | Public domain (CC0)                  | Cropped, made smaller, saved as WebP |
| `public/images/plates/el-morro-san-juan.webp`        | El Morro, San Juan, Puerto Rico — Detroit Publishing Co., between 1890 and 1910                                                   | [Library of Congress](https://www.loc.gov/item/2016806692/)                  | No known restrictions on publication | Cropped, made smaller, saved as WebP |
| `public/images/plates/moll-west-indies.webp`         | A map of the West-Indies — Herman Moll, London, 1715                                                                              | [Library of Congress](https://www.loc.gov/item/gm71005442/)                  | Public domain (published 1715)       | Cropped, made smaller, saved as WebP |

## Title Pictures

### Cannonball Clash

| File                                                                | Source                                      | License       | Notes                                                                                                                                                                              |
| ------------------------------------------------------------------- | ------------------------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `public/images/cannonball-clash/title-tall.webp`, `title-wide.webp` | Made for this site in Blender, from scripts | Original work | The ship and the tall scene were written by Mistral 5 Nano, the wide scene by Qwen4 35B. Both ran on a free monthly credit, so nothing was paid. Rendered on the owner's computer. |

## Game Sprites

The race's ships, sea, rocks and island are original work, drawn by the game's own code.

## Sounds

### Cannonball Clash

| File                    | Source                                                                      | License | Notes                                                  |
| ----------------------- | --------------------------------------------------------------------------- | ------- | ------------------------------------------------------ |
| `cannon.mp3`            | rubberduck, https://opengameart.org/content/25-cc0-bang-firework-sfx        | CC0     | Cut, made equally loud and saved as MP3 for this site. |
| `hull.mp3`, `point.mp3` | rubberduck, https://opengameart.org/content/75-cc0-breaking-falling-hit-sfx | CC0     | Cut, made equally loud and saved as MP3 for this site. |
| `rail.mp3`              | rubberduck, https://opengameart.org/content/100-cc0-metal-and-wood-sfx      | CC0     | Cut, made equally loud and saved as MP3 for this site. |
| `bonus.mp3`             | artisticdude, https://opengameart.org/content/rpg-sound-pack                | CC0     | Cut, made equally loud and saved as MP3 for this site. |
| `won.mp3`, `lost.mp3`   | Kenney, https://opengameart.org/content/85-short-music-jingles              | CC0     | Cut, made equally loud and saved as MP3 for this site. |

Treasure Cove, Kraken's Wake and Race to Treasure Island play these sounds too.

### Race to Treasure Island

| File                                             | Source                                                                    | License | Notes                                                  |
| ------------------------------------------------ | ------------------------------------------------------------------------- | ------- | ------------------------------------------------------ |
| `public/sounds/race-to-treasure-island/gust.mp3` | crashoverride6, https://freesound.org/people/crashoverride6/sounds/146932 | CC0     | Cut, made equally loud and saved as MP3 for this site. |

### Treasure Cove

| File                                    | Source                                                     | License | Notes                                                                                |
| --------------------------------------- | ---------------------------------------------------------- | ------- | ------------------------------------------------------------------------------------ |
| `public/sounds/treasure-cove/chest.mp3` | rubberduck, https://opengameart.org/content/80-cc0-rpg-sfx | CC0     | Cut, tuned lower, mixed with soft tones made in code and saved as MP3 for this site. |

The sea in the background is made in code.

## Game Screenshots

| File                             | Source                  | Notes                                                                                                                                                                                                                                                                            |
| -------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `public/images/screenshot-*.png` | Captured via Playwright | 1280×720 PNG at compressionLevel 9. Captured by `scripts/capture-browser-game-screenshots.mjs`. Each game is booted in headless Chromium, UI overlays hidden, start key pressed, ~3-8s of gameplay rendered, then `canvas.toDataURL("image/png")` sampled and resized via Sharp. |

## Future Work

- **UI icons**: Current touch controls use Unicode/emoji characters (◀ ▶ ⛵ ⏸ ↻). Replace with vector icons if needed for consistency.
- **Audio**: New sounds need their source and licence in the table above.

## Public route

- A public `/credits/` page exists at `src/pages/credits.astro`, auto-populated from `src/data/publicDomainArt.ts` and `ASSET_CREDITS.md`.
