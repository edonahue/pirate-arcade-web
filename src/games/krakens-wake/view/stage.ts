import * as THREE from "three";
import { SEAS, type Sea } from "../core/constants";
import type { MatchEvent, MatchState } from "../core/match";
import { cameraFor, toWorld } from "./camera";
import { createEffects } from "./effects";
import { createFlotsam } from "./flotsam";
import { createKraken } from "./kraken";
import { createSky } from "./sky";
import { createSea } from "./sea";
import { createShadow } from "./shadow";
import { createShip } from "./ship";
import { createStorm } from "./storm";
import { waveAt } from "./waves";

export interface Stage {
  readonly works: boolean;
  readonly flash: number;
  resize(width: number, height: number, pixelRatio: number, sea: Sea): void;
  render(
    state: MatchState,
    events: readonly MatchEvent[],
    time: number,
    dt: number,
  ): void;
  dispose(): void;
}

type BallSlot = {
  group: THREE.Group;
  core: THREE.Mesh;
  rim: THREE.Mesh;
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
      flash: 0,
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
  const shadow = createShadow(scene);
  const flotsam = createFlotsam(scene);
  const effects = createEffects(scene);
  const storm = createStorm(scene);
  let viewWidth = 1;
  let viewHeight = 1;
  let currentSea: Sea | null = null;
  const baseCameraPos = new THREE.Vector3();
  const baseCameraTarget = new THREE.Vector3();
  let shakeTimeLeft = 0;
  const SHAKE_DURATION = 0.25;
  const SHAKE_MAX = 0.08;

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

  // Cannonballs: iron core with a glowing amber edge, plus a short amber
  // trail of three fading spheres. Everything is built before the first frame.
  const BALL_POOL = 12;
  const TRAIL_PER_BALL = 3;
  const ballGeo = trackGeometry(new THREE.SphereGeometry(0.12, 16, 12));
  const ballMat = trackMaterial(
    new THREE.MeshStandardMaterial({
      color: 0x2a2e36,
      roughness: 0.38,
      metalness: 0.72,
      emissive: 0x1a0e04,
      emissiveIntensity: 0.6,
    }),
  );
  const rimGeo = trackGeometry(new THREE.SphereGeometry(0.175, 16, 12));
  const rimMat = trackMaterial(
    new THREE.MeshBasicMaterial({
      color: 0xffb040,
      toneMapped: false,
      side: THREE.BackSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    }),
  );
  const ballSlots: BallSlot[] = [];
  for (let i = 0; i < BALL_POOL; i += 1) {
    const group = new THREE.Group();
    group.visible = false;
    const core = new THREE.Mesh(ballGeo, ballMat);
    const rim = new THREE.Mesh(rimGeo, rimMat);
    group.add(core);
    group.add(rim);
    scene.add(group);
    ballSlots.push({ group, core, rim });
  }

  const trailGeo = trackGeometry(new THREE.SphereGeometry(1, 8, 6));
  const trailMat = trackMaterial(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: false,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      vertexColors: false,
    }),
  );
  const trailMesh = new THREE.InstancedMesh(
    trailGeo,
    trailMat,
    BALL_POOL * TRAIL_PER_BALL,
  );
  trailMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  trailMesh.frustumCulled = false;
  trailMesh.visible = true;
  trailMesh.count = BALL_POOL * TRAIL_PER_BALL;
  scene.add(trailMesh);
  const ballDummy = new THREE.Object3D();
  const trailTint = new THREE.Color();
  for (let i = 0; i < BALL_POOL * TRAIL_PER_BALL; i += 1) {
    ballDummy.position.set(0, -100, 0);
    ballDummy.rotation.set(0, 0, 0);
    ballDummy.scale.set(0, 0, 0);
    ballDummy.updateMatrix();
    trailMesh.setMatrixAt(i, ballDummy.matrix);
    trailTint.setHex(0xffb040);
    trailMesh.setColorAt(i, trailTint);
  }
  trailMesh.instanceMatrix.needsUpdate = true;
  if (trailMesh.instanceColor) {
    trailMesh.instanceColor.needsUpdate = true;
  }

  // Kraken: boss monster.
  const kraken = createKraken(scene);

  function hideBall(index: number): void {
    ballSlots[index].group.visible = false;
    const base = index * TRAIL_PER_BALL;
    for (let k = 0; k < TRAIL_PER_BALL; k += 1) {
      ballDummy.position.set(0, -100, 0);
      ballDummy.rotation.set(0, 0, 0);
      ballDummy.scale.set(0, 0, 0);
      ballDummy.updateMatrix();
      trailMesh.setMatrixAt(base + k, ballDummy.matrix);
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
    baseCameraPos.set(spec.position[0], spec.position[1], spec.position[2]);
    baseCameraTarget.set(spec.target[0], spec.target[1], spec.target[2]);
    camera.position.copy(baseCameraPos);
    camera.lookAt(baseCameraTarget);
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

    effects.show(events, sea, time);
    for (const event of events) {
      if (event.type === "ship-hit" && !reducedMotion) {
        shakeTimeLeft = SHAKE_DURATION;
      }
    }
    if (shakeTimeLeft > 0) {
      const safeDt = Number.isFinite(dt) ? Math.max(0, Math.min(0.1, dt)) : 0;
      shakeTimeLeft = Math.max(0, shakeTimeLeft - safeDt);
    }

    storm.update(time, dt);
    const flash = storm.flash;
    sky.setFlash(flash);
    seaView.setFlash(flash);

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
    for (let i = 0; i < BALL_POOL; i += 1) {
      if (i >= state.cannonballs.length) {
        if (ballSlots[i].group.visible) {
          hideBall(i);
        }
        continue;
      }
      const c = state.cannonballs[i];
      const slot = ballSlots[i];
      slot.group.visible = true;
      const [cx, cz] = toWorld(sea, c.x, c.y);
      const cy = waveAt(cx, cz, waveTime) + 0.18;
      slot.group.position.set(cx, cy, cz);

      const speed = Math.hypot(c.vx, c.vy);
      const ux = speed > 0.0001 ? c.vx / speed : 0;
      const uz = speed > 0.0001 ? c.vy / speed : 0;
      const base = i * TRAIL_PER_BALL;
      for (let k = 0; k < TRAIL_PER_BALL; k += 1) {
        const behind = 0.15 + k * 0.18;
        const tx = cx - ux * behind;
        const tz = cz - uz * behind;
        const ty = waveAt(tx, tz, waveTime) + 0.18;
        const fade = k / (TRAIL_PER_BALL - 1);
        const size = 0.075 * (1 - fade * 0.55);
        ballDummy.position.set(tx, ty, tz);
        ballDummy.rotation.set(0, 0, 0);
        ballDummy.scale.setScalar(size);
        ballDummy.updateMatrix();
        trailMesh.setMatrixAt(base + k, ballDummy.matrix);
        trailTint.setRGB(
          1 - fade * 0.35,
          0.69 - fade * 0.25,
          0.25 - fade * 0.12,
        );
        trailMesh.setColorAt(base + k, trailTint);
      }
    }
    trailMesh.instanceMatrix.needsUpdate = true;
    if (trailMesh.instanceColor) {
      trailMesh.instanceColor.needsUpdate = true;
    }

    // Kraken
    for (const event of events) {
      if (event.type === "kraken-hit") {
        kraken.hit();
      }
    }
    kraken.update(state.boss, state.sea, waveTime, dt);
    shadow.update(state.wave, state.boss !== null, sea, waveTime, dt);

    effects.update(time, dt);

    camera.position.copy(baseCameraPos);
    if (shakeTimeLeft > 0 && !reducedMotion) {
      const frac = shakeTimeLeft / SHAKE_DURATION;
      const amp = SHAKE_MAX * frac * frac * 0.55;
      const phase = time * 120;
      camera.position.x += Math.sin(phase * 1.7) * amp;
      camera.position.y += Math.sin(phase * 2.3 + 1.1) * amp;
      camera.position.z += Math.sin(phase * 1.9 + 2.2) * amp;
    }
    camera.lookAt(baseCameraTarget);
    camera.updateMatrixWorld();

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
    storm.dispose();
    seaView.dispose();
    shadow.dispose();
    sky.dispose();
    flotsam.dispose();
    effects.dispose();
    kraken.dispose();
    ship.dispose();
    scene.remove(ship.group);
    for (const slot of ballSlots) {
      scene.remove(slot.group);
    }
    scene.remove(trailMesh);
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

  // Initial size matches the screen's sea so the flotsam rocks are built once,
  // before play begins.
  const initialWidth = canvas.clientWidth || canvas.width || 900;
  const initialHeight = canvas.clientHeight || canvas.height || 600;
  resize(
    initialWidth,
    initialHeight,
    typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1,
    initialHeight > initialWidth ? SEAS.tall : SEAS.wide,
  );

  // Make every object visible once, compile all materials, and draw one frame
  // so no material or shader is built later during a game.
  const hiddenAtStart: THREE.Object3D[] = [];
  scene.traverse((object) => {
    if (!object.visible) {
      hiddenAtStart.push(object);
      object.visible = true;
    }
  });
  renderer.compile(scene, camera);
  renderer.render(scene, camera);
  for (const object of hiddenAtStart) {
    object.visible = false;
  }

  return {
    works: true,
    get flash(): number {
      return storm.flash;
    },
    resize,
    render,
    dispose,
  };
}
