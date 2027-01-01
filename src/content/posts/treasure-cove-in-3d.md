---
title: "Treasure Cove in 3D, and a Bug the Tests Missed"
description: "Treasure Cove is the brick-breaking game, rebuilt in 3D with three.js at the same address."
pubDate: 2026-12-27
draft: false
---

Treasure Cove now runs in 3D with three.js, at the same address, where the Python version used to live. The wall is the fort El Morro. There are three stages, powder kegs that blow up what is near them, falling pickups to catch, a pause menu and sounds. The saved best scores carried over.

## The old rules

The rules came from the old game. Games played on the old version were recorded, and the new version had to match them. Five free AI models wrote it, Particle-1, Glyph Cluster, Nemotron 3.5 Super, Iceman and Inkling 2 Mini.

## What went wrong

On a real graphics card the water broke into blocks. The automatic tests draw without a graphics card, so all of them had passed. One function for graphics cards was the cause.

## Added on December 28

The repair came on December 28, and a test now keeps that function out. A passed test only says something about the machine it ran on.
