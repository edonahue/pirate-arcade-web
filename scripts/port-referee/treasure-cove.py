import argparse
import builtins
import json
import math
import os
import sys
import types
from pathlib import Path

os.environ["SDL_VIDEODRIVER"] = "dummy"
os.environ["SDL_AUDIODRIVER"] = "dummy"
os.environ["PYGAME_HIDE_SUPPORT_PROMPT"] = "1"

ROOT = Path(__file__).resolve().parents[2]
GAME_DIR = ROOT / "scripts" / "pygbag-port" / "treasure-cove"
PYSGBAG_DIR = ROOT / "scripts" / "pygbag-port"
sys.path.insert(0, str(GAME_DIR))
sys.path.insert(0, str(PYSGBAG_DIR))

import pygame as pg

pg.init()

MASK32 = 0xFFFFFFFF


def _imul(a, b):
    return ((a & MASK32) * (b & MASK32)) & MASK32


class ReplayRandom:
    def __init__(self, seed):
        self.state = seed & MASK32

    def random(self):
        self.state = (self.state + 0x6D2B79F5) & MASK32
        t = self.state
        t = _imul(t ^ (t >> 15), 1 | t)
        t = ((t + _imul(t ^ (t >> 7), 61 | t)) & MASK32) ^ t
        t &= MASK32
        return ((t ^ (t >> 14)) & MASK32) / 4294967296.0

    def uniform(self, a, b):
        return a + (b - a) * self.random()

    def choice(self, items):
        return items[int(self.random() * len(items))]

    def randint(self, a, b):
        return a + int(self.random() * (b - a + 1))


def _install_renderer():
    renderer = types.ModuleType("renderer")

    class _Particle:
        def __init__(self, *args, **kwargs):
            self.dead = True

        def update(self, dt):
            return None

    class HitParticle(_Particle):
        pass

    class ExplosionParticle(_Particle):
        pass

    renderer.HitParticle = HitParticle
    renderer.ExplosionParticle = ExplosionParticle
    renderer.draw_fps = lambda *args, **kwargs: None
    renderer.draw_flash = lambda *args, **kwargs: None
    sys.modules["renderer"] = renderer


_install_renderer()

import constants as c  # noqa: E402
import games.breakout.ball as ball_module  # noqa: E402
import games.breakout.gameplay as gameplay_module  # noqa: E402
import games.breakout.pickup as pickup_module  # noqa: E402


class Audio:
    def __init__(self):
        self.played = []

    def play(self, name):
        self.played.append(name)


class Keys:
    def __init__(self, left, right, launch):
        self._keys = {
            pg.K_LEFT: left,
            pg.K_a: left,
            pg.K_RIGHT: right,
            pg.K_d: right,
            pg.K_SPACE: launch,
        }

    def __getitem__(self, key):
        return self._keys.get(key, False)


def _no_chance_drop_pickup(self, brick):
    return None


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--mode", choices=["boat", "wall", "full"], default="full")
    parser.add_argument("--stage", type=int, choices=[1, 2, 3], default=1)
    parser.add_argument("--few", type=int, default=0)
    parser.add_argument("--frames", type=int, default=7200)
    args = parser.parse_args()

    rng = ReplayRandom(args.seed)
    for module in (ball_module, pickup_module, gameplay_module):
        module.random = rng

    audio = Audio()
    g = gameplay_module.Gameplay(audio)
    g.reset()

    if args.mode == "boat":
        g.bricks = []
        g.remaining_bricks = 1
    else:
        g.stage = args.stage
        g._build_bricks()
        g.reset_ball()
        if args.few > 0:
            g.bricks = g.bricks[-args.few:]
            g.remaining_bricks = len(g.bricks)
            g._count_brick_types()
        if args.mode == "wall":
            g._drop_pickup = types.MethodType(_no_chance_drop_pickup, g)

    dt = 1.0 / 60.0
    frames = []
    for i in range(args.frames):
        launched = [b for b in g.balls if b.launched]
        if launched:
            b = max(launched, key=lambda ball: ball.y)
        else:
            b = g.balls[0]
        aim = b.x + ((i // 97) % 5 - 2) * 28
        for pickup in g.falling_pickups:
            if pickup.y > 500 and (b.vy < 0 or b.y > 450):
                aim = pickup.x
                break

        target = None
        left = False
        right = False
        if (i // 1500) % 4 == 3 and i % 1500 <= 300:
            pass
        elif (i // 600) % 2 == 0:
            target = aim
        else:
            left = aim < g.paddle.x - 10
            right = aim > g.paddle.x + 10
        launch = i % 30 == 0

        if target is not None:
            builtins.__pa_touch_active__ = True
            builtins.__pa_touch_axis__ = "x"
            builtins.__pa_touch_value__ = target
        else:
            builtins.__pa_touch_active__ = False
            builtins.__pa_touch_axis__ = "x"
            builtins.__pa_touch_value__ = None

        keys = Keys(left, right, launch)
        audio.played = []
        result = g.update(dt, keys)
        sounds = list(audio.played)

        if args.mode == "wall" and g.remaining_bricks == 0:
            break

        over = ""
        if result and result[0] == "game_over":
            over = result[1]

        if g.stage_transition_phase == "breached":
            transition = 0
        elif g.stage_transition_phase == "enter":
            transition = 1
        else:
            transition = -1

        frames.append(
            [
                g.paddle.x,
                g.paddle.wide_timer,
                [
                    [
                        ball.x,
                        ball.y,
                        ball.vx,
                        ball.vy,
                        ball.speed,
                        ball._underlying_speed,
                        ball._slow_mult,
                        1 if ball.launched else 0,
                    ]
                    for ball in g.balls
                ],
                [
                    [brick.row, brick.col, brick.health]
                    for brick in g.bricks
                    if brick.alive
                ],
                g.score,
                g.lives,
                g.stage,
                g.round_phase,
                transition,
                g.stage_transition_timer,
                g.slow_motion_timer,
                [
                    [
                        pickup.x,
                        pickup.y,
                        c.PICKUP_TYPES.index(pickup.pickup_type),
                        pickup.timer,
                        pickup.pulse,
                    ]
                    for pickup in g.falling_pickups
                ],
                g.last_breach_size,
                g._life_lost_hold_timer,
                over,
                sounds,
                [1 if left else 0, 1 if right else 0, 1 if launch else 0, target],
            ]
        )

        if over:
            break

    print(
        json.dumps(
            {
                "seed": args.seed,
                "mode": args.mode,
                "stage": args.stage,
                "frames": frames,
            }
        )
    )


if __name__ == "__main__":
    main()
