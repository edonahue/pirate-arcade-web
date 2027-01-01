import * as THREE from "three";
import type { Field } from "./camera";

export interface Sea {
  update(time: number, field: Field, evening?: number): void;
  dispose(): void;
}

const WATER_Y = -0.12;
const WATER_WIDTH = 60;
const SHADOW_COLOR = 0x06101f;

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

const VERTEX_SHADER = /* glsl */ `
varying vec2 vWorld;

void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;
uniform float uFar;
uniform float uRange;
uniform float uX;
uniform float uSunX;
uniform float uEvening;

varying vec2 vWorld;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash(i);
  float b = hash(i + vec2(1.0, 0.0));
  float c = hash(i + vec2(0.0, 1.0));
  float d = hash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

void main() {
  float x = vWorld.x;
  float z = vWorld.y;
  float u = (z - uFar) / uRange;

  // Base colour gradient
  vec3 col = vec3(0.93, 0.70, 0.50);
  col = mix(col, vec3(0.42, 0.50, 0.66), smoothstep(0.0, 0.14, u));
  col = mix(col, vec3(0.19, 0.36, 0.62), smoothstep(0.07, 0.40, u));
  col = mix(col, vec3(0.08, 0.18, 0.38), smoothstep(0.40, 1.0, u));

  // Large calm patches
  float drift = uTime * 0.015;
  float patches = noise(vec2(x * 0.45 + drift, z * 0.9 - drift * 0.5));
  col *= 0.86 + 0.3 * patches;

  // Thin bent light lines
  vec2 slowN = vec2(
    noise(vec2(x, z) * 1.3 + uTime * 0.2),
    noise(vec2(x, z) * 1.3 - uTime * 0.17)
  );
  vec2 q = vec2(x, z) + 0.55 * slowN;
  float a = noise(q * vec2(1.1, 3.6) + vec2(0.0, -uTime * 0.35));
  float line = 1.0 - smoothstep(0.0, 0.03, abs(a - 0.5));
  col += vec3(0.16, 0.24, 0.32) * 0.42 * patches * line;
  float darkBand = smoothstep(0.60, 0.72, a);
  col *= mix(vec3(1.0), vec3(0.80, 0.82, 0.92), darkBand);

  // Sun path
  float sunMid = uSunX * (1.0 - u * 0.55);
  float sunWidth = 0.55 + u * 1.3;
  float sunBand = exp(-pow((x - sunMid) / sunWidth, 2.0));
  float bend = noise(vec2(x, z) * 2.0) * 1.2;
  float glintN = noise(vec2(x * 3.4 + bend, z * 11.0 - uTime * 1.4));
  float glint = smoothstep(0.64, 0.82, glintN);
  float towardPlayer = mix(1.0, 0.2, clamp(u, 0.0, 1.0));
  vec3 sunColor = mix(vec3(1.0, 0.80, 0.48), vec3(1.0, 0.50, 0.25), uEvening);
  float sunMix =
    (0.07 + 0.78 * glint) * sunBand * towardPlayer * mix(1.0, 0.55, uEvening);
  col = mix(col, sunColor, clamp(sunMix, 0.0, 0.85));

  // Foam at shore edges
  float shoreNoise = noise(vec2(z * 0.9, uTime * 0.12));
  float shore = uX + 0.14 + 0.22 * shoreNoise;
  float dx = abs(x) - shore;
  float breath = 0.2 + 0.03 * sin(uTime * 0.7 + z * 0.5);
  float foamEdge = 1.0 - smoothstep(0.0, breath, abs(dx));
  float linePos = shore - 0.34;
  float dx2 = abs(abs(x) - linePos);
  float thinLine = 1.0 - smoothstep(0.0, 0.035, dx2);
  float foam = max(foamEdge * 0.72, thinLine * 0.55);
  foam *= smoothstep(-0.5, 0.15, u);
  foam *= smoothstep(1.35, 0.95, u);
  col = mix(col, vec3(0.88, 0.94, 0.97), clamp(foam, 0.0, 0.72));

  col *= mix(vec3(1.0), vec3(0.60, 0.62, 0.78), uEvening);

  gl_FragColor = vec4(col, 1.0);
}
`;

export function createSea(scene: THREE.Scene): Sea {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(geo: T): T => {
    geometries.push(geo);
    return geo;
  };
  const trackMat = <T extends THREE.Material>(mat: T): T => {
    materials.push(mat);
    return mat;
  };

  // Water plane: shader-driven, world-position based.
  const waterMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uFar: { value: -9.05 },
        uRange: { value: 18 },
        uX: { value: 4.5 },
        uSunX: { value: 2.1 },
        uEvening: { value: 0 },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      toneMapped: false,
    }),
  );
  let waterGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  const water = new THREE.Mesh(waterGeo, waterMat);
  water.rotation.x = -Math.PI / 2;
  water.position.y = WATER_Y;
  scene.add(water);

  // Shadow-only plane over the field.
  const shadowMat = trackMat(
    new THREE.ShadowMaterial({ color: SHADOW_COLOR, opacity: 0.34 }),
  );
  let shadowGeo = trackGeo(new THREE.PlaneGeometry(1, 1));
  const shadowPlane = new THREE.Mesh(shadowGeo, shadowMat);
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.y = -0.11;
  shadowPlane.receiveShadow = true;
  scene.add(shadowPlane);

  let reducedMotion =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false;
  const stopMotionListen = listenReducedMotion((value) => {
    reducedMotion = value;
  });

  let lastFieldW = -1;

  function rebuildFieldGeometry(field: Field): void {
    const Z = field.height / 200;
    const X = field.width / 200;
    const far = -Z - 1.55;
    const near = Z + 12;
    const depth = near - far;
    const centerZ = (far + near) / 2;

    water.geometry = trackGeo(
      new THREE.PlaneGeometry(WATER_WIDTH, depth, 1, 1),
    );
    geometries.splice(geometries.indexOf(waterGeo), 1);
    waterGeo.dispose();
    waterGeo = water.geometry as THREE.PlaneGeometry;
    water.position.set(0, WATER_Y, centerZ);

    const fieldDepth = Z * 2 + 2;
    const fieldWidth = X * 2 + 2;
    shadowPlane.geometry = trackGeo(
      new THREE.PlaneGeometry(fieldWidth, fieldDepth, 1, 1),
    );
    geometries.splice(geometries.indexOf(shadowGeo), 1);
    shadowGeo.dispose();
    shadowGeo = shadowPlane.geometry as THREE.PlaneGeometry;
    shadowPlane.position.set(0, -0.11, 0);

    waterMat.uniforms.uFar.value = far;
    waterMat.uniforms.uRange.value = 2 * Z + 3;
    waterMat.uniforms.uX.value = X;
    waterMat.uniforms.uSunX.value = field.height > field.width ? 2.1 : 3.2;
  }

  function layoutForField(field: Field): void {
    lastFieldW = field.width;
    rebuildFieldGeometry(field);
  }

  function update(time: number, field: Field, evening = 0): void {
    if (field.width !== lastFieldW) {
      layoutForField(field);
    }
    waterMat.uniforms.uTime.value = reducedMotion ? 0 : time;
    waterMat.uniforms.uEvening.value = evening;
  }

  function dispose(): void {
    stopMotionListen();
    scene.remove(water);
    scene.remove(shadowPlane);
    for (const geo of geometries) {
      geo.dispose();
    }
    for (const mat of materials) {
      mat.dispose();
    }
  }

  return { update, dispose };
}
