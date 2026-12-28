import * as THREE from "three";

export interface Storm {
  update(time: number, dt: number): void;
  readonly flash: number;
  dispose(): void;
}

const RAIN_COUNT = 420;
const RAIN_LENGTH = 0.42;
const RAIN_LEAN_PER_UNIT = 0.22;
const BOX_X = 24;
const BOX_Y = 13;
const BOX_Z = 24;
const Z_MAX = 10; // keep first 2 units before camera (camera z ~14) free
const Z_MIN = -BOX_Z / 2;

const LIGHTNING_COLOR = 0xdfe9ff;
const LIGHTNING_POS = new THREE.Vector3(-6, 12, -4);

function listenReducedMotion(onChange: (value: boolean) => void): () => void {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return (): void => {};
  }
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  const handler = (event: MediaQueryListEvent): void => {
    onChange(event.matches);
  };
  if (typeof query.addEventListener === "function") {
    query.addEventListener("change", handler);
    return (): void => {
      query.removeEventListener("change", handler);
    };
  }
  const legacy = query as MediaQueryList & {
    addListener?: (listener: (event: MediaQueryListEvent) => void) => void;
    removeListener?: (listener: (event: MediaQueryListEvent) => void) => void;
  };
  legacy.addListener?.(handler);
  return (): void => {
    legacy.removeListener?.(handler);
  };
}

function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return (): number => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function randomRange(rng: () => number, min: number, max: number): number {
  return min + (max - min) * rng();
}

