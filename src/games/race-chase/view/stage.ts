import * as THREE from "three";
import { bend, type Course } from "../core/course";
import type { RaceState } from "../core/race";
import { TUNING } from "../core/tuning";
import { chaseCamera } from "./camera";
import { buildCourseMarks, type CourseMarks } from "./gates";
import { createSea } from "./sea";
import { createShips } from "./ships";
import { createSky } from "./sky";

export interface Stage {
  readonly works: boolean;
  render(state: RaceState): void;
  resize(width: number, height: number, pixelRatio: number): void;
  // Draw a new course (for example when a new race begins). Everything drawn
  // for the previous course is removed and disposed; the renderer itself is
  // kept alive so the canvas keeps rendering across races.
  setCourse(course: Course): void;
  dispose(): void;
}

const BEACH = 0xcdbb8f;
const HILL = 0x59664c;
const BARREL = 0x6b4a2b;

function disposeMaterial(material: THREE.Material | THREE.Material[]): void {
  if (Array.isArray(material)) {
    for (const m of material) {
      m.dispose();
    }
  } else {
    material.dispose();
  }
}

type Tracked = {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
};

function trackBox(
  tracked: Tracked,
  w: number,
  h: number,
  d: number,
  color: number,
): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(w, h, d);
  const material = new THREE.MeshBasicMaterial({ color });
  tracked.geometries.push(geometry);
  tracked.materials.push(material);
  return new THREE.Mesh(geometry, material);
}

function trackPlane(
  tracked: Tracked,
  w: number,
  d: number,
  color: number,
): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(w, d);
  const material = new THREE.MeshBasicMaterial({ color });
  tracked.geometries.push(geometry);
  tracked.materials.push(material);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.x = -Math.PI / 2;
  return mesh;
}

function makeBox(
  tracked: Tracked,
  w: number,
  h: number,
  d: number,
  color: number,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const mesh = trackBox(tracked, w, h, d, color);
  mesh.position.set(x, y, z);
  return mesh;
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

  // Render colours as written (sRGB output).
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;

  const tracked: Tracked = { geometries: [], materials: [] };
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

  const courseGroup = new THREE.Group();
  scene.add(courseGroup);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1200);
  let width = 1;
  let height = 1;

  // Course content (marks, finish, island): rebuilt and disposed for every
  // new race. Boat rigs live below and are only repositioned.
  const courseMeshes: THREE.Mesh[] = [];
  let marks: CourseMarks | null = null;

  // Barrels Long John drops, moved every render.
  const barrelMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < TUNING.barrelMax; i += 1) {
    const barrel = trackBox(tracked, TUNING.barrelWidth, 1.6, 2, BARREL);
    barrel.position.y = 0.8;
    scene.add(barrel);
    barrelMeshes.push(barrel);
  }

  // Warning above Long John's mast while he is about to drop a barrel.
  const warning = trackBox(tracked, 2.2, 2, 2, BARREL);
  warning.position.y = 6.6;
  scene.add(warning);

  let disposed = false;
  let lastTime: number | null = null;

  function removeCourseMesh(mesh: THREE.Mesh): void {
    mesh.removeFromParent();
    const g = tracked.geometries.indexOf(mesh.geometry);
    if (g >= 0) {
      tracked.geometries.splice(g, 1);
    }
    const m = tracked.materials.indexOf(mesh.material as THREE.Material);
    if (m >= 0) {
      tracked.materials.splice(m, 1);
    }
    mesh.geometry.dispose();
    disposeMaterial(mesh.material);
  }

  function buildCourse(course: Course): void {
    if (marks) {
      for (const mesh of marks.meshes) {
        mesh.removeFromParent();
      }
      marks.dispose();
      marks = null;
    }
    for (const mesh of courseMeshes) {
      removeCourseMesh(mesh);
    }
    courseMeshes.length = 0;

    const add = (mesh: THREE.Mesh, toScene = false): void => {
      (toScene ? scene : courseGroup).add(mesh);
      if (!toScene) {
        mesh.userData = { s: -mesh.position.z, x: mesh.position.x };
      }
      courseMeshes.push(mesh);
    };

    // Gates, approach markers and edge marks (made by gates.ts).
    marks = buildCourseMarks(course);
    for (const mesh of marks.meshes) {
      courseGroup.add(mesh);
    }

    // Finish line: a white line across the finish.
    {
      const finish = trackPlane(tracked, TUNING.half * 2, 3, 0xffffff);
      finish.position.set(0, 0.02, -course.length);
      add(finish);
    }

    // Island behind the finish: beach and hills.
    add(makeBox(tracked, 90, 1.2, 40, BEACH, 0, 0.6, -(course.length + 34)));
    add(makeBox(tracked, 60, 26, 30, HILL, -14, 13, -(course.length + 70)));
    add(makeBox(tracked, 34, 42, 24, HILL, 12, 21, -(course.length + 84)));

    sea.setCourse(course);
  }

  function setCourse(nextCourse: Course): void {
    if (disposed) {
      return;
    }
    buildCourse(nextCourse);
  }

  function render(state: RaceState): void {
    if (disposed) {
      return;
    }
    const me = state.me;
    const rival = state.rival;
    const slope = (bend(me.s + 1) - bend(me.s - 1)) / 2;
    const off = (s: number): number =>
      bend(s) - bend(me.s) - slope * (s - me.s);

    const storm = smoothstep01(me.s / TUNING.length);
    const time = performance.now() / 1000;
    const dt = lastTime === null ? 0 : time - lastTime;
    lastTime = time;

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

    ships.update(state, rival.x + off(rival.s), time, dt);

    for (let i = 0; i < barrelMeshes.length; i += 1) {
      const barrel = state.barrels[i];
      const mesh = barrelMeshes[i];
      if (!barrel) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      mesh.position.set(barrel.x + off(barrel.s), 0.8, -(barrel.s - me.s));
    }

    warning.position.set(rival.x + off(rival.s), 6.6, -(rival.s - me.s));
    warning.visible = state.warn > 0;

    const spec = chaseCamera(width, height, me.x);
    camera.fov = spec.fov;
    camera.aspect = width / height;
    camera.near = 0.1;
    camera.far = 1200;
    camera.position.set(spec.position[0], spec.position[1], spec.position[2]);
    camera.lookAt(spec.target[0], spec.target[1], spec.target[2]);
    camera.updateProjectionMatrix();

    sky.place(camera);
    sky.update(time, storm, slope);
    sea.update(state, time, storm);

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
    for (const mesh of courseMeshes) {
      removeCourseMesh(mesh);
    }
    courseMeshes.length = 0;
    sky.dispose();
    sea.dispose();
    ships.dispose();
    for (const geometry of tracked.geometries) {
      geometry.dispose();
    }
    for (const material of tracked.materials) {
      disposeMaterial(material);
    }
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
