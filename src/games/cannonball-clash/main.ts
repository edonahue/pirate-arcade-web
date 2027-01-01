import { chance } from "./core/chance";
import {
  AI_DIFFICULTIES,
  BOAT_LENGTH,
  CURSED_POWDER_DURATION,
  PADDLE_BIG_DURATION,
  POWERUP_TYPE_CURSED_POWDER,
  POWERUP_TYPE_LARGE_PADDLE,
  WINDOW_HEIGHT,
  type Difficulty,
} from "./core/constants";
import { createMatch, type Match, type MatchInput } from "./core/match";
import { createStage, type Stage } from "./view/stage";
import { moveFor, targetFor } from "./view/touch";
import { leftToWin } from "./view/score";
import { setupMenu } from "../shared/menu";
import { publishState } from "../shared/state";
import { createSound } from "../shared/sound";
import {
  keepBest,
  keepChoice,
  savedChoice,
  savedNumber,
  savedText,
} from "../shared/saved";
import { tipFor } from "./bonusTip";

const FIXED_STEP = 1 / 60;
const MAX_STEPS_PER_FRAME = 5;
const LEVEL_KEY = "pa-cannonball-level";
const RALLY_KEY = "pa-cannonball-rally";
const SOUND_KEY = "pa-cannonball-sound";
const SOUNDS: Readonly<Record<string, string>> = {
  cannon: "/sounds/cannonball-clash/cannon.mp3",
  hull: "/sounds/cannonball-clash/hull.mp3",
  rail: "/sounds/cannonball-clash/rail.mp3",
  point: "/sounds/cannonball-clash/point.mp3",
  bonus: "/sounds/cannonball-clash/bonus.mp3",
  won: "/sounds/cannonball-clash/won.mp3",
  lost: "/sounds/cannonball-clash/lost.mp3",
};

const TOLD_KEY = "pa-cannonball-told";

function readTold(): Record<string, number> {
  const raw = savedText(TOLD_KEY, /[a-z0-9:,]*/);
  const told: Record<string, number> = {};
  if (raw === null) return told;
  for (const part of raw.split(",")) {
    if (!part) continue;
    const [key, value] = part.split(":");
    if (
      (key === "compass" || key === "powder") &&
      /^[0-9]+$/.test(value ?? "")
    ) {
      const n = Number(value);
      if (Number.isFinite(n) && n >= 0) {
        told[key] = n;
      }
    }
  }
  return told;
}

function writeTold(told: Record<string, number>): void {
  const parts: string[] = [];
  for (const key of ["compass", "powder"] as const) {
    const n = told[key];
    if (typeof n === "number" && Number.isFinite(n) && n > 0) {
      parts.push(`${key}:${Math.floor(n)}`);
    }
  }
  keepChoice(TOLD_KEY, parts.join(","));
}
let difficulty: Difficulty = savedChoice(
  LEVEL_KEY,
  ["easy", "medium", "hard"] as const,
  "medium",
);

function createSeed(): number {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get("seed");
    if (raw !== null) {
      const parsed = Number.parseInt(raw, 10);
      if (Number.isFinite(parsed)) {
        return parsed >>> 0;
      }
    }
  } catch {
    // Fall through to a time-based seed when the URL is unavailable.
  }
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

function newMatch(): Match {
  const match = createMatch({
    difficulty,
    chance: chance(createSeed()),
    boatLength: BOAT_LENGTH,
    clearBonuses: true,
    sharperHard: true,
  });
  match.begin();
  return match;
}

let activeSetup = false;

