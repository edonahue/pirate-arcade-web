import * as THREE from "three";

export interface Flags {
  group: THREE.Group;
  update(time: number, stretch: number): void;
  dispose(): void;
}

const MAIN_MAST_X = -0.05;
const MAIN_MAST_FOOT_Y = 0.2;
const MAIN_MAST_LEAN = -0.36;
const MAIN_FLAG_MID_Y = 1.03;
const MAIN_FLAG_W = 0.5;
const MAIN_FLAG_H = 0.33;

const FORE_MAST_X = 0.31;
const FORE_MAST_FOOT_Y = 0.27;
const FORE_MAST_LEAN = -0.36;
const FORE_TOP_Y = 0.86;

const MIZZEN_MAST_X = -0.4;
const MIZZEN_MAST_FOOT_Y = 0.44;
const MIZZEN_MAST_LEAN = -0.36;
const MIZZEN_TOP_Y = 0.66;

function prefersReducedMotion(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function drawPirateFlag(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
): void {
  // Ground
  ctx.fillStyle = "#0b0c10";
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = "#f7f1e2";

  const drawBone = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    thickness: number,
  ): void => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len < 0.001) {
      return;
    }
    const ux = dx / len;
    const uy = dy / len;
    const nx = -uy * (thickness / 2);
    const ny = ux * (thickness / 2);

    ctx.beginPath();
    ctx.moveTo(x0 + nx, y0 + ny);
    ctx.lineTo(x1 + nx, y1 + ny);
    ctx.arc(
      x1,
      y1,
      thickness / 2,
      Math.atan2(ny, nx),
      Math.atan2(ny, nx) + Math.PI,
    );
    ctx.lineTo(x0 - nx, y0 - ny);
    ctx.arc(
      x0,
      y0,
      thickness / 2,
      Math.atan2(ny, nx) + Math.PI,
      Math.atan2(ny, nx) + Math.PI * 2,
    );
    ctx.closePath();
    ctx.fill();

    // Bone knobs at each end.
    for (const sign of [-1, 1] as const) {
      const ex = sign === 1 ? x1 : x0;
      const ey = sign === 1 ? y1 : y0;
      const dir = sign === 1 ? 1 : -1;
      const kx = ex + ux * 3 * dir;
      const ky = ey + uy * 3 * dir;
      ctx.beginPath();
      ctx.arc(kx + -uy * 5, ky + ux * 5, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(kx - -uy * 5, ky - ux * 5, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }
  };

  // Two crossed bones behind the jaw.
  drawBone(46, 78, 146, 112, 11);
  drawBone(46, 112, 146, 78, 11);

  // Round head: 66 wide and 62 high, middle at (96, 46).
  ctx.beginPath();
  ctx.ellipse(96, 46, 33, 31, 0, 0, Math.PI * 2);
  ctx.fill();

  // Jaw 36 wide under it.
  const jawHalf = 18;
  const jawTop = 69;
  const jawBottom = 88;
  ctx.beginPath();
  ctx.moveTo(96 - jawHalf, jawTop);
  ctx.lineTo(96 + jawHalf, jawTop);
  ctx.lineTo(96 + jawHalf - 3, jawBottom);
  ctx.quadraticCurveTo(96, jawBottom + 5, 96 - jawHalf + 3, jawBottom);
  ctx.closePath();
  ctx.fill();

  // Big black eyes.
  ctx.fillStyle = "#0b0c10";
  ctx.beginPath();
  ctx.ellipse(82, 44, 9, 10, -0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(110, 44, 9, 10, 0.12, 0, Math.PI * 2);
  ctx.fill();

  // Small nose.
  ctx.beginPath();
  ctx.moveTo(96, 52);
  ctx.lineTo(92, 60);
  ctx.lineTo(100, 60);
  ctx.closePath();
  ctx.fill();

  // Mouth/teeth separator and three gaps between teeth.
  ctx.fillRect(96 - jawHalf + 2, 72, jawHalf * 2 - 4, 2.5);
  for (const gx of [86, 96, 106]) {
    ctx.fillRect(gx - 2, 74, 4, 12);
  }
}

function makePirateTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 192;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    drawPirateFlag(ctx, canvas.width, canvas.height);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function makeEnglishTexture(): THREE.CanvasTexture {
  // 96x64 so cross is 16px wide on 96px (as specified).
  const canvas = document.createElement("canvas");
  canvas.width = 96;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#f7f1e2";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#c8262c";
    const cross = 16;
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    ctx.fillRect(cx - cross / 2, 0, cross, canvas.height);
    ctx.fillRect(0, cy - cross / 2, canvas.width, cross);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function makePennantGeometry(
  width: number,
  height: number,
): THREE.BufferGeometry {
  // Triangle: attaches at mast (left edge) and points to +x (outward/right).
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array([
    0,
    height / 2,
    0,
    0,
    -height / 2,
    0,
    width,
    0,
    0,
  ]);
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

const GLOW_VERTEX = /* glsl */ `
varying vec2 vUv2;
void main() {
  vUv2 = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const GLOW_FRAGMENT = /* glsl */ `
uniform float uOpacity;
varying vec2 vUv2;
void main() {
  float d = distance(vUv2, vec2(0.5));
  float a = smoothstep(0.5, 0.0, d);
  a = a * a;
  gl_FragColor = vec4(1.0, 0.66, 0.32, a * uOpacity);
}
`;

export function createFlags(): Flags {
  const group = new THREE.Group();

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    geometries.push(geo);
    return geo;
  };
  const trackMat = <T extends THREE.Material>(mat: T): T => {
    materials.push(mat);
    return mat;
  };
  const trackTex = <T extends THREE.Texture>(tex: T): T => {
    textures.push(tex);
    return tex;
  };

  // --- Pirate flag (main mast) ---
  const pirateGroup = new THREE.Group();
  pirateGroup.position.set(MAIN_MAST_X, MAIN_MAST_FOOT_Y, 0);
  pirateGroup.rotation.x = MAIN_MAST_LEAN;
  group.add(pirateGroup);

  const pirateGeo = trackGeo(
    new THREE.PlaneGeometry(MAIN_FLAG_W, MAIN_FLAG_H, 10, 1),
  );
  const pirateTex = trackTex(makePirateTexture());
  const pirateMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: pirateTex,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  );
  const pirateMesh = new THREE.Mesh(pirateGeo, pirateMat);
  // Pole side at the mast (x=0 in mast-local), flag extends to +x.
  pirateMesh.position.set(MAIN_FLAG_W / 2, MAIN_FLAG_MID_Y, 0);
  pirateGroup.add(pirateMesh);

  // Record base x/y positions for waving.
  const piratePos = pirateGeo.getAttribute("position") as THREE.BufferAttribute;
  const pirateBaseX = new Float32Array(piratePos.count);
  const pirateBaseY = new Float32Array(piratePos.count);
  for (let i = 0; i < piratePos.count; i += 1) {
    pirateBaseX[i] = piratePos.getX(i);
    pirateBaseY[i] = piratePos.getY(i);
  }

  // --- English flag (stern) ---
  const poleGeo = trackGeo(new THREE.CylinderGeometry(0.008, 0.008, 0.55, 6));
  const poleMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6d4a2f,
      roughness: 0.8,
      metalness: 0.05,
    }),
  );
  const pole = new THREE.Mesh(poleGeo, poleMat);
  // Pole from y 0.5 to 1.05, center 0.775
  pole.position.set(-0.54, 0.775, 0);
  group.add(pole);

  const englishGeo = trackGeo(new THREE.PlaneGeometry(0.27, 0.18, 1, 1));
  const englishTex = trackTex(makeEnglishTexture());
  const englishMat = trackMat(
    new THREE.MeshBasicMaterial({
      map: englishTex,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  );
  const englishFlag = new THREE.Mesh(englishGeo, englishMat);
  // Flying to the left: right edge at pole x, so center is pole x - width/2.
  // Top near pole top (y=1.05) => center y = 1.05 - 0.09 = 0.96
  englishFlag.position.set(-0.54 - 0.27 / 2, 0.96, 0);
  group.add(englishFlag);

  // --- Pennants on fore and mizzen masts ---
  const pennantMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xc22f2c,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  );

  const foreGroup = new THREE.Group();
  foreGroup.position.set(FORE_MAST_X, FORE_MAST_FOOT_Y, 0);
  foreGroup.rotation.x = FORE_MAST_LEAN;
  group.add(foreGroup);
  const forePennantGeo = trackGeo(makePennantGeometry(0.2, 0.05));
  const forePennant = new THREE.Mesh(forePennantGeo, pennantMat);
  forePennant.position.set(0, FORE_TOP_Y, 0);
  foreGroup.add(forePennant);

  const mizzenGroup = new THREE.Group();
  mizzenGroup.position.set(MIZZEN_MAST_X, MIZZEN_MAST_FOOT_Y, 0);
  mizzenGroup.rotation.x = MIZZEN_MAST_LEAN;
  group.add(mizzenGroup);
  const mizzenPennantGeo = trackGeo(makePennantGeometry(0.16, 0.045));
  const mizzenPennant = new THREE.Mesh(mizzenPennantGeo, pennantMat);
  mizzenPennant.position.set(0, MIZZEN_TOP_Y, 0);
  mizzenGroup.add(mizzenPennant);

  // --- Stern lantern ---
  const lanternGeo = trackGeo(new THREE.SphereGeometry(0.05, 12, 10));
  const lanternMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffe2a0,
      toneMapped: false,
    }),
  );
  const lanternBall = new THREE.Mesh(lanternGeo, lanternMat);
  lanternBall.position.set(-0.58, 0.66, 0);
  group.add(lanternBall);

  // Soft additive glow, 0.5 wide, (1, 0.66, 0.32).
  const glowGeo = trackGeo(new THREE.PlaneGeometry(0.5, 0.5, 1, 1));
  const glowMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: {
        uOpacity: { value: 0.85 },
      },
      vertexShader: GLOW_VERTEX,
      fragmentShader: GLOW_FRAGMENT,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const glow = new THREE.Mesh(glowGeo, glowMat);
  glow.position.set(-0.58, 0.66, 0.01);
  group.add(glow);

  function update(time: number, stretch: number): void {
    const reduceMotion = prefersReducedMotion();

    // Mast-mounted elements follow stretch on x.
    pirateGroup.position.x = MAIN_MAST_X * stretch;
    foreGroup.position.x = FORE_MAST_X * stretch;
    mizzenGroup.position.x = MIZZEN_MAST_X * stretch;

    // English flag / pole at stern.
    pole.position.x = -0.54 * stretch;
    englishFlag.position.x = -0.54 * stretch - 0.27 / 2;

    // Lantern at stern.
    const lanternX = -0.58 * stretch;
    lanternBall.position.x = lanternX;
    glow.position.x = lanternX;

    // Pirate flag wave (more toward free end, up to .045).
    const pos = pirateGeo.getAttribute("position") as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 1) {
      const baseX = pirateBaseX[i];
      const baseY = pirateBaseY[i];
      const t = (baseX + MAIN_FLAG_W / 2) / MAIN_FLAG_W; // 0 at pole, 1 at free end
      let z = 0;
      if (!reduceMotion) {
        const phase = time * 2.6;
        z =
          (Math.sin(t * Math.PI * 1.7 + phase) * 0.7 +
            Math.sin(t * Math.PI * 3.1 + phase * 1.3) * 0.3) *
          0.045 *
          t *
          t;
      }
      pos.setXYZ(i, baseX, baseY, z);
    }
    pos.needsUpdate = true;
    pirateGeo.computeVertexNormals();

    // Lantern glow flicker.
    if (reduceMotion) {
      glowMat.uniforms.uOpacity.value = 0.85;
      glow.scale.set(1, 1, 1);
    } else {
      const flicker =
        0.82 + Math.sin(time * 6.5) * 0.08 + Math.sin(time * 14.3) * 0.04;
      glowMat.uniforms.uOpacity.value = flicker;
      const s = 1 + Math.sin(time * 5.2) * 0.06;
      glow.scale.set(s, s, 1);
    }
  }

  function dispose(): void {
    for (const geo of geometries) {
      geo.dispose();
    }
    for (const mat of materials) {
      mat.dispose();
    }
    for (const tex of textures) {
      tex.dispose();
    }
  }

  return { group, update, dispose };
}
