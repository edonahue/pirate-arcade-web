---
name: arcade-3d
description: Read before building or changing a 3D browser game here; covers layout, camera, touch, light, and checks.
---

# Arcade 3D

Use this for 3D games in `src/games/<id>/`. Cannonball Clash is the example.

## Layout: rules and picture

- `core/` holds the rules: constants and pure game state. No drawing, no clock, no randomness of its own. `core/constants.ts` defines the field, paddles, ball, score, and power-up numbers.
- `view/` draws the state. `view/camera.ts` computes the camera and `view/stage.ts` builds and renders the scene. They read state and constants but do not own rules.
- Tests hold the rules to the old Python game. Do not bend rules to fit the picture.

## Screens to check

Always check all three:

- 440 by 956 (phone upright)
- 956 by 440 (phone sideways)
- 1720 by 1300 (desktop)

## Camera

- Work the camera out from the aspect ratio, never one fixed distance. `view/camera.ts` picks a tall or wide setup from width and height and returns position, target, and fov.
- The playing field must fill at least 60% of the height of an upright phone and keep a small margin at the sides.

## Light and readability

- Both ends of the field and both players must stand out clearly from what is behind them.
- Dark moods are fine. A hidden player is not.
- Look at a picture on each screen before you call it done.

## Shapes people recognize

- Plan first: list every part the task names, with its middle and its size. Go through that list once more before you finish. The checks don't notice a missing part.
- Say what makes it that thing (for a ship: a pointed bow, masts, wide sails) and make those parts a little too thick. A boat is about 60 pixels long on a phone.
- Let each part reach a little into the one that holds it, or it floats.
- Where two colors meet, one has to stick out. In the same plane they flicker.
- Place a slanted part by its two ends, not by angles.

## Touch

- The finger moves along the direction in which the player moves on that screen.
- Work it out by projecting the field on the screen, not by assuming up and down.

## Weight and cleanup

- Use three.js 0.188, imported by name (for example `import * as THREE from "three"`).
- Build shapes and textures in code. Never add, download or draw a model file or a picture yourself. The owner brings those in, already checked.
- Cap the pixel ratio at 2.
- On leave, dispose of geometries, materials, textures, and the renderer. `view/stage.ts` tracks and disposes them, and handles a lost context safely.

## Done means

- Somebody can see both players, steer with keys and with a finger, and score.
- "Something is drawn" is not enough.
