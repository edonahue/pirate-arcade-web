import * as THREE from "three";
import {
  BALL_SIZE,
  BOAT_LENGTH,
  PADDLE_WIDTH,
  POWERUP_TYPE_CURSED_POWDER,
  POWERUP_TYPE_LARGE_PADDLE,
  WINDOW_HEIGHT,
  WINDOW_WIDTH,
} from "../core/constants";
import type { MatchState } from "../core/match";
import { cameraFor, toWorld } from "./camera";
import { BOAT_HULL_HALF_WIDTH, createBoat } from "./boats";
import { createMoments } from "./moments";
import { createEffects } from "./effects";

type CameraSpec = ReturnType<typeof cameraFor>;

export interface Stage {
  readonly works: boolean;
  render(state: MatchState, dt: number): void;
  resize(width: number, height: number, pixelRatio: number): void;
  dispose(): void;
}

const FIELD_WIDTH = WINDOW_WIDTH / 100;
const FIELD_DEPTH = WINDOW_HEIGHT / 100;
const TRAIL_POINTS = 14;
const TRAIL_SECONDS = 0.18;

function createCanvasTexture(
  size: number,
  draw: (ctx: CanvasRenderingContext2D, size: number) => void,
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    draw(ctx, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function makeDeckTexture(): THREE.CanvasTexture {
  return createCanvasTexture(512, (ctx, size) => {
    ctx.fillStyle = "#6a4528";
    ctx.fillRect(0, 0, size, size);

    const plankCount = 8;
    const plankHeight = size / plankCount;
    for (let row = 0; row < plankCount; row += 1) {
      const top = row * plankHeight;
      const shade =
        row % 2 === 0 ? "rgba(255, 205, 140, 0.08)" : "rgba(20, 10, 4, 0.12)";
      ctx.fillStyle = shade;
      ctx.fillRect(0, top, size, plankHeight);

      ctx.strokeStyle = "rgba(28, 14, 6, 0.55)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, top);
      ctx.lineTo(size, top);
      ctx.stroke();

      ctx.strokeStyle = "rgba(255, 214, 160, 0.08)";
      ctx.lineWidth = 1;
      for (let grain = 0; grain < 5; grain += 1) {
        const y = top + ((grain + 0.5) / 5) * plankHeight;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(
          size * 0.3,
          y + Math.sin(row + grain) * 4,
          size * 0.7,
          y - Math.cos(row + grain) * 4,
          size,
          y,
        );
        ctx.stroke();
      }

      const nailX = row % 2 === 0 ? size * 0.08 : size * 0.92;
      ctx.fillStyle = "rgba(25, 18, 14, 0.65)";
      ctx.beginPath();
      ctx.arc(nailX, top + plankHeight * 0.5, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle dark vignette around the deck edge.
    const gradient = ctx.createRadialGradient(
      size / 2,
      size / 2,
      size * 0.2,
      size / 2,
      size / 2,
      size * 0.72,
    );
    gradient.addColorStop(0, "rgba(0, 0, 0, 0)");
    gradient.addColorStop(1, "rgba(0, 0, 0, 0.28)");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  });
}

function makeSeaTexture(): THREE.CanvasTexture {
  const texture = createCanvasTexture(256, (ctx, size) => {
    ctx.fillStyle = "#081a33";
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = "rgba(35, 72, 128, 0.28)";
    ctx.lineWidth = 2;
    for (let line = 0; line < 12; line += 1) {
      const y = (line / 12) * size;
      ctx.beginPath();
      for (let x = 0; x <= size; x += 8) {
        const wave =
          Math.sin((x / size) * Math.PI * 4 + line * 0.9) * 4 +
          Math.sin((x / size) * Math.PI * 2 + line) * 2;
        if (x === 0) {
          ctx.moveTo(x, y + wave);
        } else {
          ctx.lineTo(x, y + wave);
        }
      }
      ctx.stroke();
    }
  });
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(6, 6);
  return texture;
}

function makeCenterLineTexture(): THREE.CanvasTexture {
  return createCanvasTexture(16, (ctx, size) => {
    ctx.clearRect(0, 0, size, size);
    ctx.fillStyle = "rgba(240, 205, 155, 0.9)";
    ctx.fillRect(size * 0.35, 0, size * 0.3, size * 0.45);
  });
}

function makeIronTexture(): THREE.CanvasTexture {
  return createCanvasTexture(128, (ctx, size) => {
    ctx.fillStyle = "#4a4e55";
    ctx.fillRect(0, 0, size, size);
    for (let i = 0; i < 420; i += 1) {
      const x = (i * 73) % size;
      const y = (i * 151) % size;
      const alpha = 0.05 + ((i * 17) % 12) / 140;
      ctx.fillStyle =
        i % 3 === 0
          ? `rgba(20, 22, 26, ${alpha})`
          : `rgba(130, 138, 148, ${alpha})`;
      ctx.beginPath();
      ctx.arc(x, y, 1 + (i % 3), 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function makeCoinTexture(type: number): THREE.CanvasTexture {
  return createCanvasTexture(256, (ctx, size) => {
    const cx = size / 2;
    const cy = size / 2;
    const r = size / 2;
    const inner = r - 20;

    ctx.clearRect(0, 0, size, size);

    ctx.fillStyle = "#101a33";
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    const grow = type === POWERUP_TYPE_LARGE_PADDLE;
    ctx.fillStyle = grow ? "#fff6dc" : "#6a35c9";
    ctx.beginPath();
    ctx.arc(cx, cy, inner, 0, Math.PI * 2);
    ctx.fill();

    const bw = 44;
    const bh = 52;
    ctx.fillStyle = grow ? "#1b7a3a" : "#ffffff";
    ctx.fillRect(cx - bw / 2, cy - bh / 2, bw, bh);

    const arrow = (yTip: number, yBase: number): void => {
      ctx.beginPath();
      ctx.moveTo(cx, yTip);
      ctx.lineTo(cx - 18, yBase);
      ctx.lineTo(cx + 18, yBase);
      ctx.closePath();
      ctx.fill();
    };

    ctx.fillStyle = grow ? "#1b7a3a" : "#ffffff";
    if (grow) {
      // Arrows point away from the block (along z / canvas Y).
      arrow(cy - bh / 2 - 40, cy - bh / 2 - 10);
      arrow(cy + bh / 2 + 40, cy + bh / 2 + 10);
    } else {
      // Arrows point toward the block.
      arrow(cy - bh / 2 - 10, cy - bh / 2 - 40);
      arrow(cy + bh / 2 + 10, cy + bh / 2 + 40);
    }
  });
}

export function createStage(canvas: HTMLCanvasElement): Stage {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
  } catch {
    // No WebGL available (for example, a headless test environment).
    return {
      works: false,
      render(_state: MatchState, _dt: number): void {},
      resize(_width: number, _height: number, _pixelRatio: number): void {},
      dispose(): void {},
    };
  }

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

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
  const trackTexture = <T extends THREE.Texture>(texture: T): T => {
    textures.add(texture);
    return texture;
  };

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050b18);
  scene.fog = new THREE.FogExp2(0x050b18, 0.014);

  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
  let cameraSpec: CameraSpec = cameraFor(1280, 720);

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

  // ── Sea ──────────────────────────────────────────────────────
  const seaTexture = trackTexture(makeSeaTexture());
  const sea = new THREE.Mesh(
    trackGeometry(new THREE.PlaneGeometry(FIELD_WIDTH * 5, FIELD_DEPTH * 6)),
    trackMaterial(
      new THREE.MeshBasicMaterial({
        map: seaTexture,
        color: 0xffffff,
        toneMapped: false,
      }),
    ),
  );
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -0.34;
  sea.receiveShadow = false;
  scene.add(sea);

  // ── Wooden deck ──────────────────────────────────────────────
  const deckTexture = trackTexture(makeDeckTexture());
  const deckMaterial = trackMaterial(
    new THREE.MeshStandardMaterial({
      map: deckTexture,
      roughness: 0.82,
      metalness: 0.04,
    }),
  );
  const deck = new THREE.Mesh(
    trackGeometry(new THREE.BoxGeometry(FIELD_WIDTH, 0.18, FIELD_DEPTH)),
    deckMaterial,
  );
  deck.position.y = -0.09;
  deck.receiveShadow = true;
  scene.add(deck);

  // ── Centre line ──────────────────────────────────────────────
  const lineTexture = trackTexture(makeCenterLineTexture());
  lineTexture.wrapS = THREE.RepeatWrapping;
  lineTexture.wrapT = THREE.RepeatWrapping;
  lineTexture.repeat.set(1, 8);
  const centerLine = new THREE.Mesh(
    trackGeometry(new THREE.PlaneGeometry(0.05, FIELD_DEPTH * 0.92)),
    trackMaterial(
      new THREE.MeshBasicMaterial({
        map: lineTexture,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
      }),
    ),
  );
  centerLine.rotation.x = -Math.PI / 2;
  centerLine.position.y = 0.015;
  scene.add(centerLine);

  // ── Lights: one warm shadow-casting lantern and a cool fill ──
  scene.add(new THREE.AmbientLight(0x31425f, 0.6));
  const fillLight = new THREE.HemisphereLight(0x3a5078, 0x0a1220, 0.75);
  scene.add(fillLight);

  const lanternLight = new THREE.SpotLight(0xffb35c, 560, 60, 0.95, 0.5, 1.25);
  lanternLight.position.set(0, 14, 0);
  lanternLight.target.position.set(0, 0, 0);
  lanternLight.castShadow = true;
  lanternLight.shadow.mapSize.set(1024, 1024);
  lanternLight.shadow.camera.near = 0.5;
  lanternLight.shadow.camera.far = 30;
  lanternLight.shadow.bias = -0.0008;
  lanternLight.shadow.radius = 4;
  scene.add(lanternLight);
  scene.add(lanternLight.target);

  const lanternBody = new THREE.Mesh(
    trackGeometry(new THREE.CylinderGeometry(0.1, 0.14, 0.3, 8)),
    trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x2b2014,
        emissive: 0xffa94a,
        emissiveIntensity: 2.4,
        roughness: 0.55,
      }),
    ),
  );
  lanternBody.position.copy(lanternLight.position);
  scene.add(lanternBody);

  const lanternChain = new THREE.Mesh(
    trackGeometry(new THREE.CylinderGeometry(0.015, 0.015, 2.4, 5)),
    trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x17130f,
        roughness: 0.8,
        metalness: 0.5,
      }),
    ),
  );
  lanternChain.position.set(
    lanternLight.position.x,
    lanternLight.position.y + 1.35,
    lanternLight.position.z,
  );
  scene.add(lanternChain);

  // ── Paddles shaped like little sailing ships ─────────────────
  const playerPaddle = createBoat({
    hullColor: 0xf2e6c8,
    deckColor: 0xf7efcf,
    rimColor: 0x8b5a2b,
    sailColor: 0xa62a2a,
    cabinColor: 0x8b5a2b,
    cannonColor: 0x5a5a5a,
    outward: -1,
    trackGeometry,
    trackMaterial,
  });
  playerPaddle.group.position.y = 0.01;
  scene.add(playerPaddle.group);

  const aiPaddle = createBoat({
    hullColor: 0x2f5fb8,
    deckColor: 0x4f83d8,
    rimColor: 0x1f3f86,
    sailColor: 0xefe6d0,
    cabinColor: 0x264b96,
    cannonColor: 0x7a8ea8,
    hullEmissive: 0x1a3f8f,
    hullEmissiveIntensity: 0.35,
    outward: 1,
    trackGeometry,
    trackMaterial,
  });
  aiPaddle.group.position.y = 0.01;
  scene.add(aiPaddle.group);

  // ── Iron cannonball and its short trail ──────────────────────
  const ballRadius = (BALL_SIZE / 100) * 1.15; // ~2.3x rule diameter (0.14) => radius ~0.161
  const ironTexture = trackTexture(makeIronTexture());
  const ball = new THREE.Mesh(
    trackGeometry(new THREE.SphereGeometry(ballRadius, 24, 16)),
    trackMaterial(
      new THREE.MeshStandardMaterial({
        map: ironTexture,
        color: 0xc9ced6,
        roughness: 0.38,
        metalness: 0.7,
      }),
    ),
  );
  ball.castShadow = true;
  ball.receiveShadow = true;
  scene.add(ball);

  const ballRim = new THREE.Mesh(
    trackGeometry(new THREE.SphereGeometry(ballRadius * 1.22, 24, 16)),
    trackMaterial(
      new THREE.MeshBasicMaterial({
        color: 0xffe3b0,
        transparent: true,
        opacity: 0.3,
        side: THREE.BackSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    ),
  );
  ball.add(ballRim);

  // Flat ribbon trail: wide at the ball, tapering to a point, just above the deck.
  const trailPositions = new Float32Array(TRAIL_POINTS * 2 * 3);
  const trailGeometry = trackGeometry(new THREE.BufferGeometry());
  const trailAttribute = new THREE.BufferAttribute(trailPositions, 3);
  trailAttribute.setUsage(THREE.DynamicDrawUsage);
  trailGeometry.setAttribute("position", trailAttribute);
  const trailIndices: number[] = [];
  for (let i = 0; i < TRAIL_POINTS - 1; i += 1) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    trailIndices.push(a, b, c, b, d, c);
  }
  trailGeometry.setIndex(trailIndices);
  const trail = new THREE.Mesh(
    trailGeometry,
    trackMaterial(
      new THREE.MeshBasicMaterial({
        color: 0xffc98a,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    ),
  );
  trail.frustumCulled = false;
  scene.add(trail);

  // ── Power-up coin ────────────────────────────────────────────
  const growCoinTexture = trackTexture(
    makeCoinTexture(POWERUP_TYPE_LARGE_PADDLE),
  );
  const shrinkCoinTexture = trackTexture(
    makeCoinTexture(POWERUP_TYPE_CURSED_POWDER),
  );

  const coinGeometry = trackGeometry(
    new THREE.CylinderGeometry(0.5, 0.5, 0.04, 48),
  );
  const coinSideMaterial = trackMaterial(
    new THREE.MeshBasicMaterial({ color: 0x101a33, toneMapped: false }),
  );
  const coinTopMaterial = trackMaterial(
    new THREE.MeshBasicMaterial({ map: growCoinTexture, toneMapped: false }),
  );
  const coinBottomMaterial = trackMaterial(
    new THREE.MeshBasicMaterial({ map: growCoinTexture, toneMapped: false }),
  );
  const coin = new THREE.Mesh(coinGeometry, [
    coinSideMaterial,
    coinTopMaterial,
    coinBottomMaterial,
  ]);
  coin.position.y = 0.12;
  coin.visible = false;
  scene.add(coin);

  // ── Bonus rings around ships ─────────────────────────────────
  const ringGeometry = trackGeometry(new THREE.RingGeometry(0.8, 1, 48));
  const playerRingMaterial = trackMaterial(
    new THREE.MeshBasicMaterial({
      color: 0xfff3c4,
      toneMapped: false,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const aiRingMaterial = trackMaterial(
    new THREE.MeshBasicMaterial({
      color: 0xc79bff,
      toneMapped: false,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const playerRing = new THREE.Mesh(ringGeometry, playerRingMaterial);
  playerRing.rotation.x = -Math.PI / 2;
  playerRing.position.y = 0.03;
  playerRing.visible = false;
  scene.add(playerRing);

  const aiRing = new THREE.Mesh(ringGeometry, aiRingMaterial);
  aiRing.rotation.x = -Math.PI / 2;
  aiRing.position.y = 0.03;
  aiRing.visible = false;
  scene.add(aiRing);

  let elapsed = 0;
  let cameraAspect = 16 / 9;
  let playerDisplayHeight = BOAT_LENGTH;
  let aiDisplayHeight = BOAT_LENGTH;
  const moments = createMoments();
  const effects = createEffects(scene, { trackGeometry, trackMaterial });

  // Shift drawn boats back (away from the middle) so the larger ball just touches
  // the hull front at the rule bounce point.
  const boatSetback =
    ballRadius +
    BOAT_HULL_HALF_WIDTH -
    (PADDLE_WIDTH / 2 + BALL_SIZE / 2) / 100;

  function applyCamera(): void {
    camera.fov = cameraSpec.fov;
    camera.aspect = cameraAspect;
    camera.updateProjectionMatrix();
    const [px, py, pz] = cameraSpec.position;
    camera.position.set(px, py, pz);
    const [tx, ty, tz] = cameraSpec.target;
    camera.lookAt(tx, ty, tz);
  }

  function resize(width: number, height: number, pixelRatio: number): void {
    const safeWidth = Math.max(1, Math.floor(width));
    const safeHeight = Math.max(1, Math.floor(height));
    const dpr = Math.max(1, Math.min(2, pixelRatio || 1));
    renderer.setPixelRatio(dpr);
    renderer.setSize(safeWidth, safeHeight, false);
    cameraAspect = safeWidth / safeHeight;
    cameraSpec = cameraFor(safeWidth, safeHeight);
    applyCamera();
  }

  function approach(current: number, target: number, dt: number): number {
    if (reducedMotion || dt <= 0) {
      return target;
    }
    const diff = target - current;
    const max = ((BOAT_LENGTH * 0.5) / 0.3) * dt;
    if (Math.abs(diff) <= max) {
      return target;
    }
    return current + Math.sign(diff) * max;
  }

  function updatePaddle(
    group: THREE.Group,
    x: number,
    y: number,
    heightPixels: number,
  ): void {
    const [worldX, worldZ] = toWorld(x, y);
    const dir = x < WINDOW_WIDTH / 2 ? -1 : 1;
    group.position.x = worldX + dir * boatSetback;
    group.position.z = worldZ;
    group.scale.z = Math.max(0.1, heightPixels / BOAT_LENGTH);
  }

  function render(state: MatchState, dt: number): void {
    const momentsResult = moments.update(state, dt);

    if (!reducedMotion) {
      elapsed += dt;
    }

    // gentle lantern-lit camera sway (disabled by reduced motion)
    const swayX = reducedMotion ? 0 : Math.sin(elapsed * 0.55) * 0.14;
    const swayY = reducedMotion ? 0 : Math.sin(elapsed * 0.8) * 0.05;
    camera.position.set(
      cameraSpec.position[0] + swayX,
      cameraSpec.position[1] + swayY,
      cameraSpec.position[2],
    );
    camera.lookAt(
      cameraSpec.target[0] + swayX * 0.25,
      cameraSpec.target[1],
      cameraSpec.target[2],
    );

    // deck sea drift
    if (!reducedMotion) {
      seaTexture.offset.set(Math.sin(elapsed * 0.12) * 0.015, elapsed * 0.012);
    }

    playerDisplayHeight = approach(
      playerDisplayHeight,
      state.player.height,
      dt,
    );
    aiDisplayHeight = approach(aiDisplayHeight, state.ai.height, dt);

    updatePaddle(
      playerPaddle.group,
      state.player.x,
      momentsResult.playerY,
      playerDisplayHeight,
    );
    updatePaddle(
      aiPaddle.group,
      state.ai.x,
      momentsResult.aiY,
      aiDisplayHeight,
    );

    // ── Bonus rings (follow ships, blink in last 2s) ────────────
    const playerBonus = state.bonus?.player ?? 0;
    const aiBonus = state.bonus?.ai ?? 0;

    const ringOpacity = (secondsLeft: number): number => {
      if (reducedMotion || secondsLeft > 2) {
        return 0.9;
      }
      // At most 3 times per second: 3Hz blink.
      const phase = elapsed * Math.PI * 6;
      return 0.35 + 0.55 * (0.5 + 0.5 * Math.sin(phase));
    };

    if (playerBonus > 0) {
      playerRing.visible = true;
      playerRing.position.x = playerPaddle.group.position.x;
      playerRing.position.z = playerPaddle.group.position.z;
      playerRing.scale.set(0.62, (playerDisplayHeight / 100) * 0.7, 1);
      playerRingMaterial.opacity = ringOpacity(playerBonus);
    } else {
      playerRing.visible = false;
    }

    if (aiBonus > 0) {
      aiRing.visible = true;
      aiRing.position.x = aiPaddle.group.position.x;
      aiRing.position.z = aiPaddle.group.position.z;
      aiRing.scale.set(0.62, (aiDisplayHeight / 100) * 0.7, 1);
      aiRingMaterial.opacity = ringOpacity(aiBonus);
    } else {
      aiRing.visible = false;
    }

    const [ballX, ballZ] = toWorld(state.ball.x, state.ball.y);
    ball.position.set(ballX, ballRadius, ballZ);
    ball.visible = momentsResult.ballVisible;
    const vx = state.ball.vx / 100;
    const vz = state.ball.vy / 100;
    ball.rotation.x += (vz / ballRadius) * dt;
    ball.rotation.z -= (vx / ballRadius) * dt;

    const speed = Math.hypot(vx, vz);
    const nx = speed > 0.001 ? -vz / speed : 0;
    const nz = speed > 0.001 ? vx / speed : 1;
    for (let i = 0; i < TRAIL_POINTS; i += 1) {
      const t = (i / (TRAIL_POINTS - 1)) * TRAIL_SECONDS;
      const w = ballRadius * 0.95 * (1 - i / (TRAIL_POINTS - 1));
      const cx = ballX - vx * t;
      const cz = ballZ - vz * t;
      const y = 0.025;
      trailPositions[i * 6] = cx - nx * w;
      trailPositions[i * 6 + 1] = y;
      trailPositions[i * 6 + 2] = cz - nz * w;
      trailPositions[i * 6 + 3] = cx + nx * w;
      trailPositions[i * 6 + 4] = y;
      trailPositions[i * 6 + 5] = cz + nz * w;
    }
    trailAttribute.needsUpdate = true;
    trailGeometry.computeBoundingSphere();
    trail.visible = momentsResult.ballVisible && state.ball.speed > 1;

    const powerup = state.powerup;
    if (powerup) {
      coin.visible = true;
      const [px, pz] = toWorld(powerup.x, powerup.y);
      coin.position.set(px, 0.12, pz);
      const tex =
        powerup.type === POWERUP_TYPE_LARGE_PADDLE
          ? growCoinTexture
          : shrinkCoinTexture;
      coinTopMaterial.map = tex;
      coinBottomMaterial.map = tex;
    } else {
      coin.visible = false;
    }

    effects.update(momentsResult, reducedMotion);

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
    effects.dispose();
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

  resize(
    canvas.clientWidth || canvas.width || 1280,
    canvas.clientHeight || canvas.height || 720,
    typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1,
  );

  return { works: true, render, resize, dispose };
}
