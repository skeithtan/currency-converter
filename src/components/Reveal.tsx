import type { ReactNode, Ref } from "react";
import { usePresence } from "../hooks/usePresence.ts";
import { DUR_SLOW_MS } from "../utils/motion.ts";
import styles from "./Reveal.module.css";

/**
 * Opens and folds its content in place: the row grows from nothing while it
 * fades in, so what is below glides instead of jumping. Any space around the
 * content belongs inside it, or it would not fold away.
 */
export function Reveal({ show, contentRef, children }: RevealProps) {
  const phase = usePresence(show, DUR_SLOW_MS);
  if (phase === "hidden") return null;
  return (
    <div className={styles.reveal} data-phase={phase} inert={!show}>
      <div className={styles.fold}>
        <div ref={contentRef}>{children}</div>
      </div>
    </div>
  );
}

interface RevealProps {
  show: boolean;
  /** The content at its full height, even while it is still folded. */
  contentRef?: Ref<HTMLDivElement>;
  children: ReactNode;
}
