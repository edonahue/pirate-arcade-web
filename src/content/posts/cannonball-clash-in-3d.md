---
title: "Cannonball Clash in 3D"
description: "The first game was made again from nothing, with three.js. It starts at once at the same address."
pubDate: 2026-12-26
draft: false
---

Now Cannonball Clash starts at once, at the same address, and that is the first thing a player notices. It is table tennis between two ships, seen from above, on a deck of planks. The rules stayed the same, first to 11 points with a lead of two, and the longest rally that somebody had saved stayed too.

## How it was made

I rebuilt the first of the four games from nothing, with three.js. Before, it was a Python program, and the browser had to load a whole Python first, so the game waited for it. Five free AI models wrote it, Particle-1, Iceman, Glyph Cluster, Nemotron 3.5 Super and Muse Ember 1.1. Each got one small step at a time, and a step counted only when its checks passed. On the same day recorded sounds came in place of beeps, and the sea is made in code.

## What went wrong

On Hard the computer was no harder to beat than on Medium. It was faster, but it always followed the ball 0.3 seconds late, and that ate up the speed. Simulated players found it, in 300 matches for each level.

## Added on December 29

The repair of Hard came three days later, on December 29, and now the computer follows the ball 0.27 seconds late. An ordinary simulated player won 73% of the matches on Hard before, and wins 47% now. On Medium it is 68%.
