import * as THREE from "three";
import { bend, type Course, type Gate } from "../core/course";
import type { RaceState } from "../core/race";
import { TUNING } from "../core/tuning";
import { chaseCamera } from "./camera";
import { createSea } from "./sea";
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

const MARK = 0xffffff;
const ROCK = 0x3c4246;
const FAST_POST = 0xd9a23a;
const CLEAN_POST = 0xf4f1e6;
const GUST = 0xe8eef0;
const PLAYER = 0xf2efe6;
const RIVAL = 0xa8432a;
const BEACH = 0xcdbb8f;
const HILL = 0x59664c;
const WAKE = 0xb9c6cb;
const BARREL = 0x6b4a2b;

const DEG = Math.PI / 180;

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

type BoatRig = {
  group: THREE.Group;
  sail: THREE.Mesh;
};

function createBoatRig(
  scene: THREE.Scene,
  tracked: Tracked,
  color: number,
): BoatRig {
  const group = new THREE.Group();

  const hull = trackBox(tracked, 2.4, 1.6, 5.5, color);
  hull.position.set(0, 0.8, 0);
  group.add(hull);

  // Mast: thin box standing on the hull.
  const mast = trackBox(tracked, 0.18, 3.2, 0.18, color);
  mast.position.set(0, 1.6 + 1.6, -0.2);
  group.add(mast);

  // Sail: small flat panel, pivoted near the mast top.
  const sail = trackBox(tracked, 1.8, 1.4, 0.08, color);
  // Position sail so its top edge is near mast top; pivot via group-like offset.
  // We'll position by center and rotate around z at its base.
  sail.position.set(0, 1.6 + 2.6, -0.2);
  group.add(sail);

  scene.add(group);
  return { group, sail };
}

function placeBoat(
  rig: BoatRig,
  x: number,
  s: number,
  meS: number,
  vx: number,
): void {
  rig.group.position.set(x, 0, -(s - meS));
  // Lean sail to the side the boat steers to (vx), at most 20 degrees.
  const lean = Math.max(-20, Math.min(20, (vx / TUNING.side) * 20));
  // Rotate around Z so the sail tilts sideways; also a slight yaw keeps it readable.
  rig.sail.rotation.z = -lean * DEG;
  rig.sail.rotation.x = 0;
}

function gateSegments(gate: Gate): Array<{ x: number; width: number }> {
  const halfFast = TUNING.gapFast / 2;
  const halfClean = TUNING.gapClean / 2;
  const gaps = [
    { left: gate.fast - halfFast, right: gate.fast + halfFast },
    { left: gate.clean - halfClean, right: gate.clean + halfClean },
  ].sort((a, b) => a.left - b.left);

  const segments: Array<{ x: number; width: number }> = [];
  let cursor = -TUNING.half;
  for (const gap of gaps) {
    const left = Math.max(-TUNING.half, gap.left);
    const right = Math.min(TUNING.half, gap.right);
    if (left > cursor) {
      const width = left - cursor;
      segments.push({ x: cursor + width / 2, width });
    }
    if (right > cursor) {
      cursor = right;
    }
  }
  if (cursor < TUNING.half) {
    const width = TUNING.half - cursor;
    segments.push({ x: cursor + width / 2, width });
  }
  return segments;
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

  const courseGroup = new THREE.Group();
  scene.add(courseGroup);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 1200);
  let width = 1;
  let height = 1;

  // Course content (water, marks, gates, gusts, finish): rebuilt and disposed
  // for every new race. Boat rigs live below and are only repositioned.
  const courseMeshes: THREE.Mesh[] = [];

  const playerRig = createBoatRig(scene, tracked, PLAYER);
  const rivalRig = createBoatRig(scene, tracked, RIVAL);

  // Wake behind Long John, moved every render.
  const wakeMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < 4; i += 1) {
    const wake = trackPlane(tracked, TUNING.draftSide * 2, 3.6, WAKE);
    wake.position.y = 0.9;
    scene.add(wake);
    wakeMeshes.push(wake);
  }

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

    // Edge marks: low white marks (1 x 1.5 x 6) along both edges, x = -22 and
    // 22, every 20 m.
    for (let d = 0; d <= course.length; d += 20) {
      for (const edgeX of [-TUNING.half, TUNING.half]) {
        add(makeBox(tracked, 1, 1.5, 6, MARK, edgeX, 0.75, -d));
      }
    }

    // Gusts: pale strips flat on the water, in 10 m pieces so they follow the bend.
    for (const gust of course.gusts) {
      for (let mid = gust.from + 5; mid < gust.to; mid += 10) {
        const strip = trackPlane(tracked, gust.width, 10, GUST);
        strip.position.set(gust.x, 0.9, -mid);
        add(strip);
      }
    }

    // Gates: rocks, posts and the gold approach strip.
    for (const gate of course.gates) {
      addGate(tracked, gate, add);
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
  }

  function addGate(
    tracked: Tracked,
    gate: Gate,
    add: (mesh: THREE.Mesh) => void,
  ): void {
    const z = -gate.at;

    // Rocks: 5 high and 3 deep, fill the whole channel from -22 to 22 except
    // the two gaps.
    for (const seg of gateSegments(gate)) {
      add(makeBox(tracked, seg.width, 5, 3, ROCK, seg.x, 2.5, z));
    }

    // Posts at both sides of each gap. 0.8 thick and 9 high.
    const postOffsets = (center: number, gap: number): [number, number] => [
      center - gap / 2 - 0.4,
      center + gap / 2 + 0.4,
    ];

    for (const px of postOffsets(gate.fast, TUNING.gapFast)) {
      add(makeBox(tracked, 0.8, 9, 0.8, FAST_POST, px, 4.5, z));
    }
    for (const px of postOffsets(gate.clean, TUNING.gapClean)) {
      add(makeBox(tracked, 0.8, 9, 0.8, CLEAN_POST, px, 4.5, z));
    }

    // Gold strip as wide as the fast gap on the water for the 30 m before it,
    // in three 10 m pieces so it follows the bend.
    for (const back of [25, 15, 5]) {
      const strip = trackPlane(tracked, TUNING.gapFast, 10, FAST_POST);
      strip.position.set(gate.fast, 0.015, -(gate.at - back));
      add(strip);
    }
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

    placeBoat(playerRig, me.x, me.s, me.s, me.vx);
    placeBoat(rivalRig, rival.x + off(rival.s), rival.s, me.s, rival.vx);

    for (let i = 0; i < wakeMeshes.length; i += 1) {
      const s = rival.s - TUNING.hullLength / 2 - 2 - i * 4;
      wakeMeshes[i].position.set(rival.x + off(s), 0.9, -(s - me.s));
    }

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
    for (const mesh of courseMeshes) {
      removeCourseMesh(mesh);
    }
    courseMeshes.length = 0;
    sky.dispose();
    sea.dispose();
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
