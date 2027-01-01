import { chance } from "../cannonball-clash/core/chance";
import { createMatch, type Match, type MatchEvent } from "./core/match";
import { seaFor } from "./view/camera";
import { createStage, type Stage } from "./view/stage";
import { setupMenu } from "../shared/menu";
import { publishState } from "../shared/state";
import { createSound } from "../shared/sound";
import { createThunder } from "./thunder";
import { createVolley } from "./volley";
import { keepChoice, savedChoice } from "../shared/saved";
import { bestScore, keepScore } from "./record";
import { SEAS, type Sea, type SeaName } from "./core/constants";

const FIXED_STEP = 1 / 60;
const MAX_FRAME_SECONDS = 0.1;
const TEST_WAVE_KEY = "pa-kraken-test-wave";
const SOUND_KEY = "pa-kraken-sound";
const DRAG_DEAD = 12;
const DRAG_MAX = 60;
const SOUNDS: Readonly<Record<string, string>> = {
  cannon: "/sounds/cannonball-clash/cannon.mp3",
  hull: "/sounds/cannonball-clash/hull.mp3",
  rail: "/sounds/cannonball-clash/rail.mp3",
  point: "/sounds/cannonball-clash/point.mp3",
  bonus: "/sounds/cannonball-clash/bonus.mp3",
  won: "/sounds/cannonball-clash/won.mp3",
  lost: "/sounds/cannonball-clash/lost.mp3",
};

function createSeed(): number {
  try {
    return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
  } catch {
    return Date.now() >>> 0;
  }
}

function readTestWave(): number | null {
  try {
    if (typeof localStorage === "undefined") {
      return null;
    }
    const value = localStorage.getItem(TEST_WAVE_KEY);
    if (value !== null && /^[1-9]$/.test(value)) {
      return Number(value);
    }
  } catch {
    // localStorage may be blocked.
  }
  return null;
}

function currentSeaName(): SeaName {
  return seaFor(window.innerWidth || 900, window.innerHeight || 600);
}

function seaFromName(name: SeaName): Sea {
  return SEAS[name];
}

function newMatch(seaName: SeaName): Match {
  const wave = readTestWave();
  const options: {
    chance: ReturnType<typeof chance>;
    sea: SeaName;
    start?: { wave: number };
  } = {
    chance: chance(createSeed()),
    sea: seaName,
  };
  if (wave !== null) {
    options.start = { wave };
  }
  const match = createMatch(options);
  match.begin();
  return match;
}

type InputState = {
  left: boolean;
  right: boolean;
  thrust: boolean;
  fire: boolean;
  heading: number | undefined;
};

function emptyInput(): InputState {
  return {
    left: false,
    right: false,
    thrust: false,
    fire: false,
    heading: undefined,
  };
}

function nearestBarrel(match: Match): { x: number; y: number } | null {
  const ship = match.state.ship;
  let best: { x: number; y: number; d: number } | null = null;
  for (const barrel of match.state.barrels) {
    if (!barrel.alive) {
      continue;
    }
    const d = Math.hypot(barrel.x - ship.x, barrel.y - ship.y);
    if (best === null || d < best.d) {
      best = { x: barrel.x, y: barrel.y, d };
    }
  }
  return best ? { x: best.x, y: best.y } : null;
}

let activeSetup = false;

