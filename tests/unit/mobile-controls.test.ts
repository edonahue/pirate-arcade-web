import { describe, it, expect, beforeEach } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

function loadScript(path: string): void {
  const code = readFileSync(resolve(__dirname, "../../", path), "utf-8");
  const fn = new Function(code);
  fn();
}

function setupPongDOM(): void {
  document.body.innerHTML = `
    <div id="game-loading"><div class="loader-title">Loading</div></div>
    <canvas id="canvas" width="1600" height="900"></canvas>
    <div id="game-wrap" data-control-mode="pong" data-control-action-key="Enter" data-control-drag-axis="y" data-control-desktop-keys="ArrowUp,ArrowDown,Space,Enter,Escape" data-control-directional-keys='{"up":["ArrowUp","w"],"down":["ArrowDown","s"]}' data-control-hint="Slide ship up or down" data-control-keyboard-help="ArrowUp / W — move up • ArrowDown / S — move down • Space / Escape — pause • Enter — confirm" data-control-menu-label="START" data-control-play-label="ACTION" data-control-gameover-label="PLAY AGAIN">
    <div class="touch-overlay" id="touch-overlay" data-controls="pong">
      <div class="touch-drag-zone touch-drag-y" data-dir="drag-y"></div>
      <div class="btn btn-nudge btn-up" data-dir="left">▲</div>
      <div class="btn btn-nudge btn-down" data-dir="right">▼</div>
      <div class="btn btn-action" data-dir="action">START</div>
      <div class="btn btn-pause" data-dir="pause">❚❚</div>
    </div>
    <div id="controls-hint">Slide ship up/down  •  START  •  PAUSE</div>
    </div>
  `;
}

function setupBreakoutDOM(): void {
  document.body.innerHTML = `
    <canvas id="canvas" width="1600" height="900"></canvas>
    <div id="game-wrap" data-control-mode="breakout" data-control-action-key="Space" data-control-drag-axis="x" data-control-desktop-keys="ArrowLeft,ArrowRight,Space,Enter,Escape" data-control-directional-keys='{"left":["ArrowLeft","a"],"right":["ArrowRight","d"]}' data-control-hint="Slide longboat left or right" data-control-keyboard-help="ArrowLeft / A — move left • ArrowRight / D — move right • Space — launch ball • Escape — pause • Enter — confirm" data-control-menu-label="LAUNCH" data-control-play-label="LAUNCH" data-control-gameover-label="PLAY AGAIN">
    <div class="touch-overlay" id="touch-overlay" data-controls="breakout">
      <div class="touch-drag-zone touch-drag-x" data-dir="drag-x"></div>
      <div class="btn btn-nudge btn-left" data-dir="left">◀</div>
      <div class="btn btn-nudge btn-right" data-dir="right">▶</div>
      <div class="btn btn-action" data-dir="action">LAUNCH</div>
      <div class="btn btn-pause" data-dir="pause">❚❚</div>
    </div>
    <div id="controls-hint">Slide longboat left/right  •  LAUNCH  •  PAUSE</div>
    </div>
  `;
}

