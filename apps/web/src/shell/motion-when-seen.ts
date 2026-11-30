import { useEffect } from "react";

/**
 * Pauses every endless animation while nobody can be looking at it: the tab is hidden or the window
 * isn't focused. Endless animations keep the browser drawing frames, which makes other windows
 * sharing the graphics card lag. The switch is one attribute on the page; each endless animation
 * opts in with `animation-play-state: var(--endless-play-state)` (shell.css).
 */
export function useMotionWhenSeen(): void {
  useEffect(() => {
    const page = document.documentElement;
    const update = (): void => {
      const seen = document.visibilityState === "visible" && document.hasFocus();
      if (seen) page.removeAttribute("data-motion");
      else page.setAttribute("data-motion", "paused");
    };
    update();
    document.addEventListener("visibilitychange", update);
    window.addEventListener("focus", update);
    window.addEventListener("blur", update);
    return () => {
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("focus", update);
      window.removeEventListener("blur", update);
      page.removeAttribute("data-motion");
    };
  }, []);
}
