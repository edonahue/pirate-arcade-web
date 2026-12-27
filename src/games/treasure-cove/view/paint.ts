import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export function hash(n: number): number {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
}

export function painted(
  geometry: THREE.BufferGeometry,
  colour: number | ((y: number, triangle: number) => number),
  jitter = 0,
  seed = 1,
): THREE.BufferGeometry {
  const geo = geometry.index ? geometry.toNonIndexed() : geometry;
  geo.deleteAttribute("uv");

  const position = geo.getAttribute("position") as THREE.BufferAttribute;
  const vertexCount = position.count;
  const colors = new Float32Array(vertexCount * 3);
  const tint = new THREE.Color();

  for (let firstCorner = 0; firstCorner < vertexCount; firstCorner += 3) {
    const i0 = firstCorner;
    const i1 = firstCorner + 1;
    const i2 = firstCorner + 2;
    const triangle = firstCorner / 3;
    const meanY =
      (position.getY(i0) + position.getY(i1) + position.getY(i2)) / 3;
    const hex = typeof colour === "function" ? colour(meanY, triangle) : colour;
    tint.set(hex);

    const factor = 1 + (hash(firstCorner + seed) - 0.5) * jitter;
    const r = tint.r * factor;
    const g = tint.g * factor;
    const b = tint.b * factor;

    colors[i0 * 3] = r;
    colors[i0 * 3 + 1] = g;
    colors[i0 * 3 + 2] = b;
    colors[i1 * 3] = r;
    colors[i1 * 3 + 1] = g;
    colors[i1 * 3 + 2] = b;
    colors[i2 * 3] = r;
    colors[i2 * 3 + 1] = g;
    colors[i2 * 3 + 2] = b;
  }

  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

export function joined(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  for (const part of parts) {
    for (const name of Object.keys(part.attributes)) {
      if (name !== "position" && name !== "normal" && name !== "color") {
        part.deleteAttribute(name);
      }
    }
  }

  const merged = mergeGeometries(parts, false);
  for (const part of parts) {
    part.dispose();
  }

  if (merged === null) {
    throw new Error("joined: mergeGeometries returned null");
  }

  return merged;
}
