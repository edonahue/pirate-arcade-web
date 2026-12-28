export const WAVES: readonly (readonly [number, number, number, number])[] = [
  [0.24, 0.42, 0.9, 1.05],
  [0.13, -0.75, 1.25, 1.45],
  [0.07, 1.9, 1.1, 2.1],
  [0.035, -2.6, 2.4, 2.9],
];

export function waveAt(x: number, z: number, time: number): number {
  let h = 0;
  for (const [height, kx, kz, speed] of WAVES) {
    h += height * Math.sin(kx * x + kz * z + speed * time);
  }
  return h;
}

export const WAVES_GLSL = `float waveAt(vec2 p, float time) {
  return ${WAVES.map(
    ([height, kx, kz, speed]) =>
      `${height} * sin(${kx} * p.x + ${kz} * p.y + ${speed} * time)`,
  ).join("\n    + ")};
}
`;
