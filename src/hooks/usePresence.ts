import { useEffect, useState } from "react";
import { fadeDuration } from "../utils/motion.ts";

export type PresencePhase = "hidden" | "entering" | "visible" | "leaving";

/**
 * Keeps something mounted for `ms` after it is no longer wanted, so it can
 * leave the way it came. Wanted again halfway out, it turns around from where
 * it is. What is there from the start does not animate.
 */
export function usePresence(wanted: boolean, ms: number): PresencePhase {
  const [phase, setPhase] = useState<PresencePhase>(
    wanted ? "visible" : "hidden",
  );
  // Set while rendering, so there is never a frame with it missing.
  const next = nextPhase(phase, wanted);
  if (next !== phase) setPhase(next);

  useEffect(() => {
    if (next === "entering") {
      // A whole frame at the starting point, for the transition to begin from.
      // The first callback can still come before that frame is drawn.
      let frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => setPhase("visible"));
      });
      return () => cancelAnimationFrame(frame);
    }
    if (next === "leaving") {
      const timer = setTimeout(() => setPhase("hidden"), fadeDuration(ms));
      return () => clearTimeout(timer);
    }
  }, [next, ms]);

  return next;
}

function nextPhase(phase: PresencePhase, wanted: boolean): PresencePhase {
  if (wanted) {
    if (phase === "hidden") return "entering";
    return phase === "leaving" ? "visible" : phase;
  }
  return phase === "hidden" ? "hidden" : "leaving";
}