export function setupKrakensWake(): void {
  if (activeSetup) {
    return;
  }
  if (typeof document === "undefined") {
    return;
  }

  const canvas = document.querySelector<HTMLCanvasElement>("#game-canvas");
  const startButton = document.querySelector<HTMLButtonElement>("#start");
  if (!canvas || !startButton) {
    return;
  }
  activeSetup = true;

  const scoreEl = document.querySelector<HTMLElement>("#score");
  const livesEl = document.querySelector<HTMLElement>("#lives");
  const waveEl = document.querySelector<HTMLElement>("#wave");
  const krakenEl = document.querySelector<HTMLElement>("#kraken");
  const krakenBarEl = document.querySelector<HTMLElement>("#kraken-bar");
  const resultEl = document.querySelector<HTMLElement>("#result");
  const titleEl = document.querySelector<HTMLElement>("#title");
  const bestEl = document.querySelector<HTMLElement>("#best");
  const hintEl = document.querySelector<HTMLElement>("#hint");
  const hudEl = document.querySelector<HTMLElement>(".hud");
  const no3d = document.querySelector<HTMLElement>("#no-3d");
  const backLink = document.querySelector<HTMLElement>("#back");
  const pauseButton = document.querySelector<HTMLElement>("#pause");

  const soundButton = document.querySelector<HTMLButtonElement>("#sound");
  const sound = createSound(
    SOUNDS,
    savedChoice(SOUND_KEY, ["on", "off"] as const, "on") === "off",
  );
  const syncSoundButton = (): void => {
    if (!soundButton) {
      return;
    }
    const on = !sound.muted;
    soundButton.setAttribute("aria-pressed", on ? "true" : "false");
    soundButton.textContent = on ? "Sound on" : "Sound off";
  };
  syncSoundButton();
  if (soundButton) {
    soundButton.addEventListener("click", (): void => {
      sound.setMuted(!sound.muted);
      keepChoice(SOUND_KEY, sound.muted ? "off" : "on");
      syncSoundButton();
    });
  }

  const showNo3d = (): void => {
    if (no3d) {
      no3d.hidden = false;
    }
    if (titleEl) {
      titleEl.hidden = true;
    }
    if (hintEl) {
      hintEl.hidden = true;
    }
    if (hudEl) {
      hudEl.hidden = true;
    }
    if (krakenEl) {
      krakenEl.hidden = true;
    }
    startButton.hidden = true;
  };

  let stageView: Stage;
  try {
    stageView = createStage(canvas);
  } catch {
    showNo3d();
    return;
  }
  if (!stageView.works) {
    showNo3d();
    return;
  }

  let activeSeaName = currentSeaName();
  let match = newMatch(activeSeaName);
  let running = false;
  let paused = false;
  let accumulator = 0;
  let lastTime: number | null = null;
  let rested = 0;
  let frameEvents: MatchEvent[] = [];
  const volley = createVolley();
  const thunder = createThunder();

  const input = emptyInput();
  const keysDown = new Set<string>();

  let pointerId: number | null = null;
  let anchorX = 0;
  let anchorY = 0;

  const releasePointer = (): void => {
    const id = pointerId;
    pointerId = null;
    if (id !== null) {
      try {
        if (canvas.hasPointerCapture(id)) {
          canvas.releasePointerCapture(id);
        }
      } catch {
        // Pointer capture may already be gone.
      }
    }
  };

  const clearPointer = (): void => {
    releasePointer();
    input.heading = undefined;
    // thrust/fire from pointer are cleared only if no pointer is active
    // and no key is holding them; pointer owns thrust+fire while down.
    input.thrust = keysDown.has("ArrowUp") || keysDown.has("w");
    input.fire = keysDown.has(" ");
  };

  const clearKeys = (): void => {
    keysDown.clear();
    input.left = false;
    input.right = false;
    input.thrust = pointerId !== null;
    input.fire = pointerId !== null;
  };

  const releaseAllInputs = (): void => {
    clearKeys();
    clearPointer();
    input.heading = undefined;
    input.thrust = false;
    input.fire = false;
  };

  const syncKeyInput = (): void => {
    input.left = keysDown.has("ArrowLeft") || keysDown.has("a");
    input.right = keysDown.has("ArrowRight") || keysDown.has("d");
    const keyThrust = keysDown.has("ArrowUp") || keysDown.has("w");
    const keyFire = keysDown.has(" ");
    // Pointer can also provide thrust/fire.
    const pointerActive = pointerId !== null;
    input.thrust = keyThrust || (pointerActive && input.heading !== undefined);
    input.fire = keyFire || pointerActive;
  };

  const applyPointer = (clientX: number, clientY: number): void => {
    let dx = clientX - anchorX;
    let dy = clientY - anchorY;
    let dist = Math.hypot(dx, dy);
    if (dist > DRAG_MAX) {
      const pull = dist - DRAG_MAX;
      anchorX += (dx / dist) * pull;
      anchorY += (dy / dist) * pull;
      dx = clientX - anchorX;
      dy = clientY - anchorY;
      dist = DRAG_MAX;
    }
    if (dist > DRAG_DEAD) {
      // up is 0, right is 90 (screen y grows downward)
      input.heading = (Math.atan2(dx, -dy) * 180) / Math.PI;
      input.thrust = true;
    } else {
      // A finger that only rests doesn't turn or push the ship.
      input.heading = undefined;
      input.thrust = keysDown.has("ArrowUp") || keysDown.has("w");
    }
    input.fire = true;
  };

  const isPlaying = (): boolean => running && match.state.ship.alive;

  const showBest = (): void => {
    if (!bestEl) {
      return;
    }
    const best = bestScore();
    if (best > 0) {
      bestEl.textContent = `Best score: ${best}`;
      bestEl.hidden = false;
    } else {
      bestEl.textContent = "";
      bestEl.hidden = true;
    }
  };

  const showResult = (): void => {
    if (!resultEl) {
      return;
    }
    if (!match.state.ship.alive && running) {
      const score = match.state.score;
      const isNewBest = keepScore(score);
      const best = bestScore();

      resultEl.replaceChildren();

      const title = document.createElement("span");
      title.id = "result-title";
      title.textContent = "Your ship is lost";
      resultEl.appendChild(title);

      const scoreLine = document.createElement("span");
      scoreLine.id = "result-score";
      scoreLine.textContent = `Score ${score}`;
      resultEl.appendChild(scoreLine);

      if (isNewBest) {
        const bestLine = document.createElement("span");
        bestLine.id = "result-best";
        bestLine.textContent = "A new best!";
        resultEl.appendChild(bestLine);
      } else if (best > 0) {
        const bestLine = document.createElement("span");
        bestLine.id = "result-best";
        bestLine.textContent = `Best score: ${best}`;
        resultEl.appendChild(bestLine);
      }

      resultEl.hidden = false;
    } else {
      resultEl.hidden = true;
      resultEl.replaceChildren();
    }
  };

  const updateHud = (): void => {
    if (scoreEl) {
      scoreEl.textContent = String(match.state.score);
    }
    if (livesEl) {
      livesEl.textContent = String(match.state.lives);
    }
    if (waveEl) {
      waveEl.textContent = String(match.state.wave + 1);
    }
    if (krakenEl && krakenBarEl) {
      const boss = match.state.boss;
      const inGame = isPlaying() || paused;
      if (boss && boss.alive && inGame) {
        krakenEl.hidden = false;
        const ratio =
          boss.maxHp > 0 ? Math.max(0, Math.min(1, boss.hp / boss.maxHp)) : 0;
        krakenBarEl.style.width = `${(ratio * 100).toFixed(1)}%`;
      } else {
        krakenEl.hidden = true;
        krakenBarEl.style.width = "0%";
      }
    }
  };

  const showChrome = (): void => {
    const inGame = isPlaying() || paused;
    if (titleEl) {
      titleEl.hidden = running;
    }
    if (hintEl) {
      hintEl.hidden = running;
    }
    if (hudEl) {
      hudEl.hidden = !inGame;
    }
    if (krakenEl) {
      // visibility is refined in updateHud based on boss presence
      if (!inGame) {
        krakenEl.hidden = true;
      }
    }
    startButton.hidden = isPlaying();
    if (backLink) {
      backLink.hidden = isPlaying();
    }
    if (pauseButton) {
      pauseButton.hidden = !(isPlaying() && !paused);
    }
  };

  const publish = (): void => {
    const state = match.state;
    const near = nearestBarrel(match);
    const boss = state.boss;
    const phase: "menu" | "playing" | "paused" | "game-over" = !running
      ? "menu"
      : paused
        ? "paused"
        : state.ship.alive
          ? "playing"
          : "game-over";
    publishState({
      gameId: "krakens-wake",
      phase,
      score: state.score,
      lives: state.lives,
      wave: state.wave + 1,
      sea: state.sea.name,
      shipX: state.ship.x,
      shipY: state.ship.y,
      shipAngle: state.ship.angle,
      safe: Math.max(0, state.ship.invulnerable),
      barrels: state.barrels.length,
      balls: state.cannonballs.length,
      treasures: state.treasures.length,
      barrelX: near ? near.x : null,
      barrelY: near ? near.y : null,
      kraken: null,
      over: !state.ship.alive,
    });
    if (boss && boss.alive) {
      const raw = window.__pa_game_state_json;
      if (raw) {
        const obj = JSON.parse(raw) as Record<string, unknown>;
        obj.kraken = {
          x: boss.x,
          y: boss.y,
          hp: boss.hp,
          maxHp: boss.maxHp,
          phase: boss.phase,
        };
        window.__pa_game_state_json = JSON.stringify(obj);
      }
    }
  };

  const syncSeaForScreen = (): void => {
    // A game, also a lost one, keeps its sea until a new one starts; only the
    // title screen follows the screen.
    if (running) {
      return;
    }
    const next = currentSeaName();
    if (next !== activeSeaName) {
      activeSeaName = next;
      match = newMatch(activeSeaName);
      frameEvents = [];
    }
  };

  const resize = (): void => {
    const width = canvas.clientWidth || window.innerWidth || 900;
    const height = canvas.clientHeight || window.innerHeight || 600;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    syncSeaForScreen();
    stageView.resize(width, height, pixelRatio, seaFromName(activeSeaName));
  };

  let menuApi: { open(): void; close(): void } = {
    open(): void {},
    close(): void {},
  };

  const pauseMatch = (): void => {
    if (!running || !match.state.ship.alive || paused) {
      return;
    }
    paused = true;
    sound.hush();
    sound.setSea(false);
    releaseAllInputs();
    accumulator = 0;
    lastTime = null;
    menuApi.open();
    showChrome();
  };

  const resumeMatch = (): void => {
    sound.unlock();
    if (!paused) {
      return;
    }
    paused = false;
    sound.setSea(true);
    releaseAllInputs();
    accumulator = 0;
    lastTime = null;
    menuApi.close();
    showChrome();
  };

  const togglePause = (): void => {
    if (paused) {
      resumeMatch();
    } else {
      pauseMatch();
    }
  };

  const restartMatch = (): void => {
    sound.setSea(false);
    sound.hush();
    if (running) {
      keepScore(match.state.score);
    }
    running = false;
    paused = false;
    activeSeaName = currentSeaName();
    match = newMatch(activeSeaName);
    accumulator = 0;
    lastTime = null;
    rested = 0;
    frameEvents = [];
    releaseAllInputs();
    if (resultEl) {
      resultEl.hidden = true;
      resultEl.replaceChildren();
    }
    startButton.textContent = "Set sail";
    menuApi.close();
    showBest();
    showChrome();
    updateHud();
    resize();
    publish();
  };

  menuApi = setupMenu({
    pause: pauseMatch,
    resume: resumeMatch,
    restart: restartMatch,
  });

  const startGame = (): void => {
    sound.unlock();
    sound.hush();
    sound.setSea(true);
    activeSeaName = currentSeaName();
    match = newMatch(activeSeaName);
    running = true;
    paused = false;
    accumulator = 0;
    lastTime = null;
    rested = 0;
    frameEvents = [];
    volley.reset();
    thunder.reset();
    releaseAllInputs();
    if (resultEl) {
      resultEl.hidden = true;
      resultEl.replaceChildren();
    }
    startButton.textContent = "Set sail";
    menuApi.close();
    showChrome();
    updateHud();
    resize();
    publish();
  };

  const endIfOver = (): void => {
    if (match.state.ship.alive) {
      return;
    }
    sound.setSea(false);
    sound.play("lost", { after: 0.4, vary: false });
    releaseAllInputs();
    startButton.textContent = "Sail again";
    startButton.hidden = false;
    showResult();
    showBest();
    showChrome();
  };

  const playFrameEvents = (events: MatchEvent[], now: number): void => {
    const played = new Set<string>();
    const playOnce = (name: string, options?: { volume?: number }): void => {
      if (played.has(name)) {
        return;
      }
      played.add(name);
      sound.play(name, options);
    };
    for (const event of events) {
      switch (event.type) {
        case "fire":
          if (!played.has("cannon")) {
            const volume = volley.shot(now);
            if (volume > 0) {
              playOnce("cannon", { volume });
            }
          }
          break;
        case "barrel":
          playOnce("rail", { volume: 0.45 });
          break;
        case "treasure":
          playOnce("point", { volume: 0.7 });
          break;
        case "ship-hit":
          playOnce("hull", { volume: 0.7 });
          break;
        case "kraken-hit":
          playOnce("rail", { volume: 0.6 });
          break;
        case "kraken-sunk":
          playOnce("bonus", { volume: 0.7 });
          break;
        default:
          break;
      }
    }
  };

  const stepFrame = (dt: number): void => {
    if (!running || !match.state.ship.alive) {
      return;
    }
    accumulator += dt;
    const maxSteps = Math.round(MAX_FRAME_SECONDS / FIXED_STEP);
    let steps = 0;
    while (accumulator >= FIXED_STEP && steps < maxSteps) {
      const events = match.step(FIXED_STEP, {
        left: input.left,
        right: input.right,
        thrust: input.thrust,
        fire: input.fire,
        heading: input.heading,
      });
      for (const event of events) {
        frameEvents.push(event);
      }
      accumulator -= FIXED_STEP;
      steps += 1;
      if (!match.state.ship.alive) {
        endIfOver();
        break;
      }
    }
    if (steps >= maxSteps) {
      accumulator = 0;
    }
  };

  const renderNow = (timeSeconds: number, dt: number): void => {
    playFrameEvents(frameEvents, timeSeconds);
    stageView.render(match.state, frameEvents, timeSeconds, dt);
    const rumble = thunder.hear(stageView.flash);
    if (rumble && running && !paused && match.state.ship.alive) {
      sound.rumble(rumble);
    }
    frameEvents = [];
  };

  const frame = (time: number): void => {
    requestAnimationFrame(frame);

    if (lastTime === null) {
      lastTime = time;
      resize();
    }
    const deltaSeconds = Math.min(
      Math.max((time - lastTime) / 1000, 0),
      MAX_FRAME_SECONDS,
    );
    lastTime = time;

    if (paused) {
      rested += deltaSeconds;
    } else if (!document.hidden) {
      stepFrame(deltaSeconds);
    }

    updateHud();
    showChrome();
    renderNow(time / 1000 - rested, paused ? 0 : deltaSeconds);
    publish();
  };

  const isMoveKey = (key: string): boolean =>
    key === "ArrowLeft" ||
    key === "ArrowRight" ||
    key === "ArrowUp" ||
    key === "a" ||
    key === "A" ||
    key === "d" ||
    key === "D" ||
    key === "w" ||
    key === "W";

  const normalizeKey = (key: string): string =>
    key.length === 1 ? key.toLowerCase() : key;

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      if (!event.repeat) {
        togglePause();
      }
      return;
    }

    const target = event.target;
    if (
      paused ||
      (target instanceof HTMLElement && target.closest("button, a"))
    ) {
      return;
    }

    if (event.key === " " || event.key === "Spacebar") {
      if (!running || !match.state.ship.alive) {
        return;
      }
      event.preventDefault();
      if (!event.repeat) {
        keysDown.add(" ");
        syncKeyInput();
      }
      return;
    }

    if (event.key === "Enter") {
      if (!startButton.hidden) {
        event.preventDefault();
        startGame();
      }
      return;
    }

    if (!isMoveKey(event.key)) {
      return;
    }
    event.preventDefault();
    keysDown.add(normalizeKey(event.key));
    syncKeyInput();
  };

  const onKeyUp = (event: KeyboardEvent): void => {
    if (
      event.key === "ArrowLeft" ||
      event.key === "ArrowRight" ||
      event.key === "ArrowUp" ||
      event.key === "a" ||
      event.key === "A" ||
      event.key === "d" ||
      event.key === "D" ||
      event.key === "w" ||
      event.key === "W"
    ) {
      keysDown.delete(normalizeKey(event.key));
      syncKeyInput();
      return;
    }
    if (event.key === " " || event.key === "Spacebar") {
      keysDown.delete(" ");
      syncKeyInput();
    }
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (pointerId !== null) {
      return;
    }
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }
    pointerId = event.pointerId;
    anchorX = event.clientX;
    anchorY = event.clientY;
    input.fire = true;
    // A finger that only rests doesn't turn or push the ship.
    input.heading = undefined;
    input.thrust = keysDown.has("ArrowUp") || keysDown.has("w");
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is optional.
    }
    event.preventDefault();
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (pointerId !== event.pointerId) {
      return;
    }
    applyPointer(event.clientX, event.clientY);
  };

  const onPointerEnd = (event: PointerEvent): void => {
    if (pointerId !== event.pointerId) {
      return;
    }
    clearPointer();
  };

  const onLostPointerCapture = (): void => {
    if (pointerId !== null) {
      clearPointer();
    }
  };

  const onBlur = (): void => {
    releaseAllInputs();
    accumulator = 0;
    lastTime = null;
  };

  const onVisibilityChange = (): void => {
    if (document.hidden) {
      // Every key that goes down is released again when the page is hidden
      if (running && match.state.ship.alive && !paused) {
        pauseMatch();
      } else {
        releaseAllInputs();
        accumulator = 0;
        lastTime = null;
      }
    } else {
      lastTime = null;
      accumulator = 0;
    }
  };

  const onPageHide = (): void => {
    releaseAllInputs();
  };

  startButton.addEventListener("click", startGame);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  window.addEventListener("pagehide", onPageHide);
  document.addEventListener("visibilitychange", onVisibilityChange);
  canvas.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerEnd);
  window.addEventListener("pointercancel", onPointerEnd);
  canvas.addEventListener("lostpointercapture", onLostPointerCapture);
  window.addEventListener("resize", resize);
  window.addEventListener("orientationchange", resize);

  if (typeof ResizeObserver !== "undefined") {
    const observer = new ResizeObserver(() => {
      resize();
    });
    observer.observe(canvas);
  }

  resize();
  showBest();
  updateHud();
  showChrome();
  publish();
  requestAnimationFrame(frame);
}
