export function setupMenu(on: {
  pause(): void;
  resume(): void;
  restart(): void;
}): { open(): void; close(): void } {
  const pauseButton = document.getElementById("pause");
  const menu = document.getElementById("menu");
  const continueButton = document.getElementById("continue");
  const restartButton = document.getElementById("restart");

  if (pauseButton && pauseButton.dataset.menuBound !== "true") {
    pauseButton.dataset.menuBound = "true";
    pauseButton.addEventListener("click", () => {
      on.pause();
    });
  }

  if (continueButton && continueButton.dataset.menuBound !== "true") {
    continueButton.dataset.menuBound = "true";
    continueButton.addEventListener("click", () => {
      on.resume();
    });
  }

  if (restartButton && restartButton.dataset.menuBound !== "true") {
    restartButton.dataset.menuBound = "true";
    restartButton.addEventListener("click", () => {
      on.restart();
    });
  }

  return {
    open(): void {
      if (menu) {
        menu.hidden = false;
      }
      if (continueButton instanceof HTMLElement) {
        continueButton.focus();
      }
    },
    close(): void {
      if (menu) {
        menu.hidden = true;
      }
      const active = document.activeElement;
      if (active instanceof HTMLElement) {
        if (menu ? menu.contains(active) : false) {
          active.blur();
        } else if (
          !menu &&
          (active.id === "continue" ||
            active.id === "restart" ||
            active.id === "pause")
        ) {
          active.blur();
        }
      }
    },
  };
}
