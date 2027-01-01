import * as THREE from "three";
import { MAX_STAGES } from "../core/constants";
import type { MatchEvent, MatchState } from "../core/match";
import type { PickupKind } from "../core/pickups";
import { cameraFor, toWorld, type Field } from "./camera";
import { createBoat } from "./boat";
import { createCliffs } from "./cliffs";
import { createDeck } from "./deck";
import { createEffects } from "./effects";
import { createEvening, eveningOf } from "./evening";
import { createFort } from "./fort";
import { createFortDetails } from "./fort-details";
import { createFortress } from "./fortress";
import { createPickups } from "./pickups";
import { createSea } from "./sea";
import { createShore } from "./shore";
import { createSky } from "./sky";

export interface Stage {
  readonly works: boolean;
  resize(width: number, height: number, pixelRatio: number): void;
  render(state: MatchState, field: Field, dt: number): void;
  on(events: readonly MatchEvent[], state: MatchState, field: Field): void;
  catch(kind: PickupKind): void;
  dispose(): void;
}

const TRAIL_COUNT = 8;
const TRAIL_MAX_LIFE = 0.28;

type TrailPoint = {
  mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  life: number;
  x: number;
  z: number;
};

export function createStage(canvas: HTMLCanvasElement): Stage {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
  } catch {
    return {
      works: false,
      resize(_width: number, _height: number, _pixelRatio: number): void {},
      render(_state: MatchState, _field: Field, _dt: number): void {},
      on(
        _events: readonly MatchEvent[],
        _state: MatchState,
        _field: Field,
      ): void {},
      catch(_kind: PickupKind): void {},
      dispose(): void {},
    };
  }

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();

  const trackGeometry = <T extends THREE.BufferGeometry>(geometry: T): T => {
    geometries.add(geometry);
    return geometry;
  };
  const trackMaterial = <T extends THREE.Material>(material: T): T => {
    materials.add(material);
    return material;
  };

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 200);
  let cameraAspect = 1;

  const motionQuery =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
  let reducedMotion = motionQuery ? motionQuery.matches : false;
  const onMotionChange = (event: MediaQueryListEvent): void => {
    reducedMotion = event.matches;
  };
  if (motionQuery) {
    if (typeof motionQuery.addEventListener === "function") {
      motionQuery.addEventListener("change", onMotionChange);
    } else if (typeof motionQuery.addListener === "function") {
      motionQuery.addListener(onMotionChange);
    }
  }

  const SUN_COLOR_DAY = new THREE.Color(0xffb070);
  const SUN_COLOR_DUSK = new THREE.Color(0xff6a3c);
  const HEMI_SKY_DAY = new THREE.Color(0xc4d6ea);
  const HEMI_SKY_DUSK = new THREE.Color(0x8ea6d6);

  // Dusk light: warm sun from the far right, cool fill from the front.
  // Hemisphere light keeps the front of the bricks from going black.
  const hemi = new THREE.HemisphereLight(0xc4d6ea, 0x4c5868, 1.9);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffb070, 4.2);
  sun.position.set(7, 6.5, -5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 40;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);
  scene.add(sun.target);

  const fill = new THREE.DirectionalLight(0xffd9c8, 0.9);
  fill.position.set(-3, 8, 9);
  scene.add(fill);
  scene.add(fill.target);

  function updateLights(evening: number): void {
    sun.color.lerpColors(SUN_COLOR_DAY, SUN_COLOR_DUSK, evening);
    sun.intensity = THREE.MathUtils.lerp(4.2, 2.4, evening);
    sun.position.y = THREE.MathUtils.lerp(6.5, 3.4, evening);
    hemi.color.lerpColors(HEMI_SKY_DAY, HEMI_SKY_DUSK, evening);
    hemi.intensity = THREE.MathUtils.lerp(1.9, 1.75, evening);
    fill.intensity = THREE.MathUtils.lerp(0.9, 0.8, evening);
  }

  let lastFieldW = -1;
  let lastFieldH = -1;
  function updateShadowCamera(field: Field): void {
    if (field.width === lastFieldW && field.height === lastFieldH) {
      return;
    }
    lastFieldW = field.width;
    lastFieldH = field.height;
    // Shadow camera just covers the field.
    const hw = field.width / 200 + 0.6;
    const hd = field.height / 200 + 0.6;
    sun.shadow.camera.left = -hw;
    sun.shadow.camera.right = hw;
    sun.shadow.camera.top = hd;
    sun.shadow.camera.bottom = -hd;
    sun.shadow.camera.updateProjectionMatrix();
  }

  const sky = createSky(scene);
  const sea = createSea(scene);
  const evening = createEvening();
  let totalStage = -1;
  let total = 0;
  const cliffs = createCliffs(scene);
  const fort = createFort(scene);
  const fortDetails = createFortDetails(scene);
  const shore = createShore(scene);
  const deck = createDeck(scene);
  const effects = createEffects(scene);

  // Boat
  const boat = createBoat();
  scene.add(boat.group);

  // Cannonball
  const ballRadiusMax = 0.16; // max (radius 16 / 100)
  const ballGeo = trackGeometry(
    new THREE.SphereGeometry(ballRadiusMax, 20, 16),
  );
  const ballMat = trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x20242c,
      emissive: 0x2a1206,
      roughness: 0.28,
      metalness: 0.72,
    }),
  );
  // Thin light edge (slightly bigger sphere, back side only)
  const rimGeo = trackGeometry(
    new THREE.SphereGeometry(ballRadiusMax * 1.55, 20, 16),
  );
  const rimMat = trackMaterial(
    new THREE.MeshBasicMaterial({
      color: 0xffd24a,
      side: THREE.BackSide,
      transparent: true,
      opacity: 1,
      depthWrite: false,
    }),
  );

  const ballPool: THREE.Mesh[] = [];

  function getBall(index: number): THREE.Mesh {
    while (ballPool.length <= index) {
      const mesh = new THREE.Mesh(ballGeo, ballMat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.visible = false;
      const rim = new THREE.Mesh(rimGeo, rimMat);
      mesh.add(rim);
      scene.add(mesh);
      ballPool.push(mesh);
    }
    return ballPool[index];
  }

  // Trail: 8 small light points, fading.
  const trailGeo = trackGeometry(new THREE.SphereGeometry(0.085, 8, 8));
  const trailPoints: TrailPoint[] = [];
  for (let i = 0; i < TRAIL_COUNT; i += 1) {
    const mat = trackMaterial(
      new THREE.MeshBasicMaterial({
        color: 0xffa040,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.NormalBlending,
      }),
    );
    const mesh = new THREE.Mesh(trailGeo, mat);
    mesh.visible = false;
    mesh.position.y = 0.25;
    scene.add(mesh);
    trailPoints.push({ mesh, life: 0, x: 0, z: 0 });
  }
  let trailHead = 0;
  let trailSpawn = 0;

  // Pickups
  const pickups = createPickups(scene, { trackGeometry, trackMaterial });

  const fortress = createFortress(scene);
  let viewWidth = 1;
  let viewHeight = 1;
  let prevBoatWorldX: number | null = null;
  let elapsed = 0;
  let catchBoatX = 0;
  let catchBoatZ = 0;

  function setSlowLook(active: boolean): void {
    const rimColor = active ? 0x8fd0ff : 0xffd24a;
    const trailColor = active ? 0x8fc7ff : 0xffa040;
    rimMat.color.setHex(rimColor);
    for (const point of trailPoints) {
      point.mesh.material.color.setHex(trailColor);
    }
  }

  function resetTrail(): void {
    for (let i = 0; i < trailPoints.length; i += 1) {
      const p = trailPoints[i];
      p.life = 0;
      p.mesh.visible = false;
      p.mesh.material.opacity = 0;
    }
    trailHead = 0;
    trailSpawn = 0;
  }

  function spawnTrailPoint(x: number, z: number): void {
    const p = trailPoints[trailHead];
    p.x = x;
    p.z = z;
    p.life = 1;
    p.mesh.position.set(x, 0.25, z);
    p.mesh.visible = true;
    p.mesh.material.opacity = 1;
    trailHead = (trailHead + 1) % TRAIL_COUNT;
  }

  function updateTrail(dt: number): void {
    for (let i = 0; i < trailPoints.length; i += 1) {
      const p = trailPoints[i];
      if (p.life <= 0) {
        continue;
      }
      p.life -= dt / TRAIL_MAX_LIFE;
      if (p.life <= 0) {
        p.life = 0;
        p.mesh.visible = false;
        p.mesh.material.opacity = 0;
      } else {
        p.mesh.material.opacity = Math.min(1, p.life * 2);
        const s = 0.3 + p.life * 0.8;
        p.mesh.scale.set(s, s, s);
      }
    }
  }

  function resize(width: number, height: number, pixelRatio: number): void {
    const safeWidth = Math.max(1, Math.floor(width));
    const safeHeight = Math.max(1, Math.floor(height));
    const dpr = Math.max(1, Math.min(2, pixelRatio || 1));
    renderer.setPixelRatio(dpr);
    renderer.setSize(safeWidth, safeHeight, false);
    viewWidth = safeWidth;
    viewHeight = safeHeight;
    cameraAspect = viewWidth / viewHeight;
    camera.aspect = cameraAspect;
    camera.updateProjectionMatrix();
  }

  function applyCamera(field: Field): void {
    const spec = cameraFor(viewWidth, viewHeight, field);
    camera.fov = spec.fov;
    camera.aspect = cameraAspect;
    camera.updateProjectionMatrix();
    camera.position.set(spec.position[0], spec.position[1], spec.position[2]);
    camera.lookAt(spec.target[0], spec.target[1], spec.target[2]);
  }

  function render(state: MatchState, field: Field, dt: number): void {
    elapsed += dt;
    applyCamera(field);
    const camShake = effects.shake();
    camera.position.x += camShake.x;
    camera.position.y += camShake.y;
    camera.position.z += camShake.z;
    updateShadowCamera(field);

    // state.bricks holds only bricks still standing, as fortress renders.
    const standing = state.bricks.length;
    if (state.stage !== totalStage || standing > total) {
      totalStage = state.stage;
      total = standing;
    }
    const left =
      state.transition === "breached" || state.over === "won" ? 0 : standing;
    const e = evening.update(
      eveningOf(state.stage, left, total, MAX_STAGES),
      dt,
    );
    updateLights(e);

    sky.update(elapsed, field, e);
    sea.update(elapsed, field, e);
    cliffs.update(field);
    fort.update(field);
    fortDetails.update(elapsed, field);
    shore.update(field);
    deck.update(field);
    effects.update(dt);

    // Boat
    const [boatWx, boatWz] = toWorld(field, state.boat.x, state.boat.y);
    const moved = prevBoatWorldX === null ? 0 : boatWx - prevBoatWorldX;
    prevBoatWorldX = boatWx;
    const tall = field.height > field.width;
    const limit = field.width / 200 - state.boat.width / 200 - 0.22;
    const boatDrawX = tall
      ? THREE.MathUtils.clamp(boatWx, -limit, limit)
      : boatWx;
    catchBoatX = boatDrawX;
    catchBoatZ = boatWz;
    boat.group.position.set(boatDrawX, 0, boatWz);
    boat.update(state.boat.width / 100, dt, moved);

    // Balls
    const slowActive = state.slow > 0;
    setSlowLook(slowActive);

    const ballY = 0.25;
    let trailSource: { x: number; z: number } | null = null;
    for (let i = 0; i < state.balls.length; i += 1) {
      const b = state.balls[i];
      const [bx, bz] = toWorld(field, b.x, b.y);
      const mesh = getBall(i);
      const ballRadius = Math.max(0.13, b.radius / 100);
      const scale = ballRadius / ballRadiusMax;
      mesh.scale.set(scale, scale, scale);
      mesh.visible = true;

      if (!b.launched) {
        // While waiting it lies on deck, in front of the sails.
        mesh.position.set(boatDrawX + 0.17, 0.36, boatWz + 0.02);
      } else {
        mesh.position.set(bx, ballY, bz);
        if (trailSource === null) {
          trailSource = { x: bx, z: bz };
        }
      }
    }
    for (let i = state.balls.length; i < ballPool.length; i += 1) {
      ballPool[i].visible = false;
    }

    if (trailSource) {
      trailSpawn -= dt;
      if (trailSpawn <= 0) {
        spawnTrailPoint(trailSource.x, trailSource.z);
        trailSpawn = 0.03;
      }
    } else {
      resetTrail();
    }
    updateTrail(dt);

    // Pickups
    pickups.update(state, field, dt, elapsed, reducedMotion);

    // Bricks (fortress)
    fortress.update(state.bricks, field);

    renderer.render(scene, camera);
  }

  function triggerCatch(kind: PickupKind): void {
    pickups.catch(kind, catchBoatX, catchBoatZ);
  }

  function on(
    events: readonly MatchEvent[],
    state: MatchState,
    field: Field,
  ): void {
    effects.on(events, state, field);
  }

  function dispose(): void {
    if (motionQuery) {
      if (typeof motionQuery.removeEventListener === "function") {
        motionQuery.removeEventListener("change", onMotionChange);
      } else if (typeof motionQuery.removeListener === "function") {
        motionQuery.removeListener(onMotionChange);
      }
    }
    effects.dispose();
    pickups.dispose();
    sea.dispose();
    cliffs.dispose();
    fort.dispose();
    fortDetails.dispose();
    shore.dispose();
    deck.dispose();
    sky.dispose();
    boat.dispose();
    scene.remove(boat.group);
    fortress.dispose();
    for (const geometry of geometries) {
      geometry.dispose();
    }
    for (const material of materials) {
      material.dispose();
    }
    renderer.dispose();
    try {
      renderer.forceContextLoss();
    } catch {
      // Ignore cleanup failures for an already-lost context.
    }
  }

  for (let i = 0; i < 5; i += 1) {
    getBall(i);
  }

  resize(
    canvas.clientWidth || canvas.width || 900,
    canvas.clientHeight || canvas.height || 600,
    typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1,
  );
  renderer.compile(scene, camera);

  return { works: true, resize, render, on, catch: triggerCatch, dispose };
}
