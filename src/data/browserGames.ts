export type ControlMode = "pong" | "breakout" | "asteroids";

export type BrowserGameStatus = "browser-playable" | "experimental" | "planned";

export interface BrowserGameSpec {
  id: string;
  title: string;
  route: string;
  archivePath: string;
  controlMode: ControlMode;
  canvasWidth: number;
  canvasHeight: number;
  loadingTitle: string;
  touchHint: string;
  cdnVersion: string;
  status: BrowserGameStatus;
}

export const browserGames: BrowserGameSpec[] = [];

export function getBrowserGame(id: string): BrowserGameSpec | undefined {
  return browserGames.find((g) => g.id === id);
}

export function getBrowserGameIds(): string[] {
  return browserGames.map((g) => g.id);
}
