import * as THREE from "three";
import { SEAS, type Sea } from "../core/constants";
import type { MatchEvent, MatchState } from "../core/match";
import { cameraFor, toWorld } from "./camera";
import { createSky } from "./sky";
import { createSea } from "./sea";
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

  // Ship: cream cone 1.3 long pointing where it sails.
  // Default cone points +Y. Rotate -90deg around X so tip points -Z (angle 0).
  const shipGeo = trackGeometry(new THREE.ConeGeometry(0.28, 1.3, 8));
  const shipMat = trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xf2e6c8,
      roughness: 0.7,
      metalness: 0.05,
    }),
  );
  const shipMesh = new THREE.Mesh(shipGeo, shipMat);
  shipMesh.rotation.x = -Math.PI / 2;
  shipMesh.position.y = 0.25;
  const shipGroup = new THREE.Group();
  shipGroup.add(shipMesh);
  scene.add(shipGroup);

  // Barrels: brown cylinders, sized per barrel.
  const barrelGeo = trackGeometry(
    new THREE.CylinderGeometry(0.5, 0.5, 0.6, 12),
  );
  const barrelMat = trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x7a4a24,
      roughness: 0.85,
      metalness: 0.05,
    }),
  );
  const barrelPool: Pool[] = [];

  function getBarrel(index: number): THREE.Mesh {
    while (barrelPool.length <= index) {
      const mesh = new THREE.Mesh(barrelGeo, barrelMat);
      mesh.visible = false;
      scene.add(mesh);
      barrelPool.push({ mesh, inUse: false });
    }
    return barrelPool[index].mesh;
  }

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

  // Treasures: gold boxes
  const treasureGeo = trackGeometry(new THREE.BoxGeometry(0.4, 0.3, 0.4));
  const treasureMat = trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0xd4a21a,
      emissive: 0x6a4a00,
      emissiveIntensity: 0.35,
      roughness: 0.45,
      metalness: 0.5,
    }),
  );
  const treasurePool: Pool[] = [];

  function getTreasure(index: number): THREE.Mesh {
    while (treasurePool.length <= index) {
      const mesh = new THREE.Mesh(treasureGeo, treasureMat);
      mesh.visible = false;
      scene.add(mesh);
      treasurePool.push({ mesh, inUse: false });
    }
    return treasurePool[index].mesh;
  }

  // Kraken: red-brown sphere radius 1
  const krakenGeo = trackGeometry(new THREE.SphereGeometry(1, 18, 14));
  const krakenMat = trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x8a3a2a,
      roughness: 0.8,
      metalness: 0.05,
    }),
  );
  const krakenMesh = new THREE.Mesh(krakenGeo, krakenMat);
  krakenMesh.visible = false;
  scene.add(krakenMesh);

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
  }

  function render(
    state: MatchState,
    _events: readonly MatchEvent[],
    time: number,
    _dt: number,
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
    shipGroup.position.set(sx, shipH, sz);
    const heading = -THREE.MathUtils.degToRad(state.ship.angle);
    const e = 0.06;
    const hpx =
      (waveAt(sx + e, sz, waveTime) - waveAt(sx - e, sz, waveTime)) / (2 * e);
    const hpz =
      (waveAt(sx, sz + e, waveTime) - waveAt(sx, sz - e, waveTime)) / (2 * e);
    shipGroup.rotation.order = "YXZ";
    shipGroup.rotation.y = heading;
    shipGroup.rotation.x = hpz * 0.6;
    shipGroup.rotation.z = -hpx * 0.6;

    const inv = state.ship.invulnerable;
    let shipVisible = state.ship.alive;
    if (shipVisible && inv > 0) {
      // Hidden for one of every four tenths of a second.
      const tick = Math.floor(time / 0.1);
      if (((tick % 4) + 4) % 4 === 0) {
        shipVisible = false;
      }
    }
    shipGroup.visible = shipVisible;

    const shipAngleRad = THREE.MathUtils.degToRad(state.ship.angle);
    const shipSpeed = Math.hypot(state.ship.vx, state.ship.vy) / 100;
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

    // Barrels
    for (let i = 0; i < state.barrels.length; i += 1) {
      const b = state.barrels[i];
      const mesh = getBarrel(i);
      mesh.visible = true;
      const [bx, bz] = toWorld(sea, b.x, b.y);
      const scale = b.radius / 50;
      mesh.scale.set(scale, scale, scale);
      mesh.position.set(bx, waveAt(bx, bz, waveTime) + 0.3 * scale, bz);
      mesh.rotation.y = THREE.MathUtils.degToRad(b.rotation);
    }
    hidePool(barrelPool, state.barrels.length);

    // Cannonballs
    for (let i = 0; i < state.cannonballs.length; i += 1) {
      const c = state.cannonballs[i];
      const mesh = getBall(i);
      mesh.visible = true;
      const [cx, cz] = toWorld(sea, c.x, c.y);
      mesh.position.set(cx, waveAt(cx, cz, waveTime) + 0.18, cz);
    }
    hidePool(ballPool, state.cannonballs.length);

    // Treasures
    for (let i = 0; i < state.treasures.length; i += 1) {
      const t = state.treasures[i];
      const mesh = getTreasure(i);
      mesh.visible = true;
      const [tx, tz] = toWorld(sea, t.x, t.y);
      const bob = reducedMotion ? 0 : Math.sin(t.bobOffset) * 0.08;
      mesh.position.set(tx, waveAt(tx, tz, waveTime) + 0.18 + bob, tz);
      mesh.rotation.y = time * 0.8;
    }
    hidePool(treasurePool, state.treasures.length);

    // Kraken
    if (state.boss) {
      const [kx, kz] = toWorld(sea, state.boss.x, state.boss.y);
      krakenMesh.visible = true;
      krakenMesh.position.set(kx, waveAt(kx, kz, waveTime) + 0.2, kz);
      const hit = state.boss.hitFlash > 0 ? 1.08 : 1;
      krakenMesh.scale.set(hit, hit, hit);
    } else {
      krakenMesh.visible = false;
    }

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

  return { works: true, resize, render, dispose };
}
