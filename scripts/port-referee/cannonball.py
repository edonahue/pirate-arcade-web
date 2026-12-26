import argparse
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
GAME_DIR = ROOT / "scripts" / "pygbag-port" / "cannonball-clash"
PYSGBAG_DIR = ROOT / "scripts" / "pygbag-port"
sys.path.insert(0, str(GAME_DIR))
sys.path.insert(0, str(PYSGBAG_DIR))

import pygame as pg

pg.init()


def _install_fallbacks():
    try:
        import constants  # noqa: F401
    except ImportError:
        constants = types.ModuleType("constants")
        values = {
            "WINDOW_WIDTH": 800,
            "WINDOW_HEIGHT": 600,
            "PADDLE_WIDTH": 16,
            "PADDLE_HEIGHT": 100,
            "PADDLE_SPEED": 480,
            "PADDLE_MARGIN": 40,
            "BALL_SIZE": 16,
            "BALL_SPEED_INITIAL": 360,
            "BALL_SPEED_INCREMENT": 0.04,
            "BALL_MAX_SPEED": 900,
            "BALL_TRAIL_LENGTH": 8,
            "POINT_PAUSE_DURATION": 1.2,
            "WIN_SCORE": 7,
            "WIN_BY_TWO": True,
            "POWERUP_SPAWN_INTERVAL": 7.0,
            "POWERUP_LIFETIME": 10.0,
            "POWERUP_FLOAT_SPEED": 40.0,
            "POWERUP_DRIFT_SPEED": 30.0,
            "POWERUP_SIZE": 28,
            "POWERUP_SPAWN_MIN_X": 0.2,
            "POWERUP_SPAWN_MAX_X": 0.8,
            "POWERUP_TYPE_LARGE_PADDLE": "large_paddle",
            "POWERUP_TYPE_CURSED_POWDER": "cursed_powder",
            "CURSED_POWDER_DURATION": 6.0,
            "CURSED_POWDER_SHRINK": 0.6,
            "AI_DIFFICULTIES": {
                "easy": {"speed_factor": 0.7, "offset_range": 70},
                "medium": {"speed_factor": 0.9, "offset_range": 35},
                "hard": {"speed_factor": 1.1, "offset_range": 15},
            },
            "RALLY_MILESTONES": [3, 5, 10, 15, 20],
            "RALLY_LABELS": {
                3: "RALLY 3",
                5: "RALLY 5",
                10: "FEVER!",
                15: "RALLY 15",
                20: "LEGENDARY!",
            },
            "RALLY_GLOW_TIERS": {
                3: (212, 175, 55),
                5: (255, 140, 60),
                10: (255, 80, 120),
                15: (180, 80, 255),
                20: (255, 255, 255),
            },
            "RALLY_TRAIL_TIERS": {3: 12, 5: 18, 10: 24, 15: 30, 20: 40},
            "FONT_NAME": None,
            "FONT_SIZE_SCORE": 64,
            "FONT_SIZE_HUD": 32,
            "FONT_SIZE_SMALL": 24,
            "PIRATE_NAVY": (15, 25, 45),
            "PIRATE_CANNON": (40, 40, 45),
            "PIRATE_TREASURE": (212, 175, 55),
            "PIRATE_GOLD": (255, 210, 80),
            "PIRATE_RED": (220, 60, 60),
            "PIRATE_TEAL": (60, 200, 180),
            "PIRATE_TAN": (220, 200, 160),
            "WHITE": (255, 255, 255),
        }
        for key, value in values.items():
            setattr(constants, key, value)
        sys.modules["constants"] = constants

    try:
        import renderer  # noqa: F401
    except ImportError:
        renderer = types.ModuleType("renderer")
        renderer.draw_center_line = lambda surface: None
        renderer.draw_fps = lambda surface, font, fps: None
        renderer.draw_flash = lambda surface, timer: None
        renderer.HitParticle = object
        sys.modules["renderer"] = renderer

    try:
        from games.pong.paddle import Paddle  # noqa: F401
    except ImportError:
        import constants as c

        class Paddle:
            def __init__(self, x, y, side="left"):
                self.x = x
                self.y = float(y)
                self.side = side
                self.vy = 0.0
                self.width = c.PADDLE_WIDTH
                self.height = c.PADDLE_HEIGHT
                self._base_height = c.PADDLE_HEIGHT
                self._big_timer = 0.0
                self._recoil = 0.0
                self._built = True

            @property
            def rect(self):
                h = int(self.height)
                return pg.Rect(
                    int(self.x - self.width / 2),
                    int(self.y - h / 2),
                    self.width,
                    h,
                )

            def reset(self):
                self.height = self._base_height
                self._big_timer = 0.0
                self._recoil = 0.0
                self._built = True

            def update(self, dt):
                self.y += self.vy * dt
                half = self.height / 2
                if self.y < half:
                    self.y = half
                if self.y > c.WINDOW_HEIGHT - half:
                    self.y = c.WINDOW_HEIGHT - half
                if self._big_timer > 0:
                    self._big_timer -= dt
                    if self._big_timer <= 0:
                        self.height = self._base_height
                        self._big_timer = 0.0
                if self._recoil > 0:
                    self._recoil -= dt
                    if self._recoil <= 0:
                        self._recoil = 0.0

            def activate_big(self):
                self.height = int(self._base_height * 1.5)
                self._big_timer = 8.0
                self._built = False

            def trigger_recoil(self):
                self._recoil = 0.15

            def draw(self, surface):
                return None

        paddle_module = types.ModuleType("games.pong.paddle")
        paddle_module.Paddle = Paddle
        sys.modules["games.pong.paddle"] = paddle_module


