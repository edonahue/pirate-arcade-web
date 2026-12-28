import * as THREE from "three";

export interface Wake {
  mesh: THREE.Mesh;
  update(time: number, stretch: number): void;
  dispose(): void;
}

const VERTEX_SHADER = /* glsl */ `
varying vec2 vP;
void main() {
  // PlaneGeometry is in XY; after rotation.x = -PI/2 this maps to boat XZ.
  vP = vec2(position.x, -position.y);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const FRAGMENT_SHADER = /* glsl */ `
uniform float uTime;

varying vec2 vP;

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
  vec2 p = vP;

  // Boat footprint distance (unstretched local coords).
  float px = p.x - 0.02;
  float pz = abs(p.y);
  float stern = smoothstep(-0.70, -0.20, px);
  float bow = smoothstep(0.10, 0.75, px);
  float halfZ = 0.30 * (0.55 + 0.45 * stern) * (1.0 - 0.82 * bow);
  halfZ = max(halfZ, 0.04);
  float nx = px / 0.62;
  float nz = p.y / halfZ;
  float d = sqrt(nx * nx + nz * nz);

  // Irregularity (static shape noise + gentle time drift baked through uTime=0 when reduced).
  float n = noise(p * 4.5 + vec2(0.0, uTime * 0.15));
  float n2 = noise(p * 9.0 + vec2(3.1, -uTime * 0.1));
  float irregular = (n - 0.5) * 0.10 + (n2 - 0.5) * 0.04;
  float di = d + irregular;

  // Close ring around the hull, three quarters opaque.
  float ring = 1.0 - smoothstep(0.0, 0.11, abs(di - 1.03));
  float ringAlpha = ring * 0.75;

  // Thinner, fainter ring a third further out that breathes.
  float breathe = 1.0 + 0.04 * sin(uTime * 1.2) + 0.02 * sin(uTime * 2.1 + 0.7);
  float outerD = 1.03 * 1.33 * breathe;
  float ring2 = 1.0 - smoothstep(0.0, 0.055, abs(di - outerD));
  float ring2Alpha = ring2 * 0.30;

  // Soft white wave at the bow on the right.
  float bowWave = exp(-pow((p.x - 0.74) / 0.24, 2.0)) * exp(-pow(p.y / 0.22, 2.0));
  // Keep it ahead/around bow, not deep inside hull.
  bowWave *= smoothstep(0.75, 1.05, d);
  float bowAlpha = bowWave * 0.45;

  // Warm light of the lantern on the water, at the stern on the left.
  float lanternDist = length(p - vec2(-0.58, 0.0));
  float lanternGlow = exp(-pow(lanternDist / 0.30, 2.0));
  float warmAlpha = lanternGlow * 0.38;

  // Fade to nothing well before the edge of the plane.
  float edgeX = 1.0 - smoothstep(0.72, 1.04, abs(p.x));
  float edgeZ = 1.0 - smoothstep(0.70, 1.02, abs(p.y));
  float edgeFade = edgeX * edgeZ;

  float aWhite = clamp(ringAlpha + ring2Alpha + bowAlpha, 0.0, 1.0);
  float aWarm = clamp(warmAlpha, 0.0, 1.0);

  aWhite *= edgeFade;
  aWarm *= edgeFade;

  float outA = clamp(aWhite + aWarm * (1.0 - aWhite), 0.0, 1.0);
  if (outA < 0.001) {
    discard;
  }

  vec3 white = vec3(0.88, 0.94, 0.97);
  vec3 warm = vec3(1.0, 0.66, 0.36);
  vec3 outC = (white * aWhite + warm * aWarm * (1.0 - aWhite)) / outA;

  gl_FragColor = vec4(outC, outA);
}
`;

function prefersReducedMotion(): boolean {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function createWake(): Wake {
  const geometry = new THREE.PlaneGeometry(2.17, 2.17, 1, 1);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
    },
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -0.09;
  mesh.renderOrder = 1;

  function update(time: number, stretch: number): void {
    const reduceMotion = prefersReducedMotion();
    mesh.scale.set(stretch, 1, 1);
    material.uniforms.uTime.value = reduceMotion ? 0 : time;
  }

  function dispose(): void {
    geometry.dispose();
    material.dispose();
  }

  return { mesh, update, dispose };
}
