import * as THREE from "three";
import { shapeFor, type Field } from "./camera";
import { hash, joined, painted } from "./paint";

export interface FortDetails {
  update(time: number, field: Field): void;
  dispose(): void;
}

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

function cyl(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  radialSegments: number,
  x: number,
  yBottom: number,
  z: number,
): THREE.CylinderGeometry {
  const geo = new THREE.CylinderGeometry(
    radiusTop,
    radiusBottom,
    height,
    radialSegments,
  );
  geo.translate(x, yBottom + height / 2, z);
  return geo;
}

function sphere(
  radius: number,
  widthSegments: number,
  heightSegments: number,
  phiStart: number,
  phiLength: number,
  thetaStart: number,
  thetaLength: number,
  x: number,
  y: number,
  z: number,
): THREE.SphereGeometry {
  const geo = new THREE.SphereGeometry(
    radius,
    widthSegments,
    heightSegments,
    phiStart,
    phiLength,
    thetaStart,
    thetaLength,
  );
  geo.translate(x, y, z);
  return geo;
}

function addGarita(
  stone: THREE.BufferGeometry[],
  glow: THREE.BufferGeometry[],
  cx: number,
  footY: number,
  cz: number,
  r: number,
  seed: number,
): void {
  // Cone upside down under it: radius 1.12 r above, .25 r below, 1.5 r high, its top at y.
  const cone = cyl(1.12 * r, 0.25 * r, 1.5 * r, 10, cx, footY - 1.5 * r, cz);
  stone.push(painted(cone, 0xb9aa8a, 0.12, seed + 1));

  // Ring 1.22 r and .05 high at y.
  const ringFoot = cyl(1.22 * r, 1.22 * r, 0.05, 10, cx, footY, cz);
  stone.push(painted(ringFoot, 0xd6c8a6, 0.12, seed + 2));

  // Round room (radius r below, .95 r above, 1.9 r high).
  const roomBottom = footY + 0.05;
  const room = cyl(0.95 * r, r, 1.9 * r, 10, cx, roomBottom, cz);
  stone.push(painted(room, 0xb9aa8a, 0.12, seed + 3));

  // Ring 1.16 r at its top.
  const roomTop = roomBottom + 1.9 * r;
  const ringTop = cyl(1.16 * r, 1.16 * r, 0.05, 10, cx, roomTop, cz);
  stone.push(painted(ringTop, 0xd6c8a6, 0.12, seed + 4));

  // Half sphere 1.02 r as roof, 0xe2d6b8.
  const dome = sphere(
    1.02 * r,
    10,
    8,
    0,
    Math.PI * 2,
    0,
    Math.PI / 2,
    cx,
    roomTop + 0.05,
    cz,
  );
  stone.push(painted(dome, 0xe2d6b8, 0.12, seed + 5));

  // Small ball .2 r on top.
  const ball = new THREE.SphereGeometry(0.2 * r, 8, 6);
  ball.translate(cx, roomTop + 0.05 + 1.02 * r + 0.2 * r, cz);
  stone.push(painted(ball, 0xe2d6b8, 0.12, seed + 6));

  // Three narrow lit windows, .2 r x .75 r, 0xffb95a, at the angles -.7, .15 and 1 from the front.
  const windowW = 0.2 * r;
  const windowH = 0.75 * r;
  const windowY = roomBottom + 0.95 * r;
  const angles = [-0.7, 0.15, 1];
  for (let i = 0; i < angles.length; i += 1) {
    const a = angles[i];
    const wx = cx + Math.sin(a) * (r + 0.03);
    const wz = cz + Math.cos(a) * (r + 0.03);
    const geo = new THREE.PlaneGeometry(windowW, windowH);
    geo.rotateY(a);
    geo.translate(wx, windowY, wz);
    glow.push(painted(geo, 0xffb95a, 0.02, seed + 20 + i));
  }
}

type BeamState = {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  material: THREE.ShaderMaterial;
};

function makeGlowTexture(): THREE.Texture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  const half = (size - 1) / 2;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const d = Math.sqrt(dx * dx + dy * dy);
      const t = Math.max(0, 1 - d);
      const alpha = t * t * (3 - 2 * t);
      const i = (y * size + x) * 4;
      data[i] = 255;
      data[i + 1] = 255;
      data[i + 2] = 255;
      data[i + 3] = Math.round(alpha * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size);
  tex.needsUpdate = true;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  return tex;
}