_install_fallbacks()

import games.pong.ai as ai_module
import games.pong.ball as ball_module
import games.pong.gameplay as gameplay_module
import games.pong.powerup as powerup_module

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
        return items[math.floor(self.random() * len(items))]

    def randint(self, a, b):
        return a + math.floor(self.random() * (b - a + 1))


class NoChanceHitParticle:
    def __init__(self, x, y):
        self.x = x
        self.y = y
        self.dead = True

    def update(self, dt):
        return None

    def draw(self, surface):
        return None


class Audio:
    def __init__(self):
        self.played = []

    def play(self, name):
        self.played.append(name)


class Keys:
    def __init__(self, up, down):
        self._keys = {
            pg.K_UP: up,
            pg.K_w: up,
            pg.K_DOWN: down,
            pg.K_s: down,
        }

    def __getitem__(self, key):
        return self._keys.get(key, False)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--seed", type=int, default=1)
    parser.add_argument("--frames", type=int, default=1800)
    parser.add_argument(
        "--difficulty",
        choices=["easy", "medium", "hard"],
        default="medium",
    )
    args = parser.parse_args()

    rng = ReplayRandom(args.seed)
    for module in (ball_module, ai_module, powerup_module, gameplay_module):
        module.random = rng
    gameplay_module.HitParticle = NoChanceHitParticle

    game = gameplay_module.Gameplay(Audio())
    game.set_difficulty(args.difficulty)
    game.begin_match()

    dt = 1.0 / 60.0
    frames = []
    for i in range(args.frames):
        phase = (i // 40) % 3
        keys = Keys(up=(phase == 0), down=(phase == 1))
        game.update(dt, keys)
        powerup = game.powerup
        frames.append(
            [
                game.ball.x,
                game.ball.y,
                game.ball.vx,
                game.ball.vy,
                game.ball.speed,
                game.player_paddle.y,
                game.player_paddle.height,
                game.ai_paddle.y,
                game.ai_paddle.height,
                game.player_score,
                game.ai_score,
                game.rally_count,
                game.rally_tier,
                powerup.x if powerup is not None else -1,
                powerup.y if powerup is not None else -1,
                game.point_transition_timer,
            ]
        )

    print(
        json.dumps(
            {
                "seed": args.seed,
                "difficulty": args.difficulty,
                "frames": frames,
            }
        )
    )


if __name__ == "__main__":
    main()
