import { createRace, type Race } from "./core/race";
import { createCourse } from "./core/course";
import { createBoat } from "./core/boat";
import type { BoatInput } from "./core/boat";
import type { RaceState } from "./core/race";
import { TUNING } from "./core/tuning";
import { createStage, type Stage } from "./view/stage";
import { publishState } from "../shared/state";
import { keepChoice, savedChoice, savedText } from "../shared/saved";
import { nextTip, readTips, TIPS, writeTips, type Tip } from "./tips";
import { setupMenu } from "../shared/menu";
import { createSound } from "../shared/sound";
import { bestTime, keepTime, timeWords } from "./record";

const SOUND_KEY = "pa-race-chase-sound";
const TIPS_KEY = "pa-race-tips";
const SOUNDS: Readonly<Record<string, string>> = {
  gust: "/sounds/race-to-treasure-island/gust.mp3",
  hull: "/sounds/cannonball-clash/hull.mp3",
  rail: "/sounds/cannonball-clash/rail.mp3",
  point: "/sounds/cannonball-clash/point.mp3",
  bonus: "/sounds/cannonball-clash/bonus.mp3",
  won: "/sounds/cannonball-clash/won.mp3",
  lost: "/sounds/cannonball-clash/lost.mp3",
};

const FIXED_STEP = 1 / 60;
const TIP_SECONDS = 2.5;
const TIP_KNOWN_AFTER = 1.2;
const TIP_START_DELAY = 3;
const MAX_FRAME_SECONDS = 0.1;
const MAX_STEPS = Math.round(MAX_FRAME_SECONDS / FIXED_STEP);
const LEVEL_CHOICES = ["1", "2", "3", "4", "5", "6"] as const;
type Level = (typeof LEVEL_CHOICES)[number];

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

