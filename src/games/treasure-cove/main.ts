import { chance } from "../cannonball-clash/core/chance";
import {
  BALL_BREAKOUT_SLOW_DURATION,
  PADDLE_BREAKOUT_WIDE_DURATION,
  STAGE_NAMES,
} from "./core/constants";
import { createMatch, type Match, type MatchEvent } from "./core/match";
import { shapeFor } from "./view/camera";
import { createStage, type Stage } from "./view/stage";
import { moveFor } from "./view/touch";
import { setupMenu } from "../shared/menu";
import { publishState } from "../shared/state";
import { createSound } from "../shared/sound";
import {
  keepBest,
  keepChoice,
  savedChoice,
  savedNumber,
} from "../shared/saved";

const FIXED_STEP = 1 / 60;
const MAX_FRAME_SECONDS = 0.1;
const TEST_STAGE_KEY = "pa-treasure-test-stage";
const SCORE_KEY = "pa-treasure-score";
const SOUND_KEY = "pa-treasure-sound";
const SOUNDS: Readonly<Record<string, string>> = {
  cannon: "/sounds/cannonball-clash/cannon.mp3",
  hull: "/sounds/cannonball-clash/hull.mp3",
  rail: "/sounds/cannonball-clash/rail.mp3",
  point: "/sounds/cannonball-clash/point.mp3",
  bonus: "/sounds/cannonball-clash/bonus.mp3",
  won: "/sounds/cannonball-clash/won.mp3",
  lost: "/sounds/cannonball-clash/lost.mp3",
  chest: "/sounds/treasure-cove/chest.mp3",
};

function createSeed(): number {
  try {
    return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
  } catch {
    return Date.now() >>> 0;
  }
}

function readTestStage(): number | null {
  try {
    if (typeof localStorage === "undefined") {
      return null;
    }
    const value = localStorage.getItem(TEST_STAGE_KEY);
    if (value === "1" || value === "2" || value === "3") {
      return Number(value);
    }
  } catch {
    // localStorage may be blocked.
  }
  return null;
}

function screenShape(): "wide" | "tall" {
  return shapeFor(window.innerWidth || 900, window.innerHeight || 600);
}

function newMatch(shape: "wide" | "tall"): Match {
  const stage = readTestStage();
  const options: {
    chance: ReturnType<typeof chance>;
    bounce: "aimed";
    shape: "wide" | "tall";
    start?: { stage: number };
  } = {
    chance: chance(createSeed()),
    bounce: "aimed",
    shape,
  };
  if (stage !== null) {
    options.start = { stage };
  }
  const match = createMatch(options);
  match.begin();
  return match;
}

let activeSetup = false;

