export function moveFor(dx: number, width: number, fieldWidth: number): number {
  if (!(width > 0)) {
    return 0;
  }
  return (dx / width) * fieldWidth * 1.4;
}
