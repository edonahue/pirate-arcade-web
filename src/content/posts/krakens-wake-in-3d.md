---
title: "Kraken's Wake in 3D"
description: "Shooting barrels on a stormy sea at night, made again in 3D with three.js."
pubDate: 2026-12-28
draft: false
---

Now the game is shooting barrels on a stormy sea at night, made again in 3D with three.js. One thumb sails and fires, and a large barrel splits into smaller ones.

## The Kraken

The Kraken comes in wave 2, and then every third wave after it. A hit gives 10 points, and sinking it gives 500.

## The old rules

I moved the rules over from the Python version and compared them with it, and the saved best scores stayed with the game. To find out whether the new tests are any good, I built seven faults into the game on purpose. The tests noticed each of the seven.

## What went wrong

On a real graphics card the clouds broke into blocks, the same fault as the water in Treasure Cove. It is repaired in both now. With it, no game on the site runs Python in the browser any more.