function readLevel(): { level: number; fromAddress: boolean } {
  try {
    const params = new URLSearchParams(window.location.search);
    const raw = params.get("level");
    if (raw !== null && (LEVEL_CHOICES as readonly string[]).includes(raw)) {
      return { level: Number(raw), fromAddress: true };
    }
  } catch {
    // Fall through to saved/default level.
  }
  const saved = savedChoice("race-chase-level", LEVEL_CHOICES, "2");
  return { level: Number(saved), fromAddress: false };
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
  const windRow = document.querySelector<HTMLElement>(".wind-row");
  const windBar = document.querySelector<HTMLElement>("#wind");
  const windFill = document.querySelector<HTMLElement>("#wind-fill");
  const cardEl = document.querySelector<HTMLElement>("#card");
  const titleEl = document.querySelector<HTMLElement>("#title");
  const hintEl = document.querySelector<HTMLElement>("#hint");
  const resultEl = document.querySelector<HTMLElement>("#result");
  const levelEl = document.querySelector<HTMLElement>("#level");
  const bestEl = document.querySelector<HTMLElement>("#best");
  const momentEl = document.querySelector<HTMLElement>("#moment");
  const hudEl = document.querySelector<HTMLElement>(".hud");
  const no3dEl = document.querySelector<HTMLElement>("#no-3d");
  const backEl = document.querySelector<HTMLElement>("#back");
  const pauseEl = document.querySelector<HTMLElement>("#pause");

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

  const levelState = readLevel();
  let level = levelState.level;
  const levelFromAddress = levelState.fromAddress;

  let race: Race | null = null;
  let stage: Stage | null = null;
  let menuCourse = createCourse(createSeed());
  let state: RaceState = menuState();
  let running = false;
  let paused = false;
  let accumulator = 0;
  let lastTime: number | null = null;

  const knownTips = readTips(savedText(TIPS_KEY, /^[a-z,]{1,40}$/));
  let momentLeft = 0;
  let activeTip: Tip | null = null;
  let tipRest = 0;
  let restAfterTip = false;
  let prevRams = 0;
  let prevRammed = 0;
  let prevHits = 0;
  let prevBarrelHits = 0;
  let prevFast = 0;
  let prevLocked = false;
  let prevInGust = false;
  let prevWarn = false;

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
    if (hintEl && visible && !state.over) {
      hintEl.hidden = false;
    }
  };

  const showLevel = (): void => {
    if (levelEl) {
      levelEl.textContent = `${state.over ? "Next: " : ""}Long John, level ${level} of 6`;
    }
    if (bestEl) {
      const best = bestTime(level);
      if (best === null) {
        bestEl.hidden = true;
        bestEl.textContent = "";
      } else {
        bestEl.hidden = false;
        bestEl.textContent = `Your best on level ${level}: ${timeWords(best)}`;
      }
    }
  };

  const hideMoment = (): void => {
    momentLeft = 0;
    activeTip = null;
    restAfterTip = false;
    if (momentEl) {
      momentEl.hidden = true;
      momentEl.textContent = "";
      momentEl.removeAttribute("data-kind");
    }
  };

  const showMoment = (
    text: string,
    kind: "good" | "bad",
    seconds = 1.4,
  ): void => {
    if (!momentEl) {
      return;
    }
    momentEl.textContent = text;
    momentEl.dataset.kind = kind;
    momentEl.hidden = false;
    momentLeft = seconds;
  };

  const isInGust = (): boolean => {
    if (!race) {
      return false;
    }
    const me = state.me;
    return race.course.gusts.some(
      (gust) =>
        me.s >= gust.from &&
        me.s <= gust.to &&
        Math.abs(me.x - gust.x) <= gust.width / 2,
    );
  };

  const snapshotMomentState = (): void => {
    prevRams = state.rams;
    prevRammed = state.rammed;
    prevHits = state.me.hits;
    prevBarrelHits = state.barrelHits;
    prevFast = state.me.fast;
    prevLocked = state.me.locked;
    prevInGust = isInGust();
    prevWarn = state.warn > 0;
  };

  const playMoments = (): void => {
    if (state.rams > prevRams || state.rammed > prevRammed) {
      sound.play("hull", { volume: 0.8 });
    }
    if (state.me.hits > prevHits || state.barrelHits > prevBarrelHits) {
      sound.play("rail", { volume: 0.8 });
    }
    if (state.me.fast > prevFast) {
      sound.play("bonus", { volume: 0.6 });
    }
    if (state.warn > 0 && !prevWarn) {
      sound.play("point", { volume: 0.5 });
    }
    if (isInGust() && !prevInGust) {
      sound.play("gust", { volume: 0.35 });
    }
  };

  const ensureStage = (course: typeof menuCourse): void => {
    if (!stage) {
      stage = createStage(canvas, course);
      if (!stage.works) {
        if (no3dEl) {
          no3dEl.hidden = false;
        }
        if (cardEl) {
          cardEl.hidden = true;
        }
      }
    } else {
      stage.setCourse(course);
    }
  };

  const showResult = (levelNote: string, timePrefix = ""): void => {
    if (!resultEl) {
      return;
    }
    if (!state.over) {
      resultEl.hidden = true;
      resultEl.textContent = "";
      if (titleEl) {
        titleEl.textContent = "Race to Treasure Island";
      }
      if (startButton) {
        startButton.textContent = "Race";
      }
      return;
    }
    const gap = Math.abs(state.me.s - state.rival.s);
    const meters = Math.round(gap);
    const title = state.over === "won" ? "You won" : "You lost";
    if (titleEl) {
      titleEl.textContent = `${title} by ${meters} m`;
    }
    if (startButton) {
      startButton.textContent = "Next race";
    }
    const suffix = levelNote ? ` ${levelNote}` : "";
    resultEl.textContent = `${timePrefix}Rocks hit: ${state.me.hits}. Barrels hit: ${state.barrelHits}. Good bumps: ${state.rams}.${suffix}`;
    resultEl.hidden = false;
  };

  const updateHud = (): void => {
    if (gapEl) {
      gapEl.classList.toggle("alarm", running && state.warn > 0);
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
    if (windRow) {
      windRow.hidden = state.over !== null;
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
    const phase = !running
      ? state.over
        ? "game-over"
        : "menu"
      : paused
        ? "paused"
        : "playing";
    if (backEl) {
      backEl.hidden = running;
    }
    if (pauseEl) {
      pauseEl.hidden = !(running && !paused);
    }
    if (hudEl) {
      hudEl.hidden = !running;
    }
    publishState({
      gameId: "race-to-treasure-island",
      phase,
      score: 0,
      time: state.time,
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
      rammed: state.rammed,
      fast: state.me.fast,
      gust: isInGust(),
      barrelHits: state.barrelHits,
      over: state.over,
      level,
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

  let menuApi: { open(): void; close(): void } = {
    open(): void {},
    close(): void {},
  };

  const pauseRace = (): void => {
    if (!running || paused) {
      return;
    }
    paused = true;
    sound.hush();
    sound.setSea(false);
    releaseAllInputs();
    lastTime = null;
    accumulator = 0;
    menuApi.open();
    publish();
  };

  const resumeRace = (): void => {
    sound.unlock();
    if (!paused) {
      return;
    }
    paused = false;
    sound.setSea(true);
    releaseAllInputs();
    lastTime = null;
    accumulator = 0;
    menuApi.close();
    publish();
  };

  const restartRace = (): void => {
    sound.hush();
    sound.setSea(false);
    paused = false;
    running = false;
    race = null;
    menuApi.close();
    menuCourse = createCourse(createSeed());
    state = menuState();
    ensureStage(menuCourse);
    hideMoment();
    if (cardEl) {
      cardEl.hidden = false;
    }
    showLevel();
    showResult("");
    setStartVisible(true);
    updateHud();
    publish();
  };

  menuApi = setupMenu({
    pause: pauseRace,
    resume: resumeRace,
    restart: restartRace,
  });

  const beginRace = (): void => {
    if (stage && !stage.works) {
      return;
    }
    sound.unlock();
    sound.hush();
    sound.setSea(true);
    const seed = createSeed();
    race = createRace(seed, level);
    state = race.state;

    // Dispose and recreate stage for the new race.
    ensureStage(race.course);

    running = true;
    paused = false;
    accumulator = 0;
    lastTime = null;
    releaseAllInputs();
    setStartVisible(false);
    if (cardEl) {
      cardEl.hidden = true;
    }
    if (resultEl) {
      resultEl.hidden = true;
      resultEl.textContent = "";
    }
    hideMoment();
    snapshotMomentState();
    resize();
    updateHud();
    publish();
  };

  const endRace = (): void => {
    sound.setSea(false);
    if (state.over === "won") {
      sound.play("won", { after: 0.4, vary: false, volume: 0.7 });
    } else if (state.over === "lost") {
      sound.play("lost", { after: 0.4, vary: false, volume: 0.7 });
    }
    running = false;
    accumulator = 0;
    lastTime = null;
    releaseAllInputs();

    let timePrefix = "";
    let levelNote = "";
    if (state.over === "won") {
      const tenths = Math.round(state.time * 10);
      const isNewBest = keepTime(level, tenths);
      timePrefix = `Your time: ${timeWords(tenths)}.${isNewBest ? " A new best!" : ""} `;
      const next = Math.min(6, level + 1);
      if (next > level) {
        level = next;
        levelNote = "He sails better next time.";
      }
    } else if (state.over === "lost") {
      const next = Math.max(1, level - 1);
      if (next < level) {
        level = next;
        levelNote = "He goes easier next time.";
      }
    }
    if (state.over && !levelFromAddress) {
      keepChoice("race-chase-level", String(level) as Level);
    }
    showLevel();
    hideMoment();

    if (cardEl) {
      cardEl.hidden = false;
    }
    if (hintEl) {
      hintEl.hidden = true;
    }
    setStartVisible(true);
    showResult(levelNote, timePrefix);
    updateHud();
    publish();
  };

  const stepFrame = (dt: number): void => {
    if (paused || !running || !race) {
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

  const checkMoments = (dt: number): void => {
    if (paused || !running || !race) {
      return;
    }
    playMoments();
    if (tipRest > 0) {
      tipRest = Math.max(0, tipRest - dt);
    }

    const inGust = isInGust();
    const ramsRose = state.rams > prevRams;
    const rammedRose = state.rammed > prevRammed;
    const hitsRose = state.me.hits > prevHits;
    const barrelHitsRose = state.barrelHits > prevBarrelHits;

    if (momentLeft > 0) {
      momentLeft = Math.max(0, momentLeft - dt);
      if (momentLeft === 0) {
        const doneTip = activeTip;
        const rest = doneTip !== null || restAfterTip;
        restAfterTip = false;
        hideMoment();
        if (doneTip !== null) {
          knownTips.add(doneTip);
          keepChoice(TIPS_KEY, writeTips(knownTips));
        }
        if (rest) {
          tipRest = 2;
        }
      } else if (
        activeTip !== null &&
        (rammedRose || hitsRose || barrelHitsRose)
      ) {
        const elapsed = TIP_SECONDS - momentLeft;
        if (elapsed >= TIP_KNOWN_AFTER) {
          knownTips.add(activeTip);
          keepChoice(TIPS_KEY, writeTips(knownTips));
        }
        activeTip = null;
        restAfterTip = true;
        if (rammedRose) {
          showMoment("He bumped you! Wind lost", "bad");
        } else if (hitsRose) {
          showMoment("Rocks! Wind lost", "bad");
        } else {
          showMoment("Barrel! Wind lost", "bad");
        }
      }
      // Still update previous snapshot so we don't re-trigger after it hides.
      snapshotMomentState();
      return;
    }

    const fastRose = state.me.fast > prevFast;
    const enteredGust = inGust && !prevInGust;

    if (ramsRose) {
      showMoment("Good bump! He loses wind", "good");
    } else if (rammedRose) {
      showMoment("He bumped you! Wind lost", "bad");
    } else if (hitsRose) {
      showMoment("Rocks! Wind lost", "bad");
    } else if (barrelHitsRose) {
      showMoment("Barrel! Wind lost", "bad");
    } else if (fastRose) {
      showMoment("Gold gate! Extra speed", "good");
    } else if (state.me.locked && !prevLocked && knownTips.has("mark")) {
      showMoment("Out of wind! Wait for the mark", "bad");
    } else if (enteredGust && knownTips.has("gust")) {
      showMoment("Gust! Full sail costs half", "good");
    }

    if (
      momentLeft === 0 &&
      tipRest === 0 &&
      state.time >= TIP_START_DELAY &&
      !restAfterTip
    ) {
      const gate = race.course.gates.find((g) => g.at > state.me.s);
      const tip = nextTip(
        {
          goldAhead: gate ? gate.at - state.me.s : null,
          drafting: state.me.drafting,
          beside:
            Math.abs(state.me.s - state.rival.s) < 5 &&
            Math.abs(state.me.x - state.rival.x) < 6,
          inGust,
          locked: state.me.locked,
        },
        knownTips,
      );
      if (tip !== null) {
        activeTip = tip;
        showMoment(TIPS[tip], tip === "mark" ? "bad" : "good", TIP_SECONDS);
      }
    }

    snapshotMomentState();
  };

  const renderNow = (): void => {
    if (!stage) {
      return;
    }
    stage.render(state, paused);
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
      checkMoments(dt);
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
    if (event.key === "Escape") {
      if (running && !event.repeat) {
        event.preventDefault();
        if (paused) {
          resumeRace();
        } else {
          pauseRace();
        }
      }
      return;
    }

    const target = event.target;
    if (event.key === "Enter") {
      if (
        !running &&
        !(target instanceof HTMLElement && target.closest("button, a"))
      ) {
        event.preventDefault();
        beginRace();
      }
      return;
    }

    if (paused) {
      return;
    }

    const key = normalizeKey(event.key);
    if (!isGameKey(key)) {
      return;
    }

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
    keysDown.delete(key);
    if (!isGameKey(key)) {
      return;
    }
    if (paused) {
      return;
    }
    if (key === " " || key === "arrowleft" || key === "arrowright") {
      event.preventDefault();
    }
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
    if (!running || paused) {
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
      if (running && !paused) {
        pauseRace();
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
  showLevel();
  resize();
  updateHud();
  showResult("");
  publish();
  requestAnimationFrame(frame);
}
