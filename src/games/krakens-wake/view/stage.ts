import * as THREE from "three";
import { SEAS, type Sea } from "../core/constants";
import type { MatchEvent, MatchState } from "../core/match";
import { cameraFor, toWorld } from "./camera";
import { createFlotsam } from "./flotsam";
import { createKraken } from "./kraken";
import { createSky } from "./sky";
import { createSea } from "./sea";
import { createShip } from "./ship";
import { waveAt } from "./waves";

export interface Stage {
  readonly works: boolean;
  resize(width: number, height: number, pixelRatio: number, sea: Sea): void;
  render(
    state: MatchState,
    events: readonly MatchEvent[],
    time: number,
    dt: number,
  ): void;
  dispose(): void;
}

type Pool = {
  mesh: THREE.Mesh;
  inUse: boolean;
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
      resize(
        _width: number,
        _height: number,
        _pixelRatio: number,
        _sea: Sea,
      ): void {},
      render(
        _state: MatchState,
        _events: readonly MatchEvent[],
        _time: number,
        _dt: number,
      ): void {},
      dispose(): void {},
    };
  }

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  renderer.setClearColor(0x26364d, 1);

  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  const trackGeometry = <T extends THREE.BufferGeometry>(geometry: T): T => {
    geometries.add(geometry);
    return geometry;
  };
  const trackMaterial = <T extends THREE.Material>(material: T): T => {
    materials.add(material);
    return material;
  };

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x26364d);

  const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 1200);

  const sky = createSky(scene);
  const seaView = createSea(scene);
  const flotsam = createFlotsam(scene);
  let viewWidth = 1;
  let viewHeight = 1;
  let currentSea: Sea | null = null;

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

  const hemi = new THREE.HemisphereLight(0x7f9ac0, 0x101a26, 1.6);
  scene.add(hemi);

  const moon = new THREE.DirectionalLight(0xffd49a, 2.6);
  moon.position.set(5, 9, -9);
  scene.add(moon);
  scene.add(moon.target);

  const fill = new THREE.DirectionalLight(0x8fabd2, 1.2);
  fill.position.set(-4, 8, 10);
  scene.add(fill);
  scene.add(fill.target);

  // Ship: hull, masts and sails from view/ship.ts. Its own group leans
  // back about the world x axis and turns inside that.
  const ship = createShip();
  scene.add(ship.group);
  const sternLightBaseIntensity = ship.sternLight.intensity;
  scene.add(ship.sternLight);
  ship.sternLight.visible = true;

  // Cannonballs: glowing orange spheres radius .13
  const ballGeo = trackGeometry(new THREE.SphereGeometry(0.13, 12, 10));
  const ballMat = trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xffa040,
      emissive: 0xff7a1a,
      emissiveIntensity: 1.2,
      roughness: 0.4,
      metalness: 0.1,
    }),
  );
  const ballPool: Pool[] = [];

  function getBall(index: number): THREE.Mesh {
    while (ballPool.length <= index) {
      const mesh = new THREE.Mesh(ballGeo, ballMat);
      mesh.visible = false;
      scene.add(mesh);
      ballPool.push({ mesh, inUse: false });
    }
    return ballPool[index].mesh;
  }

  // Kraken: boss monster.
  const kraken = createKraken(scene);

  function hidePool(pool: Pool[], from: number): void {
    for (let i = from; i < pool.length; i += 1) {
      pool[i].mesh.visible = false;
      pool[i].inUse = false;
    }
  }

  function resize(
    width: number,
    height: number,
    pixelRatio: number,
    sea: Sea,
  ): void {
    const safeWidth = Math.max(1, Math.floor(width));
    const safeHeight = Math.max(1, Math.floor(height));
    const dpr = Math.max(1, Math.min(2, pixelRatio || 1));
    renderer.setPixelRatio(dpr);
    renderer.setSize(safeWidth, safeHeight, false);
    viewWidth = safeWidth;
    viewHeight = safeHeight;
    currentSea = sea;

    const spec = cameraFor(viewWidth, viewHeight, sea);
    camera.fov = spec.fov;
    camera.aspect = viewWidth / viewHeight;
    camera.near = 0.1;
    camera.far = 1200;
    camera.updateProjectionMatrix();
    camera.position.set(spec.position[0], spec.position[1], spec.position[2]);
    camera.lookAt(spec.target[0], spec.target[1], spec.target[2]);
    camera.updateMatrixWorld();

    sky.resize(camera, sea);
    seaView.resize(sea, sky.moon);
    flotsam.resize(sea);
  }

  function render(
    state: MatchState,
    events: readonly MatchEvent[],
    time: number,
    dt: number,
  ): void {
    const sea = state.sea;
    if (currentSea !== sea) {
      // Keep camera/plane in sync if sea changed (e.g. before game).
      resize(viewWidth, viewHeight, renderer.getPixelRatio(), sea);
    }

    sky.update(time);
    const waveTime = reducedMotion ? 3 : time;

    // Ship
    const [sx, sz] = toWorld(sea, state.ship.x, state.ship.y);
    const shipH = waveAt(sx, sz, waveTime);
    ship.group.position.set(sx, shipH, sz);
    const shipAngleRad = THREE.MathUtils.degToRad(state.ship.angle);
    const shipSpeed = Math.hypot(state.ship.vx, state.ship.vy) / 100;
    ship.update(time, dt, state.ship.angle, shipSpeed);

    const inv = state.ship.invulnerable;
    let shipVisible = state.ship.alive;
    if (shipVisible && inv > 0) {
      // Hidden for one of every four tenths of a second.
      const tick = Math.floor(time / 0.1);
      if (((tick % 4) + 4) % 4 === 0) {
        shipVisible = false;
      }
    }
    ship.group.visible = shipVisible;

    // Keep the stern light in the scene (outside the hidden ship group) so the
    // light count stays constant and materials are not rebuilt on blink.
    ship.sternLightAnchor.getWorldPosition(ship.sternLight.position);
    ship.sternLight.intensity = shipVisible ? sternLightBaseIntensity : 0;
    ship.sternLight.visible = true;
    if (ship.sternLight.parent !== scene) {
      scene.add(ship.sternLight);
    }
    seaView.update(
      waveTime,
      state.ship.alive
        ? {
            x: sx,
            z: sz,
            dirX: Math.sin(shipAngleRad),
            dirZ: -Math.cos(shipAngleRad),
            speed: shipSpeed,
          }
        : null,
      state.boss
        ? (() => {
            const [kx, kz] = toWorld(sea, state.boss.x, state.boss.y);
            return { x: kx, z: kz };
          })()
        : null,
    );

    flotsam.update(state, time);

    // Cannonballs
    for (let i = 0; i < state.cannonballs.length; i += 1) {
      const c = state.cannonballs[i];
      const mesh = getBall(i);
      mesh.visible = true;
      const [cx, cz] = toWorld(sea, c.x, c.y);
      mesh.position.set(cx, waveAt(cx, cz, waveTime) + 0.18, cz);
    }
    hidePool(ballPool, state.cannonballs.length);

    // Kraken
    for (const event of events) {
      if (event.type === "kraken-hit") {
        kraken.hit();
      }
    }
    kraken.update(state.boss, state.sea, waveTime, dt);

    renderer.render(scene, camera);
  }

  function dispose(): void {
    if (motionQuery) {
      if (typeof motionQuery.removeEventListener === "function") {
        motionQuery.removeEventListener("change", onMotionChange);
      } else if (typeof motionQuery.removeListener === "function") {
        motionQuery.removeListener(onMotionChange);
      }
    }
    seaView.dispose();
    sky.dispose();
    flotsam.dispose();
    kraken.dispose();
    ship.dispose();
    scene.remove(ship.group);
    for (const geometry of geometries) {
      geometry.dispose();
    }
    for (const material of materials) {
      material.dispose();
    }
    for (const texture of textures) {
      texture.dispose();
    }
    renderer.dispose();
    try {
      renderer.forceContextLoss();
    } catch {
      // Ignore cleanup failures for an already-lost context.
    }
  }

  // Initial size; sea will be set on first resize/render.
  resize(
    canvas.clientWidth || canvas.width || 900,
    canvas.clientHeight || canvas.height || 600,
    typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1,
    SEAS.wide,
  );
  renderer.compile(scene, camera);

  return { works: true, resize, render, dispose };
}
