import * as THREE from "three";
import { bend, type Course } from "../core/course";
import type { RaceState } from "../core/race";
import { TUNING } from "../core/tuning";
import { chaseCamera } from "./camera";
import { createCasks } from "./casks";
import { createEffects } from "./effects";
import { buildCourseMarks, type CourseMarks } from "./gates";
import { buildIsland, type Island } from "./island";
import { createSea } from "./sea";
import { createShips } from "./ships";
import { createSky } from "./sky";

export interface Stage {
  readonly works: boolean;
  render(state: RaceState, still?: boolean): void;
  resize(width: number, height: number, pixelRatio: number): void;
  // Draw a new course (for example when a new race begins). Everything drawn
  // for the previous course is removed and disposed; the renderer itself is
  // kept alive so the canvas keeps rendering across races.
  setCourse(course: Course): void;
  dispose(): void;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function smoothstep01(value: number): number {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

export function createStage(canvas: HTMLCanvasElement, course: Course): Stage {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
    });
  } catch {
    // No WebGL available (for example, a headless test environment).
    return {
      works: false,
      render(): void {},
      resize(): void {},
      setCourse(): void {},
      dispose(): void {},
    };
  }

  const reducedMotion =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false;

  // Render colours as written (sRGB output).
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const scene = new THREE.Scene();
  const fog = new THREE.Fog(new THREE.Color(0.7, 0.69, 0.66), 90, 760);
  scene.fog = fog;
  scene.background = fog.color.clone();

  const ambient = new THREE.HemisphereLight(0xc9d2d8, 0x3a4a52, 1.9);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(0xffdcb0, 2.6);
  sun.position.set(-14, 26, 30);
  scene.add(sun);
  const sunTarget = new THREE.Object3D();
  sunTarget.position.set(0, 0, -40);
  scene.add(sunTarget);
  sun.target = sunTarget;

  const sea = createSea(scene);
  const sky = createSky(scene);
  const ships = createShips(scene);
  const casks = createCasks(scene);
  const effects = createEffects(scene);

  const courseGroup = new THREE.Group();
  scene.add(courseGroup);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1200);
  let width = 1;
  let height = 1;

  // Course content (marks, island): rebuilt and disposed for every race.
  // Boat rigs live below and are only repositioned.
  let marks: CourseMarks | null = null;
  let island: Island | null = null;

  let disposed = false;
  let lastTime: number | null = null;
  let rested = 0;

  function clearIsland(): void {
    if (island) {
      for (const mesh of island.meshes) {
        mesh.removeFromParent();
      }
      island.dispose();
      island = null;
    }
  }

  function buildCourse(course: Course): void {
    if (marks) {
      for (const mesh of marks.meshes) {
        mesh.removeFromParent();
      }
      marks.dispose();
      marks = null;
    }
    clearIsland();

    // Gates, approach markers and edge marks (made by gates.ts).
    marks = buildCourseMarks(course);
    for (const mesh of marks.meshes) {
      courseGroup.add(mesh);
    }

    // Island, beach, treasure chest, pier and finish line (made by island.ts).
    island = buildIsland(course);
    for (const mesh of island.meshes) {
      courseGroup.add(mesh);
    }

    sea.setCourse(course);
    effects.reset();
  }

  function setCourse(nextCourse: Course): void {
    if (disposed) {
      return;
    }
    buildCourse(nextCourse);
  }

  function render(state: RaceState, still = false): void {
    if (disposed) {
      return;
    }
    const me = state.me;
    const rival = state.rival;
    const slope = (bend(me.s + 1) - bend(me.s - 1)) / 2;
    const off = (s: number): number =>
      bend(s) - bend(me.s) - slope * (s - me.s);

    const storm = smoothstep01(me.s / TUNING.length);
    const now = performance.now() / 1000;
    const past = lastTime === null ? 0 : now - lastTime;
    lastTime = now;
    if (still) {
      rested += past;
    }
    const time = now - rested;
    const dt = still ? 0 : past;

    const hazeR = 0.7 + (0.36 - 0.7) * storm;
    const hazeG = 0.69 + (0.4 - 0.69) * storm;
    const hazeB = 0.66 + (0.43 - 0.66) * storm;
    fog.color.setRGB(hazeR, hazeG, hazeB);
    if (scene.background instanceof THREE.Color) {
      scene.background.setRGB(hazeR, hazeG, hazeB);
    }

    sun.intensity = 2.6 + (0.9 - 2.6) * storm;
    ambient.intensity = 1.9 + (1.2 - 1.9) * storm;

    courseGroup.position.z = 0;
    for (const child of courseGroup.children) {
      const place = child.userData as { s?: number; x?: number };
      if (typeof place.s !== "number" || typeof place.x !== "number") {
        continue;
      }
      const rel = place.s - me.s;
      child.position.x = place.x + off(place.s);
      child.position.z = -rel;
      child.visible = rel > -40 && rel < 760;
    }

    const rivalX = rival.x + off(rival.s);
    ships.update(state, rivalX, time, dt);
    casks.update(state, rivalX, time);
    effects.update(state, rivalX, dt);

    const spec = chaseCamera(width, height, me.x);
    camera.fov = spec.fov;
    camera.aspect = width / height;
    camera.near = 0.1;
    camera.far = 1200;
    camera.position.set(
      spec.position[0] + effects.shake.x,
      spec.position[1] + effects.shake.y,
      spec.position[2] + effects.shake.z,
    );
    camera.lookAt(spec.target[0], spec.target[1], spec.target[2]);
    camera.updateProjectionMatrix();

    sky.place(camera);
    sky.update(time, storm, slope);
    sea.update(state, time, storm);
    marks?.update(reducedMotion ? 0 : time);

    renderer.render(scene, camera);
  }

  function resize(w: number, h: number, pixelRatio: number): void {
    width = Math.max(1, Math.floor(w));
    height = Math.max(1, Math.floor(h));
    const dpr = Math.max(1, Math.min(2, pixelRatio || 1));
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
  }

  function dispose(): void {
    if (disposed) {
      return;
    }
    disposed = true;
    if (marks) {
      for (const mesh of marks.meshes) {
        mesh.removeFromParent();
      }
      marks.dispose();
      marks = null;
    }
    clearIsland();
    sky.dispose();
    sea.dispose();
    ships.dispose();
    casks.dispose();
    effects.dispose();
    renderer.dispose();
    try {
      renderer.forceContextLoss();
    } catch {
      // Ignore cleanup failures for an already-lost context.
    }
  }

  buildCourse(course);

  resize(
    canvas.clientWidth || canvas.width || 640,
    canvas.clientHeight || canvas.height || 360,
    typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1,
  );

  return { works: true, render, resize, setCourse, dispose };
}
