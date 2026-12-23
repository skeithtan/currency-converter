import {
  type CSSProperties,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { splitAmount } from "../utils/amountCells.ts";
import {
  DUR_BASE_MS,
  EASE_OUT,
  EASE_STANDARD,
  fadeDuration,
  prefersReducedMotion,
} from "../utils/motion.ts";
import styles from "./Amount.module.css";

/** How long an amount stays lit after its last change, before it settles. */
const LIT_MS = 600;
const ROLL_MS = 480;
const DIGITS = [..."0123456789"].join("\n");

/**
 * A formatted amount that shows itself changing: each digit rolls to its new
 * value and the whole amount lights up for a moment. Never on arrival, only
 * when it changes. Decorative: the row's button names the amount.
 */
export function Amount({ text, delay = 0 }: AmountProps) {
  const split = useMemo(() => splitAmount(text), [text]);
  const rootRef = useRef<HTMLSpanElement>(null);
  const leadRef = useRef<HTMLSpanElement>(null);
  const digitsRef = useRef<HTMLSpanElement>(null);
  const goneRef = useRef<HTMLSpanElement>(null);
  const [isLit, setIsLit] = useState(false);
  const [lastText, setLastText] = useState(text);
  if (lastText !== text) {
    setLastText(text);
    setIsLit(true);
  }

  // Each change starts the wait again, so an amount that keeps changing stays
  // lit until it rests.
  // biome-ignore lint/correctness/useExhaustiveDependencies: restarts with every new text
  useEffect(() => {
    if (!isLit) return;
    const timer = setTimeout(() => setIsLit(false), LIT_MS + delay);
    return () => clearTimeout(timer);
  }, [isLit, text, delay]);

  // Digits already there roll by themselves (CSS). This handles the left end,
  // where an amount grows or shrinks and the sign has to move over.
  const lastRef = useRef<{ chars: string; width: number } | null>(null);
  useLayoutEffect(() => {
    const last = lastRef.current;
    const digits = digitsRef.current;
    if (!split || !digits) {
      lastRef.current = null;
      return;
    }
    const chars = split.cells.map(({ char }) => char).join("");
    const width = digits.offsetWidth;
    lastRef.current = { chars, width };
    if (!last || last.chars === chars || !digits.animate) return;

    if (prefersReducedMotion()) {
      rootRef.current?.animate([{ opacity: 0.3 }, { opacity: 1 }], {
        duration: fadeDuration(DUR_BASE_MS),
      });
      return;
    }
    if (last.width !== width) {
      leadRef.current?.animate(
        [{ translate: `${width - last.width}px 0` }, { translate: "0 0" }],
        { duration: ROLL_MS, delay, easing: EASE_OUT, fill: "backwards" },
      );
    }
    const cells = [...digits.querySelectorAll<HTMLElement>("[data-cell]")];
    for (const cell of cells.slice(0, chars.length - last.chars.length)) {
      cell.animate([{ opacity: 0, translate: "0 0.5em" }, {}], {
        duration: ROLL_MS,
        delay,
        easing: EASE_OUT,
        fill: "backwards",
      });
    }
    const gone = goneRef.current;
    const goneCount = last.chars.length - chars.length;
    if (gone && goneCount > 0) {
      gone.textContent = last.chars.slice(0, goneCount);
      gone
        .animate([{ opacity: 1 }, { opacity: 0, translate: "0 -0.5em" }], {
          duration: DUR_BASE_MS,
          delay,
          easing: EASE_STANDARD,
          fill: "both",
        })
        .finished.then(() => {
          gone.textContent = "";
        })
        .catch(() => {});
    }
  }, [split, delay]);

  return (
    <span
      ref={rootRef}
      className={styles.amount}
      data-changed={isLit || undefined}
      style={{ "--amount-delay": `${delay}ms` } as CSSProperties}
      aria-hidden="true"
    >
      {split ? (
        <>
          <span ref={leadRef}>{split.lead}</span>
          <span ref={digitsRef} className={styles.digits}>
            <span ref={goneRef} className={styles.gone} />
            {split.cells.map(({ key, char, isDigit }) =>
              isDigit ? (
                <span key={key} className={styles.digit} data-cell="">
                  <span
                    className={styles.strip}
                    style={{ "--digit": char } as CSSProperties}
                  >
                    {DIGITS}
                  </span>
                </span>
              ) : (
                <span key={key} data-cell="">
                  {char}
                </span>
              ),
            )}
          </span>
          <span>{split.tail}</span>
        </>
      ) : (
        <span className={styles.whole}>{text}</span>
      )}
    </span>
  );
}

interface AmountProps {
  text: string;
  /** Holds the change back, so that a list of amounts changes as a wave. */
  delay?: number;
}
