import { createRace, type Race } from "./core/race";
import { createCourse } from "./core/course";
import { createBoat } from "./core/boat";
import type { BoatInput } from "./core/boat";
import type { RaceState } from "./core/race";
import { TUNING } from "./core/tuning";
import { createStage, type Stage } from "./view/stage";
import { publishState } from "../shared/state";

const FIXED_STEP = 1 / 60;
const MAX_FRAME_SECONDS = 0.1;
const MAX_STEPS = Math.round(MAX_FRAME_SECONDS / FIXED_STEP);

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
    // Fall through to a fresh seed.
  }
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

function menuState(): RaceState {
  return {
    me: createBoat(0, -4),
    rival: createBoat(TUNING.lead, 4),
    time: 0,
    over: null,
    barrels: [],
    warn: 0,
    rams: 0,
    rammed: 0,
    barrelHits: 0,
  };
}

let activeSetup = false;

export function setupRaceChase(): void {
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

  const gapEl = document.querySelector<HTMLElement>("#gap");
  const beachEl = document.querySelector<HTMLElement>("#beach");
  const windBar = document.querySelector<HTMLElement>("#wind");
  const windFill = document.querySelector<HTMLElement>("#wind-fill");
  const hintEl = document.querySelector<HTMLElement>("#hint");
  const resultEl = document.querySelector<HTMLElement>("#result");

  let race: Race | null = null;
  let stage: Stage | null = null;
  let menuCourse = createCourse(createSeed());
  let state: RaceState = menuState();
  let running = false;
  let accumulator = 0;
  let lastTime: number | null = null;

  // Keyboard state.
  const keysDown = new Set<string>();

  // Pointer state.
  let pointerId: number | null = null;
  let anchorX = 0;
  let anchorY = 0;
  let anchorBoatX = 0;
  let pointerBoost = false;
  let pointerTargetX: number | null = null;

  const releasePointerCapture = (): void => {
    const id = pointerId;
    if (id === null) {
      return;
    }
    try {
      if (canvas.hasPointerCapture(id)) {
        canvas.releasePointerCapture(id);
      }
    } catch {
      // Pointer capture may already be gone.
    }
  };

  const clearPointer = (): void => {
    releasePointerCapture();
    pointerId = null;
    pointerBoost = false;
    pointerTargetX = null;
  };

  const clearKeys = (): void => {
    keysDown.clear();
  };

  const releaseAllInputs = (): void => {
    clearKeys();
    clearPointer();
  };

  const keySteerTarget = (): number => {
    const left = keysDown.has("arrowleft") || keysDown.has("a");
    const right = keysDown.has("arrowright") || keysDown.has("d");
    const boatX = state.me.x;
    if (left && !right) {
      return boatX - 5;
    }
    if (right && !left) {
      return boatX + 5;
    }
    return boatX;
  };

  const keyBoost = (): boolean => keysDown.has(" ") || keysDown.has("shift");

  const currentInput = (): BoatInput => {
    const boost = keyBoost() || pointerBoost;
    if (pointerTargetX !== null) {
      // Pointer steering takes precedence when active; keyboard can still nudge
      // by being reflected through target. Use pointer target directly.
      return { x: pointerTargetX, boost };
    }
    return { x: keySteerTarget(), boost };
  };

  const setStartVisible = (visible: boolean): void => {
    startButton.hidden = !visible;
    if (hintEl) {
      hintEl.hidden = !visible;
    }
  };

  const ensureStage = (course: typeof menuCourse): void => {
    if (!stage) {
      stage = createStage(canvas, course);
    } else {
      stage.setCourse(course);
    }
  };

  const showResult = (): void => {
    if (!resultEl) {
      return;
    }
    if (!state.over) {
      resultEl.hidden = true;
      resultEl.textContent = "";
      return;
    }
    const gap = Math.abs(state.me.s - state.rival.s);
    const meters = Math.round(gap);
    const title = state.over === "won" ? "You won" : "You lost";
    resultEl.textContent = `${title} by ${meters} m. Rocks hit: ${state.me.hits}. Barrels hit: ${state.barrelHits}. Good bumps: ${state.rams}.`;
    resultEl.hidden = false;
  };

  const updateHud = (): void => {
    if (gapEl) {
      if (running) {
        if (state.warn > 0) {
          gapEl.textContent = "Barrel! Steer aside";
        } else {
          const diff = state.rival.s - state.me.s;
          const meters = Math.abs(Math.round(diff));
          if (state.rival.drafting) {
            gapEl.textContent = `Long John is in your wake, ${meters} m behind`;
          } else if (state.me.drafting) {
            gapEl.textContent = `In his wake, ${meters} m behind`;
          } else if (diff >= 0) {
            gapEl.textContent = `Long John ${meters} m ahead`;
          } else {
            gapEl.textContent = `Long John ${meters} m behind`;
          }
        }
      } else if (state.over) {
        gapEl.textContent = "Race over";
      } else {
        gapEl.textContent = "Long John 8 m ahead";
      }
    }

    if (beachEl) {
      beachEl.hidden = state.over !== null;
      const left = Math.max(0, TUNING.length - state.me.s);
      const rounded = Math.round(left / 10) * 10;
      beachEl.textContent = `Beach ${rounded} m`;
    }

    if (windFill) {
      const ratio = clamp(state.me.wind / TUNING.wind, 0, 1);
      windFill.style.width = `${(ratio * 100).toFixed(1)}%`;
    }
    if (windBar) {
      windBar.classList.toggle("locked", state.me.locked);
      windBar.classList.toggle("wake", state.me.drafting);
      windBar.setAttribute("aria-valuenow", String(Math.round(state.me.wind)));
      windBar.setAttribute(
        "aria-label",
        state.me.locked ? "Wind locked" : "Wind",
      );
    }
  };

  const publish = (): void => {
    const phase = !running ? (state.over ? "game-over" : "menu") : "playing";
    publishState({
      gameId: "race-chase",
      phase,
      score: 0,
      meS: state.me.s,
      meX: state.me.x,
      rivalS: state.rival.s,
      rivalX: state.rival.x,
      wind: state.me.wind,
      boosting: state.me.boosting,
      hits: state.me.hits,
      drafting: state.me.drafting,
      barrels: state.barrels.length,
      warn: state.warn,
      rams: state.rams,
      barrelHits: state.barrelHits,
      over: state.over,
    });
  };

  const resize = (): void => {
    if (!stage) {
      return;
    }
    const width = canvas.clientWidth || window.innerWidth || 640;
    const height = canvas.clientHeight || window.innerHeight || 360;
    const pixelRatio =
      typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
    stage.resize(width, height, pixelRatio);
  };

  const beginRace = (): void => {
    const seed = createSeed();
    race = createRace(seed);
    state = race.state;

    // Dispose and recreate stage for the new race.
    ensureStage(race.course);

    running = true;
    accumulator = 0;
    lastTime = null;
    releaseAllInputs();
    setStartVisible(false);
    if (resultEl) {
      resultEl.hidden = true;
      resultEl.textContent = "";
    }
    resize();
    updateHud();
    publish();
  };

  const endRace = (): void => {
    running = false;
    accumulator = 0;
    lastTime = null;
    releaseAllInputs();
    setStartVisible(true);
    showResult();
    updateHud();
    publish();
  };

  const stepFrame = (dt: number): void => {
    if (!running || !race) {
      return;
    }
    accumulator += dt;
    let steps = 0;
    while (accumulator >= FIXED_STEP && steps < MAX_STEPS) {
      race.step(FIXED_STEP, currentInput());
      accumulator -= FIXED_STEP;
      steps += 1;
      if (state.over !== null) {
        endRace();
        return;
      }
    }
    if (steps >= MAX_STEPS) {
      accumulator = 0;
    }
  };

  const renderNow = (): void => {
    if (!stage) {
      return;
    }
    stage.render(state);
  };

  const frame = (time: number): void => {
    requestAnimationFrame(frame);

    if (lastTime === null) {
      lastTime = time;
    }
    const dt = Math.min(
      Math.max((time - lastTime) / 1000, 0),
      MAX_FRAME_SECONDS,
    );
    lastTime = time;

    if (!document.hidden) {
      stepFrame(dt);
    }

    updateHud();
    renderNow();
    publish();
  };

  // --- Input ---

  const isSteerKey = (key: string): boolean =>
    key === "arrowleft" || key === "arrowright" || key === "a" || key === "d";

  const isBoostKey = (key: string): boolean =>
    key === " " || key === "shift" || key === "spacebar";

  const normalizeKey = (key: string): string => {
    const lower = key.length === 1 ? key.toLowerCase() : key.toLowerCase();
    return lower === "spacebar" ? " " : lower;
  };

  const isGameKey = (key: string): boolean =>
    isSteerKey(key) || isBoostKey(key);

  const onKeyDown = (event: KeyboardEvent): void => {
    const key = normalizeKey(event.key);
    if (!isGameKey(key)) {
      return;
    }

    const target = event.target;
    if (
      target instanceof HTMLElement &&
      target.closest("button, a, input, select, textarea")
    ) {
      // Let buttons/links handle their own keys (e.g. Space activates #start).
      return;
    }

    if (key === " " || key === "arrowleft" || key === "arrowright") {
      event.preventDefault();
    }
    keysDown.add(key);
  };

  const onKeyUp = (event: KeyboardEvent): void => {
    const key = normalizeKey(event.key);
    if (!isGameKey(key)) {
      return;
    }
    if (key === " " || key === "arrowleft" || key === "arrowright") {
      event.preventDefault();
    }
    keysDown.delete(key);
  };

  const applyPointer = (clientX: number, clientY: number): void => {
    const dx = clientX - anchorX;
    const dy = clientY - anchorY;

    if (Math.abs(dx) >= 2) {
      pointerTargetX = anchorBoatX + dx * 0.19;
    } else {
      pointerTargetX = anchorBoatX;
    }

    // Boost latch: on at 60px up, stays on until back within 30px.
    if (dy <= -60) {
      pointerBoost = true;
    } else if (dy > -30) {
      pointerBoost = false;
    }
  };

  const onPointerDown = (event: PointerEvent): void => {
    if (pointerId !== null) {
      return;
    }
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }
    if (!running) {
      return;
    }
    pointerId = event.pointerId;
    anchorX = event.clientX;
    anchorY = event.clientY;
    anchorBoatX = state.me.x;
    pointerTargetX = anchorBoatX;
    pointerBoost = false;
    try {
      canvas.setPointerCapture(event.pointerId);
    } catch {
      // Optional.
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
    // Letting go ends the boost and keeps the boat on the x it has.
    // Keep pointerTargetX as-is? "keeps the boat on the x it has" - the
    // boat's current x is already where it is; we just stop steering input.
    clearPointer();
  };

  const onLostPointerCapture = (): void => {
    if (pointerId !== null) {
      clearPointer();
    }
  };

  const onVisibilityChange = (): void => {
    if (document.hidden) {
      // When the page is hidden everything is released and the race waits.
      releaseAllInputs();
      accumulator = 0;
      lastTime = null;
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

  startButton.addEventListener("click", () => {
    beginRace();
  });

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

  // Menu: a course is already drawn and meS is 0.
  ensureStage(menuCourse);
  resize();
  updateHud();
  showResult();
  publish();
  requestAnimationFrame(frame);
}