export function createStorm(scene: THREE.Scene): Storm {
  const rng = makeRng(0x5a11e5ea);
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  let reducedMotion =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false;
  const stopMotionListen = listenReducedMotion((value) => {
    reducedMotion = value;
    applyMotionMode();
  });

  // Rain: 420 thin slanted lines, one buffer.
  const rainPositions = new Float32Array(RAIN_COUNT * 2 * 3);
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPositions, 3));
  geometries.push(rainGeo);
  const rainMat = new THREE.LineBasicMaterial({
    color: 0xa9bfd6,
    transparent: true,
    opacity: 0.2,
    toneMapped: false,
    depthWrite: false,
  });
  materials.push(rainMat);
  const rain = new THREE.LineSegments(rainGeo, rainMat);
  rain.frustumCulled = false;
  scene.add(rain);

  // Per-drop state.
  const dropX = new Float32Array(RAIN_COUNT);
  const dropY = new Float32Array(RAIN_COUNT);
  const dropZ = new Float32Array(RAIN_COUNT);
  const dropSpeed = new Float32Array(RAIN_COUNT);

  const lenY =
    RAIN_LENGTH / Math.sqrt(1 + RAIN_LEAN_PER_UNIT * RAIN_LEAN_PER_UNIT);
  const leanX = RAIN_LEAN_PER_UNIT * lenY; // left offset over full height

  function spawnDrop(i: number, randomY: boolean): void {
    dropX[i] = randomRange(rng, -BOX_X / 2, BOX_X / 2);
    dropY[i] = randomY ? randomRange(rng, 0, BOX_Y) : BOX_Y + rng() * 1.5;
    dropZ[i] = randomRange(rng, Z_MIN, Z_MAX);
    dropSpeed[i] = randomRange(rng, 11, 17);
  }

  for (let i = 0; i < RAIN_COUNT; i += 1) {
    spawnDrop(i, true);
  }

  function writeRain(): void {
    for (let i = 0; i < RAIN_COUNT; i += 1) {
      const base = i * 6;
      const x = dropX[i];
      const y = dropY[i];
      const z = dropZ[i];
      // Top is higher and leaned left.
      rainPositions[base] = x - leanX * 0.5;
      rainPositions[base + 1] = y + lenY * 0.5;
      rainPositions[base + 2] = z;
      rainPositions[base + 3] = x + leanX * 0.5;
      rainPositions[base + 4] = y - lenY * 0.5;
      rainPositions[base + 5] = z;
    }
    rainGeo.attributes.position.needsUpdate = true;
  }

  // Lightning light: always present, intensity animated.
  const light = new THREE.DirectionalLight(LIGHTNING_COLOR, 0);
  light.position.copy(LIGHTNING_POS);
  light.target.position.set(0, 0, -10);
  scene.add(light);
  scene.add(light.target);

  // Thin forked bolt above the horizon, away from the moon (moon is on right).
  const boltPoints: number[] = [];
  const boltX = -7.5;
  const boltTopY = 11.5;
  const boltTopZ = -55;
  // Main trunk downwards with small zigzags and one fork.
  const trunk: Array<[number, number, number]> = [
    [boltX, boltTopY, boltTopZ],
    [boltX + 0.35, boltTopY - 1.8, boltTopZ],
    [boltX - 0.15, boltTopY - 3.2, boltTopZ],
    [boltX + 0.45, boltTopY - 4.8, boltTopZ],
    [boltX + 0.1, boltTopY - 6.2, boltTopZ],
  ];
  for (let i = 0; i < trunk.length - 1; i += 1) {
    const a = trunk[i];
    const b = trunk[i + 1];
    boltPoints.push(a[0], a[1], a[2], b[0], b[1], b[2]);
  }
  // Fork from middle.
  const fork: Array<[number, number, number]> = [
    [boltX - 0.15, boltTopY - 3.2, boltTopZ],
    [boltX - 1.1, boltTopY - 4.4, boltTopZ],
    [boltX - 0.8, boltTopY - 5.6, boltTopZ],
  ];
  for (let i = 0; i < fork.length - 1; i += 1) {
    const a = fork[i];
    const b = fork[i + 1];
    boltPoints.push(a[0], a[1], a[2], b[0], b[1], b[2]);
  }

  const boltGeo = new THREE.BufferGeometry();
  boltGeo.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(boltPoints, 3),
  );
  geometries.push(boltGeo);
  const boltMat = new THREE.LineBasicMaterial({
    color: 0xf4f8ff,
    transparent: true,
    opacity: 0.9,
    toneMapped: false,
    depthWrite: false,
  });
  materials.push(boltMat);
  const bolt = new THREE.LineSegments(boltGeo, boltMat);
  bolt.frustumCulled = false;
  bolt.visible = false;
  scene.add(bolt);

  let flashValue = 0;
  let flashAge = 10;
  let elapsed = 0;
  let nextFlashAt = 7;
  let lastFlashAt = -100;
  let boltTimer = 0;

  function applyMotionMode(): void {
    rain.visible = !reducedMotion;
    if (reducedMotion) {
      flashValue = 0;
      flashAge = 10;
      light.intensity = 0;
      bolt.visible = false;
      boltTimer = 0;
      // Keep rain buffer in a valid state (not required, but harmless).
    } else {
      // Ensure rain positions are current when re-enabled.
      writeRain();
    }
  }

  function triggerFlash(): void {
    // Never two within 6 seconds.
    if (elapsed - lastFlashAt < 6) {
      nextFlashAt = lastFlashAt + 6 + randomRange(rng, 0, 2);
      return;
    }
    lastFlashAt = elapsed;
    flashAge = 0;
    flashValue = 1;
    light.intensity = 1.2;
    // In half of the flashes a bolt appears.
    if (rng() < 0.5) {
      bolt.visible = true;
      boltTimer = 0.15;
    } else {
      bolt.visible = false;
      boltTimer = 0;
    }
    nextFlashAt = elapsed + randomRange(rng, 9, 16);
    if (nextFlashAt < elapsed + 6) {
      nextFlashAt = elapsed + 6;
    }
  }

  applyMotionMode();
  writeRain();

  function update(_time: number, dt: number): void {
    const step = Number.isFinite(dt) ? Math.max(0, Math.min(0.1, dt)) : 0;

    if (reducedMotion) {
      // No rain, no lightning.
      flashValue = 0;
      light.intensity = 0;
      bolt.visible = false;
      boltTimer = 0;
      return;
    }

    elapsed += step;

    // Rain fall.
    for (let i = 0; i < RAIN_COUNT; i += 1) {
      dropY[i] -= dropSpeed[i] * step;
      if (dropY[i] < -0.6) {
        spawnDrop(i, false);
      }
      // Safety: keep out of the near-camera zone.
      if (dropZ[i] > Z_MAX) {
        dropZ[i] = Z_MAX - rng() * 2;
      }
    }
    writeRain();

    // Lightning schedule.
    if (elapsed >= nextFlashAt) {
      triggerFlash();
    }

    // Flash decay.
    flashAge += step;
    flashValue = Math.exp(-3.2 * flashAge);
    if (flashValue < 0.001) {
      flashValue = 0;
    }
    // Gentle: whole picture at most 50/255 brighter; light goes 0..1.2.
    light.intensity = flashValue * 1.2;

    // Bolt timer.
    if (boltTimer > 0) {
      boltTimer -= step;
      if (boltTimer <= 0) {
        boltTimer = 0;
        bolt.visible = false;
      }
    }
  }

  function dispose(): void {
    stopMotionListen();
    scene.remove(rain);
    scene.remove(light);
    scene.remove(light.target);
    scene.remove(bolt);
    for (const geometry of geometries) {
      geometry.dispose();
    }
    for (const material of materials) {
      material.dispose();
    }
  }

  return {
    update,
    get flash(): number {
      return flashValue;
    },
    dispose,
  };
}
