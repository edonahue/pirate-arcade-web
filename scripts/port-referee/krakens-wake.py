#!/usr/bin/env python3
import json
import math
import os
import sys

os.environ["SDL_VIDEODRIVER"] = "dummy"
os.environ["SDL_AUDIODRIVER"] = "dummy"
os.environ["PYGAME_HIDE_SUPPORT_PROMPT"] = "1"

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(SCRIPT_DIR))
P = os.path.join(ROOT, "scripts", "pygbag-port")
sys.path.insert(0, P)
sys.path.insert(0, os.path.join(P, "krakens-wake"))

import pygame as pg

pg.init()

# Fake renderer module before importing gameplay (real renderer needs a display).
import types

fake_renderer = types.ModuleType("renderer")


class HitParticle:
    def __init__(self, x, y, color=None):
        self.dead = True

    def update(self, dt):
        pass

    def draw(self, surface):
        pass


def draw_fps(surface, font, fps):
    pass


def draw_flash(surface, timer):
    pass


fake_renderer.HitParticle = HitParticle
fake_renderer.draw_fps = draw_fps
fake_renderer.draw_flash = draw_flash
sys.modules["renderer"] = fake_renderer

from games.asteroids import gameplay, barrel, treasure  # noqa: E402


class Chance:
    def __init__(self, n):
        self.s = n & 0xFFFFFFFF

    def random(self):
        M = 0xFFFFFFFF
        self.s = (self.s + 0x6D2B79F5) & M
        t = self.s
        t = ((t ^ (t >> 15)) * (1 | t)) & M
        t = ((t + (((t ^ (t >> 7)) * (61 | t)) & M)) & M) ^ t
        return ((t ^ (t >> 14)) & M) / 4294967296

    def uniform(self, a, b):
        return a + (b - a) * self.random()

    def choice(self, l):
        return l[math.floor(self.random() * len(l))]

    def randint(self, a, b):
        return a + math.floor(self.random() * (b - a + 1))


class Keys:
    def __init__(self, k):
        self.k = k

    def __getitem__(self, i):
        mapping = {
            pg.K_LEFT: self.k[0],
            pg.K_RIGHT: self.k[1],
            pg.K_UP: self.k[2],
            pg.K_SPACE: self.k[3],
        }
        return mapping.get(i, False)


class Audio:
    def __init__(self):
        self.sounds = []

    def play(self, name):
        self.sounds.append(name)


def fixed_keys(i):
    return [
        1 if (i // 50) % 4 == 0 else 0,
        1 if (i // 50) % 4 == 2 else 0,
        1 if (i // 60) % 3 == 0 else 0,
        1 if i % 20 == 0 else 0,
    ]


def auto_keys(g, i):
    s = g.ship
    things = [(b.x, b.y, b.vx, b.vy) for b in g.barrels]
    if g.boss is not None:
        things.append((g.boss.x, g.boss.y, 0, 0))
    if not things:
        return [0, 0, 0, 0]
    x, y, vx, vy = min(things, key=lambda q: math.hypot(q[0] - s.x, q[1] - s.y))
    t = math.hypot(x - s.x, y - s.y) / 700
    off = (math.degrees(math.atan2(y + vy * t - s.y, x + vx * t - s.x)) + 90 - s.angle + 180) % 360 - 180
    return [
        1 if off < -3 else 0,
        1 if off > 3 else 0,
        1 if (i // 60) % 5 == 0 else 0,
        1 if abs(off) < 6 else 0,
    ]


def transition_code(t):
    if t is None:
        return -1
    if t[0] == "cleared":
        return 0
    return 1


def seen(g, k):
    s = g.ship
    b = g.boss
    t = g.transition
    return [
        s.x,
        s.y,
        s.vx,
        s.vy,
        s.angle,
        s.invulnerable,
        1 if s.alive else 0,
        g.cooldown,
        g.score,
        g.lives,
        g.wave,
        transition_code(t),
        g.transition_t,
        g.flash_timer,
        [[cb.x, cb.y, cb.vx, cb.vy, cb.life] for cb in g.cannonballs],
        [[br.x, br.y, br.vx, br.vy, br.radius, br.rotation] for br in g.barrels],
        [[tr.x, tr.y, tr.vx, tr.vy, tr.life, tr.bob_offset, 1 if tr.collected else 0] for tr in g.treasures],
        None
        if b is None
        else [b.x, b.y, b.hp, b.max_hp, b.phase, b.phase_t, b.anim_t, b.hit_flash, b.lunge_dx, b.lunge_dy, b.vx, b.vy, 1 if b.alive else 0],
        k,
    ]


def apply_mode(g, mode):
    if mode == "ship":
        g.barrels = []
        g._begin_transition = lambda k: None
    elif mode == "barrels":
        g._begin_transition = lambda k: None
        g._hit_ship = lambda b: None
    elif mode == "kraken":
        g.barrels = []
        g._begin_transition = lambda k: None
        g._hit_ship = lambda b: None
        g.wave = 1
        g._spawn_boss_wave()
    elif mode == "full":
        pass
    else:
        raise ValueError("unknown mode: " + mode)


def main(argv):
    seed = 1
    frames_n = 1800
    mode = "full"
    player = "auto"
    chance_n = None

    i = 0
    while i < len(argv):
        arg = argv[i]
        if arg == "--seed":
            i += 1
            seed = int(argv[i])
        elif arg == "--frames":
            i += 1
            frames_n = int(argv[i])
        elif arg == "--mode":
            i += 1
            mode = argv[i]
        elif arg == "--player":
            i += 1
            player = argv[i]
        elif arg == "--chance":
            i += 1
            chance_n = int(argv[i])
        else:
            raise ValueError("unknown arg: " + arg)
        i += 1

    if chance_n is not None:
        r = Chance(seed)
        print(json.dumps([r.random() for _ in range(chance_n)]))
        return

    r = Chance(seed)
    gameplay.random = r
    barrel.random = r
    treasure.random = r

    g = gameplay.Gameplay(Audio())
    g.reset()
    apply_mode(g, mode)

    frames = []
    last = None
    for i in range(frames_n):
        if g.ship.alive:
            if player == "fixed":
                k = fixed_keys(i)
            elif player == "auto":
                k = auto_keys(g, i)
            else:
                raise ValueError("unknown player: " + player)
            g.update(1 / 60, Keys(k))
            frame = seen(g, k)
            last = frame
        else:
            frame = last
        frames.append(frame)

    print(json.dumps({"seed": seed, "mode": mode, "player": player, "frames": frames}))


if __name__ == "__main__":
    main(sys.argv[1:])
