# Asset Inventory

Where the site's own pictures come from and how to make them again. Makers and licenses are in [ASSET_CREDITS.md](ASSET_CREDITS.md).

| Asset                    | Path                             | How it's made                                                                                                                             |
| ------------------------ | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Icon                     | `public/favicon.svg`             | Drawn by hand                                                                                                                             |
| Share picture            | `public/og-image.png`            | 1200×630: the four screenshots, the title in Libre Baskerville, and the chart border of the site. Make it again when a screenshot changes |
| Screenshots of the games | `public/images/screenshot-*.png` | `npm run capture:screenshots`                                                                                                             |
| Old book illustrations   | `public/images/art/`             | Public domain scans, saved as WebP                                                                                                        |
| Old charts and plates    | `public/images/plates/`          | Public domain scans, saved as WebP                                                                                                        |
| Letters                  | `public/fonts/`                  | Libre Baskerville, SIL Open Font License                                                                                                  |

## Screenshots

`npm run capture:screenshots` builds the site, opens each game in a browser without a window, waits until it's ready, starts it and saves the picture. Look at all four before you commit them.