function buildBeam(): BeamState {
  // Two flat triangles from the lamp, opposite each other, 7 long and 1.5 wide at the end.
  const positions = new Float32Array([
    0, 0, 0, -0.75, 0, 7, 0.75, 0, 7, 0, 0, 0, 0.75, 0, -7, -0.75, 0, -7,
  ]);
  const along = new Float32Array([0, 1, 1, 0, 1, 1]);
  const across = new Float32Array([0, -1, 1, 0, -1, 1]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aAlong", new THREE.BufferAttribute(along, 1));
  geo.setAttribute("aAcross", new THREE.BufferAttribute(across, 1));

  const material = new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 0.42 },
    },
    vertexShader: /* glsl */ `
      attribute float aAlong;
      attribute float aAcross;
      varying float vAlong;
      varying float vAcross;
      void main() {
        vAlong = aAlong;
        vAcross = aAcross;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying float vAlong;
      varying float vAcross;
      void main() {
        float fade = (1.0 - vAlong) * (1.0 - abs(vAcross));
        fade = clamp(fade, 0.0, 1.0);
        fade = fade * fade * (3.0 - 2.0 * fade);
        float alpha = uOpacity * fade;
        gl_FragColor = vec4(1.0, 0.86, 0.58, alpha);
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  return { mesh, material };
}

function flagGeometry(): THREE.BufferGeometry {
  const width = 0.5;
  const height = 0.34;
  const segX = 50;
  const segY = 34;
  const geo = new THREE.PlaneGeometry(width, height, segX, segY);
  // PlaneGeometry is centered at origin in XY. Move so left edge is at x=0 and top at y=height.
  geo.translate(width / 2, height / 2, 0);

  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const cream = new THREE.Color(0xf4ecd8);
  const red = new THREE.Color(0xc23a34);
  // Saltire from corner to corner, arms .07 wide (total).
  // Diagonal 1: (0,0) to (width,height). Diagonal 2: (0,height) to (width,0).
  const halfArm = 0.035;
  const len1 = Math.sqrt(width * width + height * height);

  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    // distance to diagonal 1: (0,0)-(width,height)
    const d1 = Math.abs(x * height - y * width) / len1;
    // distance to diagonal 2: (0,height)-(width,0)
    const d2 = Math.abs((x - 0) * -height - (y - height) * width) / len1;
    const onStripe = d1 <= halfArm || d2 <= halfArm;
    const c = onStripe ? red : cream;
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return geo;
}

function makeFlagMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uWave: { value: 1 },
    },
    vertexShader: /* glsl */ `
      attribute vec3 color;
      uniform float uTime;
      uniform float uWave;
      varying vec3 vColor;
      void main() {
        vColor = color;
        vec3 p = position;
        float along = clamp(p.x / 0.5, 0.0, 1.0);
        float wave = sin(p.x * 8.0 - uTime * 2.6) * 0.035 * along * uWave;
        float waveY = sin(p.x * 5.0 - uTime * 1.8) * 0.01 * along * uWave;
        p.z += wave;
        p.y += waveY;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      void main() {
        gl_FragColor = vec4(vColor, 1.0);
      }
    `,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
}

export function createFortDetails(scene: THREE.Scene): FortDetails {
  let stoneMesh: THREE.Mesh | null = null;
  let stoneMat: THREE.MeshStandardMaterial | null = null;
  let glowMesh: THREE.Mesh | null = null;
  let glowMat: THREE.MeshBasicMaterial | null = null;

  let beam: BeamState | null = null;

  const glowTexture = makeGlowTexture();
  const glowSprites: THREE.Sprite[] = [];
  const glowSpriteMat = new THREE.SpriteMaterial({
    map: glowTexture,
    color: 0xff9e47,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });

  function makeSprite(scale: number): THREE.Sprite {
    const s = new THREE.Sprite(glowSpriteMat);
    s.scale.set(scale, scale, 1);
    s.visible = false;
    scene.add(s);
    glowSprites.push(s);
    return s;
  }

  const lampGlow = makeSprite(1.9);
  const gateGlow = makeSprite(1.3);
  const garitaGlowA = makeSprite(0.7);
  const garitaGlowB = makeSprite(0.7);

  const flagGeo = flagGeometry();
  const flagMat = makeFlagMaterial();
  const flagMesh = new THREE.Mesh(flagGeo, flagMat);
  flagMesh.visible = false;
  flagMesh.castShadow = true;
  scene.add(flagMesh);

  let reducedMotion =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false;
  const stopMotionListen = listenReducedMotion((value) => {
    reducedMotion = value;
    flagMat.uniforms.uWave.value = reducedMotion ? 0 : 1;
  });
  flagMat.uniforms.uWave.value = reducedMotion ? 0 : 1;

  let lastFieldW = -1;
  let beamAngle = 0;

  function disposeBuilt(): void {
    if (stoneMesh) {
      scene.remove(stoneMesh);
      stoneMesh.geometry.dispose();
      stoneMesh = null;
    }
    if (stoneMat) {
      stoneMat.dispose();
      stoneMat = null;
    }
    if (glowMesh) {
      scene.remove(glowMesh);
      glowMesh.geometry.dispose();
      glowMesh = null;
    }
    if (glowMat) {
      glowMat.dispose();
      glowMat = null;
    }
    if (beam) {
      scene.remove(beam.mesh);
      beam.mesh.geometry.dispose();
      beam.material.dispose();
      beam = null;
    }
  }

  function rebuild(field: Field): void {
    disposeBuilt();

    const X = field.width / 200;
    const Z = field.height / 200;
    const zc = -Z - 0.78;
    const tall = shapeFor(field.width, field.height) === "tall";
    const kx = tall ? -1 : -2.6;
    const w2 = tall ? 3.5 : 6;

    const stone: THREE.BufferGeometry[] = [];
    const glow: THREE.BufferGeometry[] = [];

    // Garitas
    addGarita(stone, glow, -X - 0.18, 0.5, zc + 0.12, 0.27, 100);
    addGarita(stone, glow, X + 0.18, 0.5, zc + 0.12, 0.27, 200);
    addGarita(stone, glow, kx - w2 / 2, 0.93, zc - 0.28, 0.17, 300);
    addGarita(stone, glow, kx + w2 / 2, 0.93, zc - 0.28, 0.17, 400);

    // Lighthouse at x = kx - .3, z = zc - 1.1
    const lx = kx - 0.3;
    const lz = zc - 1.1;

    // Tower: radius .23 below and .17 above, from y 1.19 to 1.91, 0xe6dcc2 with one grey band 0x7f8f98 from 1.42 to 1.62.
    const tower = cyl(0.17, 0.23, 0.72, 12, lx, 1.19, lz);
    stone.push(
      painted(
        tower,
        (y) => (y >= 1.42 && y <= 1.62 ? 0x7f8f98 : 0xe6dcc2),
        0.12,
        500,
      ),
    );

    // Ring .25 wide at 1.93.
    const lampRing = cyl(0.25, 0.25, 0.05, 12, lx, 1.93, lz);
    stone.push(painted(lampRing, 0xd6c8a6, 0.1, 510));

    // Lamp: glowing cylinder .12 and .18 high, 0xffe3a0, at 2.05.
    const lamp = cyl(0.12, 0.12, 0.18, 12, lx, 2.05 - 0.09, lz);
    glow.push(painted(lamp, 0xffe3a0, 0.02, 520));

    // Dark roof 0x35404a, a cone from .17 to .05, at 2.2.
    // "a cone from .17 to .05, at 2.2" - bottom radius .17 top .05. Height not stated; pick 0.22.
    const roof = cyl(0.05, 0.17, 0.22, 10, lx, 2.2, lz);
    stone.push(painted(roof, 0x35404a, 0.08, 530));

    // Small ball on top.
    const topBall = new THREE.SphereGeometry(0.04, 8, 6);
    topBall.translate(lx, 2.2 + 0.22 + 0.04, lz);
    stone.push(painted(topBall, 0x35404a, 0.08, 540));

    // Pole at x = kx + .3 * w2, z = zc - .55, from y .87 to 1.83, radius .02, 0x4a4238.
    const poleX = kx + 0.3 * w2;
    const poleZ = zc - 0.55;
    const pole = cyl(0.02, 0.02, 0.96, 8, poleX, 0.87, poleZ);
    stone.push(painted(pole, 0x4a4238, 0.06, 600));

    const stoneGeo = joined(stone);
    stoneMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.92,
    });
    stoneMesh = new THREE.Mesh(stoneGeo, stoneMat);
    stoneMesh.castShadow = true;
    stoneMesh.receiveShadow = true;
    scene.add(stoneMesh);

    if (glow.length > 0) {
      const glowGeo = joined(glow);
      glowMat = new THREE.MeshBasicMaterial({
        vertexColors: true,
        toneMapped: false,
      });
      glowMesh = new THREE.Mesh(glowGeo, glowMat);
      glowMesh.castShadow = false;
      glowMesh.receiveShadow = false;
      scene.add(glowMesh);
    }

    // Beam at lamp center.
    beam = buildBeam();
    beam.mesh.position.set(lx, 2.05, lz);
    beam.mesh.rotation.y = beamAngle;
    scene.add(beam.mesh);

    // Glows (additive sprites, colour (1, .62, .28))
    lampGlow.position.set(lx, 2.05, lz);
    lampGlow.visible = true;

    // Gate glow at (kx, .3, zc + .45)
    gateGlow.position.set(kx, 0.3, zc + 0.45);
    gateGlow.visible = true;

    // Two big garitas
    garitaGlowA.position.set(-X - 0.18, 1.0, zc + 0.12 + 0.32);
    garitaGlowA.visible = true;
    garitaGlowB.position.set(X + 0.18, 1.0, zc + 0.12 + 0.32);
    garitaGlowB.visible = true;

    // Flag: .5 x .34, attached to pole top (y 1.83).
    flagMesh.position.set(poleX, 1.83 - 0.34, poleZ + 0.02);
    flagMesh.visible = true;

    lastFieldW = field.width;
  }

  function update(time: number, field: Field): void {
    if (field.width !== lastFieldW) {
      rebuild(field);
    }
    if (!reducedMotion) {
      beamAngle = time * 0.45;
      if (beam) {
        beam.mesh.rotation.y = beamAngle;
      }
      flagMat.uniforms.uTime.value = time;
    } else {
      if (beam) {
        beam.mesh.rotation.y = beamAngle;
      }
      flagMat.uniforms.uTime.value = 0;
    }
  }

  function dispose(): void {
    stopMotionListen();
    disposeBuilt();
    for (const s of glowSprites) {
      scene.remove(s);
    }
    glowSprites.length = 0;
    glowSpriteMat.dispose();
    glowTexture.dispose();
    scene.remove(flagMesh);
    flagGeo.dispose();
    flagMat.dispose();
  }

  return { update, dispose };
}