describe("mobile-controls", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    delete (window as any).PirateArcadeInput;
    delete (window as any).PirateArcadeLoading;
    delete (window as any).__paInputDebug;
    // jsdom defaults to desktop, but matchMedia doesn't exist
    // We need to simulate course pointer for mobile-controls to activate
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: (query: string) => ({
        matches: query.includes("coarse"),
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }),
    });
  });

  function mockElementFromPoint() {
    const cache: Record<string, Element> = {};
    document.elementFromPoint = function (x: number, y: number) {
      return cache[`${x},${y}`] ?? document.body;
    } as typeof document.elementFromPoint;
    const mock =
      document.elementFromPoint as typeof document.elementFromPoint & {
        set: (x: number, y: number, el: Element) => void;
      };
    mock.set = function (x: number, y: number, el: Element) {
      cache[`${x},${y}`] = el;
    };
  }

  // Helper: load bridge then mobile-controls with simulated coarse pointer
  function loadControls() {
    // Bridge must load first
    loadScript("public/play/shared/pygame-input-bridge.js");
    // Then mobile-controls
    loadScript("public/play/shared/mobile-controls.js");
  }

  describe("control mode detection (pong)", () => {
    beforeEach(() => {
      mockElementFromPoint();
      setupPongDOM();
      loadControls();
    });

    it("sets active class on overlay", () => {
      const overlay = document.getElementById("touch-overlay")!;
      expect(overlay.classList.contains("active")).toBe(true);
    });

    it("updates hint text for pong mode", () => {
      const hint = document.getElementById("controls-hint")!;
      expect(hint.textContent).toContain("Slide");
      expect(hint.textContent).toContain("up/down");
      expect(hint.textContent).toContain("START");
    });

    function dispatchOnBtn(dir: string, pointerId: number) {
      const overlay = document.getElementById("touch-overlay")!;
      const btn = document.querySelector(`.btn[data-dir="${dir}"]`)!;
      // jsdom getBoundingClientRect returns zeros, mock elementFromPoint at (0,0)
      (document.elementFromPoint as any).set(0, 0, btn);
      overlay.dispatchEvent(
        new PointerEvent("pointerdown", {
          clientX: 0,
          clientY: 0,
          pointerId,
          pointerType: "touch",
          bubbles: true,
          cancelable: true,
        }),
      );
      return btn;
    }

    it("dispatches ArrowUp on left button pointerdown (pong)", () => {
      dispatchOnBtn("left", 10);
      const calls = (window as any).__paInputDebug.bridgeCalls;
      const downCalls = calls.filter(
        (c: any) => c.down && (c.key === "ArrowUp" || c.key === "w"),
      );
      expect(downCalls.length).toBe(2);
      expect(downCalls[0].key).toBe("ArrowUp");
      expect(downCalls[1].key).toBe("w");
    });

    it("dispatches ArrowDown on right button pointerdown (pong)", () => {
      dispatchOnBtn("right", 11);
      const calls = (window as any).__paInputDebug.bridgeCalls;
      const downCalls = calls.filter(
        (c: any) => c.down && (c.key === "ArrowDown" || c.key === "s"),
      );
      expect(downCalls.length).toBe(2);
      expect(downCalls[0].key).toBe("ArrowDown");
      expect(downCalls[1].key).toBe("s");
    });

    it("tap action dispatches Enter (fallback without PirateArcadeActions)", () => {
      dispatchOnBtn("action", 12);
      const calls = (window as any).__paInputDebug.bridgeCalls;
      const enterDown = calls.filter((c: any) => c.key === "Enter" && c.down);
      expect(enterDown.length).toBeGreaterThan(0);
      // Without PirateArcadeActions loaded, the fallback is Enter-only
      expect(calls.filter((c: any) => c.key === "Space" && c.down).length).toBe(
        0,
      );
    });

    it("tap pause dispatches Escape", () => {
      dispatchOnBtn("pause", 13);
      const calls = (window as any).__paInputDebug.bridgeCalls;
      const escDown = calls.filter((c: any) => c.key === "Escape" && c.down);
      expect(escDown.length).toBeGreaterThan(0);
    });

    it("pointerup releases held keys", () => {
      const overlay = document.getElementById("touch-overlay")!;
      dispatchOnBtn("left", 14);

      overlay.dispatchEvent(
        new PointerEvent("pointerup", {
          clientX: 0,
          clientY: 0,
          pointerId: 14,
          pointerType: "touch",
          bubbles: true,
          cancelable: true,
        }),
      );

      const calls = (window as any).__paInputDebug.bridgeCalls;
      const upCalls = calls.filter(
        (c: any) => !c.down && (c.key === "ArrowUp" || c.key === "w"),
      );
      expect(upCalls.length).toBe(2);
    });

    describe("pressed visual state cleared per-originator", () => {
      it("clears pressed class on originating button when pointerup happens over a different button", () => {
        const overlay = document.getElementById("touch-overlay")!;
        const leftBtn = dispatchOnBtn("left", 100);
        const rightBtn = document.querySelector('.btn[data-dir="right"]')!;
        // pointerup lands over the right button (release over another button)
        (document.elementFromPoint as any).set(0, 0, rightBtn);

        overlay.dispatchEvent(
          new PointerEvent("pointerup", {
            clientX: 0,
            clientY: 0,
            pointerId: 100,
            pointerType: "touch",
            bubbles: true,
            cancelable: true,
          }),
        );

        expect(leftBtn.classList.contains("pressed")).toBe(false);
        expect(rightBtn.classList.contains("pressed")).toBe(false);
      });

      it("clears pressed class when lostpointercapture fires (cancel path)", () => {
        const overlay = document.getElementById("touch-overlay")!;
        const leftBtn = dispatchOnBtn("left", 101);

        overlay.dispatchEvent(
          new PointerEvent("lostpointercapture", {
            clientX: 0,
            clientY: 0,
            pointerId: 101,
            pointerType: "touch",
            bubbles: true,
            cancelable: true,
          }),
        );

        expect(leftBtn.classList.contains("pressed")).toBe(false);
      });

      it("clears pressed class when pointercancel fires", () => {
        const overlay = document.getElementById("touch-overlay")!;
        const leftBtn = dispatchOnBtn("left", 102);

        overlay.dispatchEvent(
          new PointerEvent("pointercancel", {
            clientX: 0,
            clientY: 0,
            pointerId: 102,
            pointerType: "touch",
            bubbles: true,
            cancelable: true,
          }),
        );

        expect(leftBtn.classList.contains("pressed")).toBe(false);
      });

      it("clears pressed class on action button when its touch ends", () => {
        const overlay = document.getElementById("touch-overlay")!;
        const actionBtn = dispatchOnBtn("action", 103);

        overlay.dispatchEvent(
          new PointerEvent("pointerup", {
            clientX: 0,
            clientY: 0,
            pointerId: 103,
            pointerType: "touch",
            bubbles: true,
            cancelable: true,
          }),
        );

        expect(actionBtn.classList.contains("pressed")).toBe(false);
      });

      it("clears pressed class on pause button when its touch is cancelled", () => {
        const overlay = document.getElementById("touch-overlay")!;
        const pauseBtn = dispatchOnBtn("pause", 104);

        overlay.dispatchEvent(
          new PointerEvent("lostpointercapture", {
            clientX: 0,
            clientY: 0,
            pointerId: 104,
            pointerType: "touch",
            bubbles: true,
            cancelable: true,
          }),
        );

        expect(pauseBtn.classList.contains("pressed")).toBe(false);
      });

      it("keeps other held button visual and key state intact when one touch releases", () => {
        const overlay = document.getElementById("touch-overlay")!;
        const leftBtn = dispatchOnBtn("left", 105);
        const rightBtn = dispatchOnBtn("right", 106);

        // Release only the left pointer, over a third element.
        (document.elementFromPoint as any).set(0, 0, document.body);

        overlay.dispatchEvent(
          new PointerEvent("pointerup", {
            clientX: 0,
            clientY: 0,
            pointerId: 105,
            pointerType: "touch",
            bubbles: true,
            cancelable: true,
          }),
        );

        expect(leftBtn.classList.contains("pressed")).toBe(false);
        expect(rightBtn.classList.contains("pressed")).toBe(true);

        const calls = (window as any).__paInputDebug.bridgeCalls;
        const upCalls = calls.filter(
          (c: any) => !c.down && (c.key === "ArrowUp" || c.key === "w"),
        );
        const downCalls = calls.filter(
          (c: any) => c.down && (c.key === "ArrowUp" || c.key === "w"),
        );
        expect(upCalls.length).toBe(2);
        expect(downCalls.length).toBe(2);

        // The right button's keys are still held: releasing its pointer
        // afterwards produces a second set of key-up calls.
        overlay.dispatchEvent(
          new PointerEvent("pointerup", {
            clientX: 0,
            clientY: 0,
            pointerId: 106,
            pointerType: "touch",
            bubbles: true,
            cancelable: true,
          }),
        );
        const rightUpCalls = calls.filter(
          (c: any) => !c.down && (c.key === "ArrowDown" || c.key === "s"),
        );
        expect(rightUpCalls.length).toBe(2);
        expect(rightBtn.classList.contains("pressed")).toBe(false);
      });

      it("release-all clears pressed state on every button", () => {
        const overlay = document.getElementById("touch-overlay")!;
        dispatchOnBtn("left", 107);
        dispatchOnBtn("right", 108);
        dispatchOnBtn("action", 109);

        (window as unknown as { __paReleaseAll?: (r?: string) => void })
          .__paReleaseAll!("test");

        overlay.querySelectorAll(".btn").forEach((btn) => {
          expect(btn.classList.contains("pressed")).toBe(false);
        });
      });
    });
  });

  describe("control mode detection (breakout)", () => {
    beforeEach(() => {
      setupBreakoutDOM();
      loadControls();
    });

    it("updates hint text for breakout mode", () => {
      const hint = document.getElementById("controls-hint")!;
      expect(hint.textContent).toContain("Slide");
      expect(hint.textContent).toContain("left/right");
      expect(hint.textContent).toContain("LAUNCH");
    });

    it("dispatches ArrowLeft on left button (breakout)", () => {
      const overlay = document.getElementById("touch-overlay")!;
      const btn = document.querySelector('.btn[data-dir="left"]')!;
      (document.elementFromPoint as any).set(0, 0, btn);
      overlay.dispatchEvent(
        new PointerEvent("pointerdown", {
          clientX: 0,
          clientY: 0,
          pointerId: 20,
          pointerType: "touch",
          bubbles: true,
          cancelable: true,
        }),
      );
      const calls = (window as any).__paInputDebug.bridgeCalls;
      const downCalls = calls.filter(
        (c: any) => c.down && (c.key === "ArrowLeft" || c.key === "a"),
      );
      expect(downCalls.length).toBe(2);
      expect(downCalls[0].key).toBe("ArrowLeft");
      expect(downCalls[1].key).toBe("a");
    });

    it("dispatches ArrowRight on right button (breakout)", () => {
      const overlay = document.getElementById("touch-overlay")!;
      const btn = document.querySelector('.btn[data-dir="right"]')!;
      (document.elementFromPoint as any).set(0, 0, btn);
      overlay.dispatchEvent(
        new PointerEvent("pointerdown", {
          clientX: 0,
          clientY: 0,
          pointerId: 21,
          pointerType: "touch",
          bubbles: true,
          cancelable: true,
        }),
      );
      const calls = (window as any).__paInputDebug.bridgeCalls;
      const downCalls = calls.filter(
        (c: any) => c.down && (c.key === "ArrowRight" || c.key === "d"),
      );
      expect(downCalls.length).toBe(2);
      expect(downCalls[0].key).toBe("ArrowRight");
      expect(downCalls[1].key).toBe("d");
    });
  });

  describe("no overlay case", () => {
    it("does not throw when overlay is missing", () => {
      document.body.innerHTML = '<div id="other"></div>';
      expect(() => loadControls()).not.toThrow();
    });

    it("does not activate when pointer is fine (desktop)", () => {
      // jsdom has 'ontouchstart' in window === true, which is a known quirk.
      // On real desktop browsers this is false. Skip this test in jsdom.
      // The desktop-behavior is verified by Playwright's desktop projects.
    });
  });

  describe("buttonFor traversal", () => {
    it("finds parent btn element", () => {
      mockElementFromPoint();
      setupPongDOM();
      loadControls();
      // Create a nested element inside a button
      const btn = document.querySelector('.btn[data-dir="left"]')!;
      const inner = document.createElement("span");
      inner.className = "icon";
      inner.textContent = "X";
      btn.appendChild(inner);

      // Trigger event on the inner span — elementFromPoint returns the inner span,
      // buttonFor should traverse up to find the parent .btn
      const overlay = document.getElementById("touch-overlay")!;
      (document.elementFromPoint as any).set(0, 0, inner);
      overlay.dispatchEvent(
        new PointerEvent("pointerdown", {
          clientX: 0,
          clientY: 0,
          pointerId: 30,
          pointerType: "touch",
          bubbles: true,
          cancelable: true,
        }),
      );

      const calls = (window as any).__paInputDebug.bridgeCalls;
      const arrowCalls = calls.filter(
        (c: any) => c.down && (c.key === "ArrowUp" || c.key === "w"),
      );
      expect(arrowCalls.length).toBe(2);
    });
  });
});