export function setupCannonballClash(): void {
  if (activeSetup) {
    return;
  }
  if (typeof document === "undefined") {
    return;
  }

  const canvas =
    document.querySelector<HTMLCanvasElement>("#game-canvas") ??
    document.querySelector<HTMLCanvasElement>("canvas");
  const startButton = document.querySelector<HTMLButtonElement>("#start");
  const titleScreen = document.querySelector<HTMLElement>("#title-screen");
  if (!canvas || !startButton) {
    return;
  }
  activeSetup = true;

  const playerScoreEl = document.querySelector<HTMLElement>("#score-player");
  const aiScoreEl = document.querySelector<HTMLElement>("#score-ai");
  const playerPips = document.querySelector<HTMLElement>("#pips-player");
  const aiPips = document.querySelector<HTMLElement>("#pips-ai");
  const bonusPlayerEl = document.querySelector<HTMLElement>("#bonus-player");
  const bonusAiEl = document.querySelector<HTMLElement>("#bonus-ai");
  const bonusTipEl = document.querySelector<HTMLElement>("#bonus-tip");
  const told = readTold();
  let tipSecondsLeft = 0;

  const showTip = (text: string): void => {
    if (!bonusTipEl) return;
    bonusTipEl.textContent = text;
    bonusTipEl.hidden = false;
  };

  const hideTip = (): void => {
    tipSecondsLeft = 0;
    if (!bonusTipEl) return;
    bonusTipEl.hidden = true;
    bonusTipEl.textContent = "";
  };
  const no3d = document.querySelector<HTMLElement>("#no-3d");
  const slideHint = document.querySelector<HTMLElement>("#slide-hint");
  const levelsEl = document.querySelector<HTMLElement>("#levels");
  const bestEl = document.querySelector<HTMLElement>("#best");
  const rallyEl = document.querySelector<HTMLElement>("#rally");
  const resultEl = document.querySelector<HTMLElement>("#result");

  const savedRally = savedNumber(RALLY_KEY);
  let lastLongest = savedRally ?? 0;
  let hasBest = savedRally !== null;
  let rallyClearSeconds = 0;
  let newBestThisMatch = false;

  if (bestEl && savedRally !== null) {
    bestEl.textContent = `Longest rally: ${savedRally}`;
  }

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

  const levelButtons = levelsEl
    ? levelsEl.querySelectorAll<HTMLButtonElement>(
        'button[type="button"][data-level]',
      )
    : [];

  const setLevel = (next: Difficulty): void => {
    difficulty = next;
    keepChoice(LEVEL_KEY, next);
    for (const button of levelButtons) {
      const pressed = button.dataset.level === next;
      button.setAttribute("aria-pressed", pressed ? "true" : "false");
    }
  };

  for (const button of levelButtons) {
    const pressed = button.dataset.level === difficulty;
    button.setAttribute("aria-pressed", pressed ? "true" : "false");
    const level = button.dataset.level;
    if (level !== "easy" && level !== "medium" && level !== "hard") {
      continue;
    }
    button.addEventListener("click", (): void => {
      setLevel(level);
    });
  }

  const backLink = document.querySelector<HTMLElement>("#back");
  const pauseButton = document.querySelector<HTMLElement>("#pause");

  const showNo3d = (): void => {
    if (no3d) {
      no3d.hidden = false;
    }
    startButton.hidden = true;
    if (levelsEl) {
      levelsEl.hidden = true;
    }
    if (titleScreen) {
      titleScreen.hidden = true;
    }
    if (backLink) {
      backLink.hidden = true;
    }
    if (pauseButton) {
      pauseButton.hidden = true;
    }
    slideHint?.setAttribute("hidden", "");
  };

  let stage: Stage;
  try {
    stage = createStage(canvas);
  } catch {
    showNo3d();
    return;
  }
  if (!stage.works) {
    showNo3d();
    return;
  }

  let match = newMatch();
  let running = false;
  let won = false;
  let paused = false;
  let accumulator = 0;
  let lastTime: number | null = null;

  const showChrome = (): void => {
    const inMatch = running && !won;
    if (backLink) {
      backLink.hidden = inMatch;
    }
    if (pauseButton) {
      pauseButton.hidden = !inMatch;
    }
    if (levelsEl) {
      levelsEl.hidden = running || paused;
    }
    if (bestEl) {
      bestEl.hidden = !hasBest || running || paused;
    }
  };

  const RALLY_TIER_NAMES: Record<number, string> = {
    5: "5 RALLY 5",
    10: "10 CANNONBALL FEVER",
    15: "15 HIGH SEAS RALLY",
    20: "20 LEGENDARY RALLY",
  };

  const showRallyTier = (tier: number): void => {
    const name = RALLY_TIER_NAMES[tier];
    if (name === undefined || !rallyEl) {
      return;
    }
    rallyEl.textContent = name;
    rallyEl.hidden = false;
    rallyClearSeconds = 2;
  };

  const clearRally = (): void => {
    if (!rallyEl) {
      return;
    }
    rallyEl.textContent = "";
    rallyEl.hidden = true;
    rallyClearSeconds = 0;
  };

  const keys = new Set<string>();
  let pointerId: number | null = null;
  let pointerKind: string | null = null;
  let lastPointerX = 0;
  let lastPointerY = 0;
  let touchTarget: number | undefined;

  const clearKeys = (): void => {
    keys.clear();
  };

  const releasePointer = (): void => {
    if (pointerId !== null) {
      try {
        if (canvas.hasPointerCapture(pointerId)) {
          canvas.releasePointerCapture(pointerId);
        }
      } catch {
        // Pointer capture may already be gone.
      }
    }
    pointerId = null;
    pointerKind = null;
    touchTarget = undefined;
  };

  const releaseAllInputs = (): void => {
    clearKeys();
    releasePointer();
  };

  let menuApi: { open(): void; close(): void } = {
    open(): void {},
    close(): void {},
  };

  const updateTarget = (clientX: number, clientY: number): void => {
    touchTarget = targetFor(clientX, clientY, canvas.getBoundingClientRect());
  };

  const clampTarget = (value: number): number => {
    const half = Math.floor(match.state.player.height / 2);
    return Math.max(half, Math.min(WINDOW_HEIGHT - half, value));
  };

  const inputForStep = (): MatchInput => {
    const up =
      keys.has("ArrowUp") ||
      keys.has("ArrowLeft") ||
      keys.has("w") ||
      keys.has("a");
    const down =
      keys.has("ArrowDown") ||
      keys.has("ArrowRight") ||
      keys.has("s") ||
      keys.has("d");
    if (touchTarget !== undefined) {
      return { up, down, target: touchTarget };
    }
    return { up, down };
  };

  let lastPlayerScore = -1;
  let lastAiScore = -1;

  const updatePips = (
    row: HTMLElement | null,
    mine: number,
    theirs: number,
  ): void => {
    if (!row) {
      return;
    }
    const left = leftToWin(mine, theirs);
    const filled = 11 - left;
    const label = `${left} to win`;
    if (row.getAttribute("aria-label") !== label) {
      row.setAttribute("aria-label", label);
    }
    const pips = row.querySelectorAll<HTMLElement>("[data-pip]");
    for (let i = 0; i < pips.length; i += 1) {
      const pip = pips[i];
      const next = i < filled ? "on" : "off";
      if (pip.dataset.pip !== next) {
        pip.dataset.pip = next;
      }
      const glow = left === 1 && i === 10;
      if ((pip.dataset.glow === "on") !== glow) {
        if (glow) {
          pip.dataset.glow = "on";
        } else {
          delete pip.dataset.glow;
        }
      }
    }
  };

  const updateScores = (): void => {
    const playerScore = match.state.scores.player;
    const aiScore = match.state.scores.ai;
    if (playerScore === lastPlayerScore && aiScore === lastAiScore) {
      return;
    }
    lastPlayerScore = playerScore;
    lastAiScore = aiScore;
    if (playerScoreEl) {
      playerScoreEl.textContent = String(playerScore);
    }
    if (aiScoreEl) {
      aiScoreEl.textContent = String(aiScore);
    }
    updatePips(playerPips, playerScore, aiScore);
    updatePips(aiPips, aiScore, playerScore);
  };

  const updateBonus = (): void => {
    if (won) {
      if (bonusPlayerEl) bonusPlayerEl.hidden = true;
      if (bonusAiEl) bonusAiEl.hidden = true;
      return;
    }
    const bonus = match.state.bonus;
    const playerLeft = bonus?.player ?? 0;
    const aiLeft = bonus?.ai ?? 0;

    if (bonusPlayerEl) {
      if (playerLeft <= 0) {
        bonusPlayerEl.hidden = true;
      } else {
        bonusPlayerEl.hidden = false;
        bonusPlayerEl.style.setProperty(
          "--left",
          String(Math.min(1, playerLeft / PADDLE_BIG_DURATION)),
        );
      }
    }

    if (bonusAiEl) {
      if (aiLeft <= 0) {
        bonusAiEl.hidden = true;
      } else {
        bonusAiEl.hidden = false;
        bonusAiEl.style.setProperty(
          "--left",
          String(Math.min(1, aiLeft / CURSED_POWDER_DURATION)),
        );
      }
    }
  };

  const pauseMatch = (): void => {
    if (!running || won || paused) {
      return;
    }
    paused = true;
    sound.setSea(false);
    releaseAllInputs();
    accumulator = 0;
    lastTime = null;
    hideTip();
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
    paused = false;
    running = false;
    won = false;
    match = newMatch();
    accumulator = 0;
    lastTime = null;
    releaseAllInputs();
    updateScores();
    updateBonus();
    clearRally();
    hideTip();
    if (resultEl) {
      resultEl.hidden = true;
    }
    delete document.body.dataset.matchEnd;
    if (bestEl && hasBest) {
      bestEl.textContent = `Longest rally: ${lastLongest}`;
    }
    if (titleScreen) {
      titleScreen.hidden = false;
    }
    startButton.hidden = false;
    startButton.textContent = "Start";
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

  menuApi = setupMenu({
    pause: pauseMatch,
    resume: resumeMatch,
    restart: restartMatch,
  });

  const showStart = (playAgain: boolean): void => {
    startButton.hidden = false;
    startButton.textContent = playAgain ? "Play Again" : "Start";
  };

  const startMatch = (): void => {
    sound.unlock();
    sound.hush();
    sound.setSea(true);
    sound.play("cannon", { volume: 0.55 });
    match = newMatch();
    running = true;
    won = false;
    paused = false;
    accumulator = 0;
    lastTime = null;
    releaseAllInputs();
    newBestThisMatch = false;
    updateScores();
    updateBonus();
    clearRally();
    hideTip();
    if (resultEl) {
      resultEl.hidden = true;
    }
    delete document.body.dataset.matchEnd;
    if (slideHint?.isConnected) {
      slideHint.hidden = false;
    }
    if (bestEl && hasBest) {
      bestEl.textContent = `Longest rally: ${lastLongest}`;
    }
    if (titleScreen) {
      titleScreen.hidden = true;
    }
    startButton.hidden = true;
    startButton.textContent = "Start";
    menuApi.close();
    showChrome();
  };

  const resize = (): void => {
    const width = canvas.clientWidth || window.innerWidth || 1280;
    const height = canvas.clientHeight || window.innerHeight || 720;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    stage.resize(width, height, pixelRatio);
  };

  const frame = (time: number): void => {
    requestAnimationFrame(frame);

    if (lastTime === null) {
      lastTime = time;
    }
    const deltaSeconds = Math.min(Math.max((time - lastTime) / 1000, 0), 0.25);
    lastTime = time;

    if (running && !won && !paused && !document.hidden) {
      accumulator += deltaSeconds;
      let steps = 0;
      while (accumulator >= FIXED_STEP && steps < MAX_STEPS_PER_FRAME) {
        const pointPause = match.state.pointPause;
        const beforePowerup = match.state.powerup;
        const events = match.step(FIXED_STEP, inputForStep());
        accumulator -= FIXED_STEP;
        steps += 1;
        const afterPowerup = match.state.powerup;
        if (!beforePowerup && afterPowerup) {
          const kind =
            afterPowerup.type === POWERUP_TYPE_LARGE_PADDLE
              ? "compass"
              : "powder";
          const tip = tipFor(kind, told);
          if (tip !== null) {
            showTip(tip);
            tipSecondsLeft = 3;
          } else {
            hideTip();
          }
          told[kind] = (told[kind] ?? 0) + 1;
          writeTold(told);
        } else if (beforePowerup && !afterPowerup) {
          hideTip();
        }
        if (pointPause > 0 && match.state.pointPause <= 0) {
          sound.play("cannon", { volume: 0.55 });
        }
        if (events.includes("paddle")) {
          sound.play("hull");
        }
        if (events.includes("wall")) {
          sound.play("rail", { volume: 0.8 });
        }
        if (events.includes("point")) {
          sound.play("point", { volume: 0.7 });
        }
        if (events.includes("powerup")) {
          sound.play("bonus");
        }
        if (events.includes("won")) {
          const result =
            match.state.scores.player > match.state.scores.ai ? "won" : "lost";
          sound.play(result, { after: 1.1, vary: false });
          sound.setSea(false);
        }
        const longest = match.state.rally.longest;
        if (longest > lastLongest) {
          lastLongest = longest;
          keepBest(RALLY_KEY, longest);
          hasBest = true;
          newBestThisMatch = true;
          if (bestEl) {
            bestEl.textContent = `Longest rally: ${longest}`;
          }
        }
        if (events.includes("tier")) {
          showRallyTier(match.state.rally.tier);
        }
        if (
          events.includes("point") &&
          pointerId !== null &&
          pointerKind !== "mouse"
        ) {
          touchTarget = WINDOW_HEIGHT / 2;
        }
        if (events.includes("won")) {
          won = true;
          running = false;
          paused = false;
          accumulator = 0;
          if (resultEl) {
            resultEl.textContent =
              match.state.scores.player > match.state.scores.ai
                ? "Victory!"
                : "AI wins!";
            resultEl.hidden = false;
          }
          document.body.dataset.matchEnd = "true";
          if (slideHint?.isConnected) {
            slideHint.hidden = true;
          }
          clearRally();
          hideTip();
          if (newBestThisMatch && bestEl) {
            bestEl.textContent = `Longest rally: ${lastLongest}, a new best`;
          }
          showStart(true);
          showChrome();
          break;
        }
      }
      if (accumulator > FIXED_STEP * MAX_STEPS_PER_FRAME) {
        accumulator = 0;
      }

      if (rallyClearSeconds > 0) {
        rallyClearSeconds -= deltaSeconds;
        if (rallyClearSeconds <= 0) {
          clearRally();
        }
      }

      if (tipSecondsLeft > 0) {
        tipSecondsLeft -= deltaSeconds;
        if (tipSecondsLeft <= 0) {
          hideTip();
        }
      }
    }

    updateScores();
    updateBonus();
    stage.render(match.state, deltaSeconds);

    publishState({
      gameId: "cannonball-clash",
      phase: won
        ? "game-over"
        : paused
          ? "paused"
          : running
            ? "playing"
            : "menu",
      score: match.state.scores.player,
      secondaryScore: match.state.scores.ai,
      playerPosition: match.state.player.y,
      ballSpeed: match.state.ball.speed,
      ballX: match.state.ball.x,
      ballY: match.state.ball.y,
      rallyCount: match.state.rally.count,
      longestRally: match.state.rally.longest,
      rallyTier: match.state.rally.tier,
      playerPaddleHeight: match.state.player.height,
      aiDifficulty: AI_DIFFICULTIES[difficulty].speed_factor,
    });
  };

  const isMovementKey = (key: string): boolean =>
    key === "ArrowUp" ||
    key === "ArrowDown" ||
    key === "ArrowLeft" ||
    key === "ArrowRight" ||
    key === "w" ||
    key === "W" ||
    key === "s" ||
    key === "S" ||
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
      if (focusedInteractive()) {
        return;
      }
      event.preventDefault();
      if (!event.repeat) {
        togglePause();
      }
      return;
    }

    if (event.key === "Enter") {
      if (focusedInteractive()) {
        return;
      }
      if (!startButton.hidden) {
        event.preventDefault();
        startMatch();
      }
      return;
    }

    if (!isMovementKey(event.key)) {
      return;
    }
    event.preventDefault();
    keys.add(normalizeKey(event.key));
  };

  const onKeyUp = (event: KeyboardEvent): void => {
    if (!isMovementKey(event.key)) {
      return;
    }
    event.preventDefault();
    keys.delete(normalizeKey(event.key));
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (pointerId !== null) {
      return;
    }
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }
    pointerId = event.pointerId;
    pointerKind = event.pointerType;
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is optional; window listeners still release it.
    }
    if (event.pointerType === "mouse") {
      updateTarget(event.clientX, event.clientY);
    } else {
      lastPointerX = event.clientX;
      lastPointerY = event.clientY;
      touchTarget = match.state.player.y;
    }
    event.preventDefault();
  };

  const onPointerMove = (event: PointerEvent): void => {
    if (pointerId !== event.pointerId) {
      return;
    }
    if (pointerKind === "mouse") {
      updateTarget(event.clientX, event.clientY);
      return;
    }
    const dx = event.clientX - lastPointerX;
    const dy = event.clientY - lastPointerY;
    lastPointerX = event.clientX;
    lastPointerY = event.clientY;
    const current = touchTarget ?? match.state.player.y;
    touchTarget = clampTarget(
      current + moveFor(dx, dy, canvas.getBoundingClientRect()),
    );
    if (running && !won) {
      slideHint?.remove();
    }
  };

  const onPointerEnd = (event: PointerEvent): void => {
    if (pointerId !== event.pointerId) {
      return;
    }
    releasePointer();
  };

  const onVisibilityChange = (): void => {
    if (document.hidden) {
      if (running && !won && !paused) {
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

  const onBlur = (): void => {
    releaseAllInputs();
    accumulator = 0;
    lastTime = null;
  };

  const onPageHide = (): void => {
    releaseAllInputs();
  };

  startButton.addEventListener("click", startMatch);
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  window.addEventListener("pagehide", onPageHide);
  document.addEventListener("visibilitychange", onVisibilityChange);
  canvas.addEventListener("pointerdown", onPointerDown);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerEnd);
  window.addEventListener("pointercancel", onPointerEnd);
  canvas.addEventListener("lostpointercapture", releasePointer);
  window.addEventListener("resize", resize);
  window.addEventListener("orientationchange", resize);

  if (typeof ResizeObserver !== "undefined") {
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
  }

  showChrome();
  updateScores();
  resize();
  requestAnimationFrame(frame);
}