export function setupTreasureCove(): void {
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
  const stageEl = document.querySelector<HTMLElement>("#stage");
  const bonusEl = document.querySelector<HTMLElement>("#bonus");
  const bonusNameEl = document.querySelector<HTMLElement>("#bonus-name");
  const bonusTimeEl = document.querySelector<HTMLElement>("#bonus-time");
  const bonusBarEl = document.querySelector<HTMLElement>("#bonus-bar");
  const resultEl = document.querySelector<HTMLElement>("#result");
  const resultTitleEl = document.querySelector<HTMLElement>("#result-title");
  const resultScoreEl = document.querySelector<HTMLElement>("#result-score");
  const resultStageEl = document.querySelector<HTMLElement>("#result-stage");
  const calloutEl = document.querySelector<HTMLElement>("#callout");
  const titleScreen = document.querySelector<HTMLElement>("#title-screen");
  const titleEl = document.querySelector<HTMLElement>("#title");
  const shadeEl = document.querySelector<HTMLElement>("#shade");
  const hudEl = document.querySelector<HTMLElement>(".hud");
  const no3d = document.querySelector<HTMLElement>("#no-3d");
  const bestEl = document.querySelector<HTMLElement>("#best");
  const resultBestEl = document.querySelector<HTMLElement>("#result-best");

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

  let savedBest = savedNumber(SCORE_KEY);
  let newBestThisGame = false;

  const syncBestText = (): void => {
    if (!bestEl) {
      return;
    }
    if (savedBest !== null) {
      bestEl.textContent = `Best score: ${savedBest}`;
    } else {
      bestEl.textContent = "";
    }
  };
  syncBestText();

  const showNo3d = (): void => {
    if (no3d) {
      no3d.hidden = false;
    }
    if (titleEl) {
      titleEl.hidden = true;
    }
    if (shadeEl) {
      shadeEl.hidden = true;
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

  let activeShape = screenShape();
  let match = newMatch(activeShape);
  let running = false;
  let paused = false;
  let accumulator = 0;
  let lastTime: number | null = null;

  const keys = new Set<string>();
  let pointerId: number | null = null;
  let lastPointerX = 0;
  let target: number | undefined;
  let launchRequested = false;

  let multiballLeft = 0;
  let lastTimedBonus: "wide_paddle" | "slow_motion" | null = null;

  const backLink = document.querySelector<HTMLElement>("#back");
  const pauseButton = document.querySelector<HTMLElement>("#pause");

  const clearKeys = (): void => {
    keys.clear();
  };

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

  const releaseAllInputs = (): void => {
    clearKeys();
    target = undefined;
    launchRequested = false;
    releasePointer();
  };

  let lastCallout = "";

  let menuApi: { open(): void; close(): void } = {
    open(): void {},
    close(): void {},
  };

  const showChrome = (): void => {
    const inMatch = running && match.state.over === "" && !paused;
    const showTitle = titleScreen
      ? !titleScreen.hidden
      : !running && !paused && match.state.over === "";
    if (backLink) {
      backLink.hidden = inMatch;
    }
    if (pauseButton) {
      pauseButton.hidden = !inMatch;
    }
    if (titleEl) {
      titleEl.hidden = !showTitle;
    }
    if (shadeEl) {
      shadeEl.hidden = !showTitle;
    }
    if (hudEl) {
      hudEl.hidden = showTitle;
    }
    if (bestEl) {
      bestEl.hidden = savedBest === null || running || paused;
    }
  };

  const pauseMatch = (): void => {
    if (!running || match.state.over !== "" || paused) {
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

  const restartMatch = (): void => {
    sound.setSea(false);
    sound.hush();
    keepBest(SCORE_KEY, match.state.score);
    savedBest = savedNumber(SCORE_KEY);
    syncBestText();
    newBestThisGame = false;
    activeShape = screenShape();
    match = newMatch(activeShape);
    running = false;
    paused = false;
    accumulator = 0;
    lastTime = null;
    releaseAllInputs();
    multiballLeft = 0;
    lastTimedBonus = null;
    lastCallout = "";
    if (calloutEl) {
      calloutEl.hidden = true;
      calloutEl.textContent = "";
    }
    if (resultEl) {
      resultEl.hidden = true;
    }
    if (resultTitleEl) {
      resultTitleEl.textContent = "";
    }
    if (resultScoreEl) {
      resultScoreEl.textContent = "";
    }
    if (resultStageEl) {
      resultStageEl.textContent = "";
    }
    if (resultBestEl) {
      resultBestEl.textContent = "";
      resultBestEl.hidden = true;
    }
    if (titleScreen) {
      titleScreen.hidden = false;
    }
    startButton.hidden = false;
    startButton.textContent = "Start";
    menuApi.close();
    updateHud();
    showChrome();
  };

  const togglePause = (): void => {
    if (paused) {
      resumeMatch();
    } else {
      pauseMatch();
    }
  };

  menuApi = setupMenu({
    pause: pauseMatch,
    resume: resumeMatch,
    restart: restartMatch,
  });

  const showResult = (): void => {
    if (!resultEl) {
      return;
    }
    if (match.state.over === "won" || match.state.over === "lost") {
      if (resultTitleEl) {
        resultTitleEl.textContent =
          match.state.over === "won"
            ? "The treasure is yours"
            : "Your ship is lost";
      }
      if (resultScoreEl) {
        resultScoreEl.textContent = `Score ${match.state.score}`;
      }
      if (resultStageEl) {
        resultStageEl.textContent =
          STAGE_NAMES[match.state.stage] ?? `Stage ${match.state.stage}`;
      }
      if (resultBestEl) {
        if (newBestThisGame) {
          resultBestEl.textContent = "A new best!";
          resultBestEl.hidden = false;
        } else if (savedBest !== null) {
          resultBestEl.textContent = `Best score: ${savedBest}`;
          resultBestEl.hidden = false;
        } else {
          resultBestEl.textContent = "";
          resultBestEl.hidden = true;
        }
      }
      resultEl.hidden = false;
    } else {
      if (resultTitleEl) {
        resultTitleEl.textContent = "";
      }
      if (resultScoreEl) {
        resultScoreEl.textContent = "";
      }
      if (resultStageEl) {
        resultStageEl.textContent = "";
      }
      if (resultBestEl) {
        resultBestEl.textContent = "";
        resultBestEl.hidden = true;
      }
      resultEl.hidden = true;
    }
  };

  const pauseKind = (): "breached" | "enter" | "lost" | "" => {
    if (!running || match.state.over !== "") {
      return "";
    }
    const transition = match.state.transition;
    if (transition === "breached") {
      return "breached";
    }
    if (transition === "enter") {
      return "enter";
    }
    if (match.state.phase === "life-lost-hold") {
      return "lost";
    }
    return "";
  };

  const updateCallout = (): void => {
    if (!calloutEl) {
      return;
    }
    const pause = pauseKind();
    const text =
      pause === "breached"
        ? "Fortress breached"
        : pause === "enter"
          ? (STAGE_NAMES[match.state.stage] ?? `Stage ${match.state.stage}`)
          : pause === "lost"
            ? `Ball lost · ${match.state.lives} ${match.state.lives === 1 ? "ship" : "ships"} left`
            : "";
    if (text === lastCallout) {
      return;
    }
    lastCallout = text;
    if (text === "") {
      calloutEl.hidden = true;
      calloutEl.textContent = "";
    } else {
      calloutEl.textContent = text;
      calloutEl.hidden = false;
    }
  };

  const bonusNameFor = (kind: string): string => {
    if (kind === "multiball") {
      return "More cannonballs";
    }
    if (kind === "wide_paddle") {
      return "Bigger boat";
    }
    return "Slow seas";
  };

  const handleEvents = (events: MatchEvent[]): void => {
    for (const event of events) {
      if (event.type !== "catch") {
        continue;
      }
      const kind = event.kind;
      if (
        kind !== "multiball" &&
        kind !== "wide_paddle" &&
        kind !== "slow_motion"
      ) {
        continue;
      }
      if (kind === "multiball") {
        multiballLeft = 1.5;
      } else {
        lastTimedBonus = kind;
      }
      if (bonusEl && bonusNameEl) {
        bonusEl.hidden = false;
        bonusNameEl.textContent = bonusNameFor(kind);
      }
      stageView.catch(kind);
    }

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
        case "launch":
          playOnce("cannon", { volume: 0.55 });
          break;
        case "boat":
          playOnce("hull");
          break;
        case "wall":
        case "crack":
          playOnce("rail", { volume: 0.7 });
          break;
        case "break":
          if (event.kind === "treasure") {
            playOnce("hull", { volume: 0.6 });
            playOnce("chest", { volume: 0.8 });
          } else {
            playOnce("rail", { volume: 0.7 });
          }
          break;
        case "burst":
          playOnce("cannon", { volume: 0.55 });
          break;
        case "catch":
          playOnce("bonus");
          break;
        case "breached":
          playOnce("point");
          break;
        case "lost":
          playOnce("lost");
          break;
        case "over": {
          const result = match.state.over === "won" ? "won" : "lost";
          if (!played.has(result)) {
            played.add(result);
            sound.play(result, { after: 1.1, vary: false });
          }
          break;
        }
        default:
          break;
      }
    }
  };

  const renderLives = (lives: number): void => {
    if (!livesEl) {
      return;
    }
    livesEl.setAttribute("aria-label", `Lives: ${lives}`);
    const total = 3;
    let html = "";
    for (let i = 0; i < total; i += 1) {
      const lost = i >= lives;
      html += `<svg class="life-boat${lost ? " is-lost" : ""}" viewBox="0 0 24 14" width="22" height="13" aria-hidden="true" focusable="false"><path d="M2 8 L6 12 L18 12 L22 8 Z" fill="currentColor"/><rect x="10.5" y="2" width="1.5" height="7" fill="currentColor"/><path d="M12 2 L18 7 L12 7 Z" fill="currentColor" opacity="0.9"/></svg>`;
    }
    if (livesEl.innerHTML !== html) {
      livesEl.innerHTML = html;
    }
  };

  const updateHud = (): void => {
    if (scoreEl) {
      scoreEl.textContent = String(match.state.score);
    }
    renderLives(match.state.lives);
    if (stageEl) {
      stageEl.textContent =
        STAGE_NAMES[match.state.stage] ?? `Stage ${match.state.stage}`;
    }

    if (!bonusEl || !bonusNameEl || !bonusTimeEl) {
      return;
    }

    if (match.state.over !== "" || !running) {
      bonusEl.hidden = true;
      bonusNameEl.textContent = "";
      bonusTimeEl.hidden = true;
      if (bonusBarEl) {
        bonusBarEl.style.width = "0%";
      }
      return;
    }

    if (multiballLeft > 0) {
      bonusEl.hidden = false;
      bonusNameEl.textContent = "More cannonballs";
      bonusTimeEl.hidden = true;
      if (bonusBarEl) {
        bonusBarEl.style.width = "0%";
      }
      return;
    }

    const slow = match.state.slow;
    const wide = match.state.boat.wide;
    let kind: "wide_paddle" | "slow_motion" | null = null;
    if (lastTimedBonus === "slow_motion") {
      if (slow > 0) {
        kind = "slow_motion";
      } else if (wide > 0) {
        kind = "wide_paddle";
      }
    } else if (lastTimedBonus === "wide_paddle") {
      if (wide > 0) {
        kind = "wide_paddle";
      } else if (slow > 0) {
        kind = "slow_motion";
      }
    } else if (slow > 0) {
      kind = "slow_motion";
    } else if (wide > 0) {
      kind = "wide_paddle";
    }

    if (kind === "slow_motion") {
      bonusEl.hidden = false;
      bonusNameEl.textContent = "Slow seas";
      bonusTimeEl.hidden = false;
      const ratio = Math.max(
        0,
        Math.min(1, slow / BALL_BREAKOUT_SLOW_DURATION),
      );
      if (bonusBarEl) {
        bonusBarEl.style.width = `${(ratio * 100).toFixed(1)}%`;
      }
    } else if (kind === "wide_paddle") {
      bonusEl.hidden = false;
      bonusNameEl.textContent = "Bigger boat";
      bonusTimeEl.hidden = false;
      const ratio = Math.max(
        0,
        Math.min(1, wide / PADDLE_BREAKOUT_WIDE_DURATION),
      );
      if (bonusBarEl) {
        bonusBarEl.style.width = `${(ratio * 100).toFixed(1)}%`;
      }
    } else {
      bonusEl.hidden = true;
      bonusNameEl.textContent = "";
      bonusTimeEl.hidden = true;
      if (bonusBarEl) {
        bonusBarEl.style.width = "0%";
      }
    }
  };

  const publish = (): void => {
    const state = match.state;
    const firstBall = state.balls[0];
    const firstPickup = state.pickups[0];
    const phase: "menu" | "playing" | "paused" | "game-over" =
      state.over !== ""
        ? "game-over"
        : paused
          ? "paused"
          : running
            ? "playing"
            : "menu";
    publishState({
      gameId: "treasure-cove",
      phase,
      score: state.score,
      lives: state.lives,
      stage: state.stage,
      shape: activeShape,
      boatX: state.boat.x,
      boatY: state.boat.y,
      boatWidth: state.boat.width,
      balls: state.balls.length,
      ballX: firstBall ? firstBall.x : 0,
      ballY: firstBall ? firstBall.y : 0,
      ballVy: firstBall ? firstBall.vy : 0,
      launched: state.balls.some((ball) => ball.launched),
      bricks: state.bricks.length,
      falling: state.pickups.length,
      fallingX: firstPickup ? firstPickup.x : null,
      fallingY: firstPickup ? firstPickup.y : null,
      wide: state.boat.wide,
      slow: state.slow,
      over: state.over,
      pause: pauseKind(),
    });
  };

  const syncForShape = (): void => {
    // A finished game keeps its shape until a new one starts.
    if (running || match.state.over !== "") {
      return;
    }
    const next = screenShape();
    if (next !== activeShape) {
      activeShape = next;
      match = newMatch(activeShape);
      multiballLeft = 0;
      lastTimedBonus = null;
      showResult();
      updateHud();
    }
  };

  const startGame = (): void => {
    sound.unlock();
    sound.hush();
    sound.setSea(true);
    keepBest(SCORE_KEY, match.state.score);
    savedBest = savedNumber(SCORE_KEY);
    syncBestText();
    newBestThisGame = false;
    activeShape = screenShape();
    match = newMatch(activeShape);
    running = true;
    paused = false;
    accumulator = 0;
    lastTime = null;
    releaseAllInputs();
    multiballLeft = 0;
    lastTimedBonus = null;
    if (resultEl) {
      resultEl.hidden = true;
    }
    if (resultTitleEl) {
      resultTitleEl.textContent = "";
    }
    if (resultScoreEl) {
      resultScoreEl.textContent = "";
    }
    if (resultStageEl) {
      resultStageEl.textContent = "";
    }
    if (resultBestEl) {
      resultBestEl.textContent = "";
      resultBestEl.hidden = true;
    }
    if (titleScreen) {
      titleScreen.hidden = true;
    }
    lastCallout = "";
    if (calloutEl) {
      calloutEl.hidden = true;
      calloutEl.textContent = "";
    }
    startButton.hidden = true;
    if (document.activeElement === startButton) {
      startButton.blur();
    }
    menuApi.close();
    updateHud();
    showChrome();
  };

  const endIfOver = (): void => {
    if (match.state.over === "") {
      return;
    }
    running = false;
    paused = false;
    releaseAllInputs();
    newBestThisGame = keepBest(SCORE_KEY, match.state.score);
    savedBest = savedNumber(SCORE_KEY);
    syncBestText();
    sound.setSea(false);
    startButton.textContent = "Play again";
    startButton.hidden = false;
    showResult();
    menuApi.close();
    showChrome();
  };

  const resize = (): void => {
    const width = canvas.clientWidth || window.innerWidth || 900;
    const height = canvas.clientHeight || window.innerHeight || 600;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    stageView.resize(width, height, pixelRatio);
    syncForShape();
  };

  const inputForStep = (): {
    left: boolean;
    right: boolean;
    launch: boolean;
    target?: number;
  } => {
    const left = keys.has("ArrowLeft") || keys.has("a");
    const right = keys.has("ArrowRight") || keys.has("d");
    const launch = launchRequested || keys.has(" ");
    launchRequested = false;
    if (target !== undefined) {
      return { left, right, launch, target };
    }
    return { left, right, launch };
  };

  const stepFrame = (dt: number): void => {
    if (!running || match.state.over !== "") {
      return;
    }
    accumulator += dt;
    const maxSteps = Math.round(MAX_FRAME_SECONDS / FIXED_STEP);
    let steps = 0;
    while (accumulator >= FIXED_STEP && steps < maxSteps) {
      const events = match.step(FIXED_STEP, inputForStep());
      handleEvents(events);
      stageView.on(events, match.state, match.field);
      accumulator -= FIXED_STEP;
      steps += 1;
      if (match.state.over !== "") {
        endIfOver();
        break;
      }
    }
    if (steps >= maxSteps) {
      accumulator = 0;
    }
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

    if (!paused && !document.hidden) {
      stepFrame(deltaSeconds);
      if (multiballLeft > 0) {
        multiballLeft = Math.max(0, multiballLeft - deltaSeconds);
      }
    }

    updateHud();
    updateCallout();
    stageView.render(match.state, match.field, paused ? 0 : deltaSeconds);
    publish();
  };

  const isMovementKey = (key: string): boolean =>
    key === "ArrowLeft" ||
    key === "ArrowRight" ||
    key === "a" ||
    key === "A" ||
    key === "d" ||
    key === "D";

  const normalizeKey = (key: string): string =>
    key.length === 1 ? key.toLowerCase() : key;

  const focusedInteractive = (): boolean => {
    const el = document.activeElement;
    if (!(el instanceof HTMLElement)) {
      return false;
    }
    const tag = el.tagName;
    return (
      tag === "BUTTON" ||
      tag === "A" ||
      tag === "INPUT" ||
      tag === "SELECT" ||
      tag === "TEXTAREA" ||
      el.isContentEditable
    );
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === "Escape") {
      event.preventDefault();
      if (!event.repeat) {
        togglePause();
      }
      return;
    }

    if (event.key === " " || event.key === "Spacebar") {
      if (focusedInteractive() || paused) {
        return;
      }
      if (!running || match.state.over !== "") {
        return;
      }
      event.preventDefault();
      if (!event.repeat) {
        launchRequested = true;
        keys.add(" ");
      }
      return;
    }

    if (event.key === "Enter") {
      if (focusedInteractive() || paused) {
        return;
      }
      if (!startButton.hidden) {
        event.preventDefault();
        startGame();
      }
      return;
    }

    if (!isMovementKey(event.key)) {
      return;
    }
    if (paused) {
      return;
    }
    event.preventDefault();
    keys.add(normalizeKey(event.key));
  };

  const onKeyUp = (event: KeyboardEvent): void => {
    if (
      event.key === "ArrowLeft" ||
      event.key === "ArrowRight" ||
      event.key === "a" ||
      event.key === "A" ||
      event.key === "d" ||
      event.key === "D"
    ) {
      keys.delete(event.key.length === 1 ? event.key.toLowerCase() : event.key);
      return;
    }
    if (event.key === " " || event.key === "Spacebar") {
      keys.delete(" ");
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
    lastPointerX = event.clientX;
    target = match.state.boat.x;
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
    const dx = event.clientX - lastPointerX;
    lastPointerX = event.clientX;
    if (dx !== 0 && target !== undefined) {
      const width =
        canvas.getBoundingClientRect().width || window.innerWidth || 1;
      target = target + moveFor(dx, width, match.field.width);
      const half = match.state.boat.width / 2;
      const min = half;
      const max = match.field.width - half;
      if (target < min) {
        target = min;
      } else if (target > max) {
        target = max;
      }
    }
  };

  const onPointerEnd = (event: PointerEvent): void => {
    if (pointerId !== event.pointerId) {
      return;
    }
    // Lifting the finger fires a waiting ball; touching doesn't.
    launchRequested = true;
    target = undefined;
    releasePointer();
  };

  const onLostPointerCapture = (): void => {
    // If we lost capture without a pointerup event, treat as release.
    if (pointerId !== null) {
      launchRequested = true;
      target = undefined;
      pointerId = null;
    }
  };

  const onBlur = (): void => {
    releaseAllInputs();
    accumulator = 0;
    lastTime = null;
  };

  const onVisibilityChange = (): void => {
    if (document.hidden) {
      if (running && match.state.over === "" && !paused) {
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

  showChrome();
  resize();
  updateHud();
  updateCallout();
  publish();
  requestAnimationFrame(frame);
}
