export type Phase = "menu" | "playing" | "paused" | "game-over";

export interface GameState {
  gameId: string;
  phase: Phase;
  score: number;
  [key: string]: string | number | boolean | null;
}

declare global {
  interface Window {
    __pa_game_state_json?: string;
  }
}

export function publishState(state: GameState): void {
  window.__pa_game_state_json = JSON.stringify({
    ...state,
    updatedAt: Date.now(),
  });
}
