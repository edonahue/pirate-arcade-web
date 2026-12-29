export const WAVES: readonly (readonly [number, number, number, number])[] = [
  [0.42, 0.05, 0.13, 0.9],
  [0.24, -0.16, 0.21, 1.3],
  [0.12, 0.34, 0.3, 1.9],
];

export function waveAt(x: number, s: number, time: number): number {
  let h = 0;
  for (const [height, kx, ks, speed] of WAVES) {
    h += height * Math.sin(kx * x + ks * s + speed * time);
  }
  return h;
}

export const WAVES_GLSL = `float waveAt(vec2 p, float time) {
  return ${WAVES.map(
    ([height, kx, ks, speed]) =>
      `${height} * sin(${kx} * p.x + ${ks} * p.y + ${speed} * time)`,
  ).join("\n    + ")};
}
`;
