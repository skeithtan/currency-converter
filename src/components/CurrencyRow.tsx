import {
  type ChangeEvent,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useCloseRequest } from "../hooks/useCloseRequest.ts";
import {
  ROW_ITEM_ATTRIBUTE,
  type RowGestureState,
} from "../hooks/useRowGestures.ts";
import {
  DUR_BASE_MS,
  EASE_LEAVE,
  EASE_STANDARD,
  fadeDuration,
  prefersReducedMotion,
} from "../utils/motion.ts";
import {
  draftToNumber,
  formatDraft,
  getNumberSymbols,
  parseDraft,
  positionAfterSignificant,
  shiftDecimal,
  significantBefore,
} from "../utils/amountInput.ts";
import { needsOwnLine, widthInEms } from "../utils/amountCells.ts";
import type { AmountFormatter } from "../utils/currencyFormat.ts";
import { openKeyboardNear } from "../utils/focusAndOpenKeyboard.ts";
import type { Ground } from "../utils/grounds.ts";
import { keepAboveKeyboard } from "../utils/keepAboveKeyboard.ts";
import { onKeyboardDismissed } from "../utils/onKeyboardDismissed.ts";
import { Amount } from "./Amount.tsx";
import styles from "./CurrencyRow.module.css";
import { GLIDING_ITEM_ATTRIBUTE } from "./GlidingList.tsx";
import { TrashIcon } from "./icons.tsx";
import { Reveal } from "./Reveal.tsx";

// Long enough for a tap on a k/M chip to land before the blur commits.
const COMMIT_DELAY_MS = 150;
const SLIDE_OUT_MS = 220;
// Between a tile being swiped and the capsule that grows in the space it left.
const REMOVE_GAP_PX = 8;

const MULTIPLIERS = [
  { label: "k", word: "thousand", places: 3, description: "times 1,000" },
  { label: "M", word: "million", places: 6, description: "times 1,000,000" },
] as const;

export function CurrencyRow({
  code,
  emoji,
  ground,
  name,
  value,
  subtitle,
  formatter,
  wholeUnits,
  offerMultipliers,
  isPending,
  isEditing,
  tileWidth,
  changeDelay,
  gesture,
  removeFrom,
  onPointerDown,
  shouldSuppressClick,
  onStartEditing,
  onFinishEditing,
  onMoveBy,
  onRequestRemove,
  onRemoved,
}: CurrencyRowProps) {
  const itemRef = useRef<HTMLLIElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const removeRef = useRef<HTMLDivElement>(null);
  const subtitleRef = useRef<HTMLSpanElement>(null);
  const chipsRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const handOffRef = useRef<((input: HTMLInputElement | null) => void) | null>(
    null,
  );
  const commitTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const finishedRef = useRef(false);
  const caretRef = useRef<number | null>(null);
  const [draft, setDraft] = useState("");
  const symbols = useMemo(() => getNumberSymbols(), []);

  const numericValue = value == null ? Number.NaN : Number.parseFloat(value);
  const hasValue = Number.isFinite(numericValue);
  const formatted = hasValue ? formatter.format(numericValue) : "";
  const display = formatDraft(draft, symbols);
  const placeholder = hasValue
    ? formatDraft(
        parseDraft(
          wholeUnits ? String(Math.round(numericValue)) : String(numericValue),
          symbols,
        ),
        symbols,
      )
    : "0";
  const symbol = formatter.symbol ?? "";
  // The amount being replaced still counts while a new one is typed, or the
  // tile would close up under the first digit.
  const hasOwnLine = [placeholder, isEditing ? display : ""].some((edited) =>
    needsOwnLine({ shown: formatted, edited, symbol }, tileWidth),
  );

  // Move focus into the field once it has rendered, keeping the keyboard that
  // the tap opened, and keep the row above the keyboard while editing.
  useLayoutEffect(() => {
    if (!isEditing) return;
    const input = inputRef.current;
    if (handOffRef.current) {
      handOffRef.current(input);
      handOffRef.current = null;
    } else {
      input?.focus({ preventScroll: true });
    }
    // The chips are still folded, but will need their room.
    const stopKeepingAboveKeyboard = rowRef.current
      ? keepAboveKeyboard(rowRef.current, chipsRef.current?.offsetHeight)
      : undefined;
    // Putting the keyboard away ends the edit, as it does on iOS.
    const stopWatchingKeyboard = onKeyboardDismissed(() => input?.blur());
    // A commit still pending here (the user tapped another row) must run, so
    // the timer is left alone.
    return () => {
      stopWatchingKeyboard();
      stopKeepingAboveKeyboard?.();
    };
  }, [isEditing]);

  // Back without an on-screen keyboard to put away first.
  useCloseRequest(isEditing, commit);

  // Restore the caret after the draft is regrouped.
  useLayoutEffect(() => {
    const caret = caretRef.current;
    const input = inputRef.current;
    if (caret === null || !input) return;
    caretRef.current = null;
    if (document.activeElement === input) input.setSelectionRange(caret, caret);
  });

  useEffect(() => () => clearTimeout(commitTimerRef.current), []);

  // The line under the code says something else while editing, or once another
  // row sets the amounts. The new words fade in rather than switch.
  const shownSubtitle = isEditing ? name : subtitle;
  const lastSubtitleRef = useRef(shownSubtitle);
  useLayoutEffect(() => {
    if (lastSubtitleRef.current === shownSubtitle) return;
    lastSubtitleRef.current = shownSubtitle;
    subtitleRef.current?.animate?.([{ opacity: 0 }, { opacity: 1 }], {
      duration: fadeDuration(DUR_BASE_MS),
      easing: EASE_STANDARD,
    });
  }, [shownSubtitle]);

  // Being deleted: the tile flies on from where the swipe left it, and the
  // capsule behind it spreads and fades. The others close the gap once it is
  // gone. The last frames are held until then, so it never flashes back.
  const onRemovedRef = useRef(onRemoved);
  useEffect(() => {
    onRemovedRef.current = onRemoved;
  });
  useLayoutEffect(() => {
    if (removeFrom === undefined) return;
    const item = itemRef.current;
    const tile = rowRef.current;
    if (!item || !tile?.animate) {
      onRemovedRef.current();
      return;
    }

    let cancelled = false;
    const duration = fadeDuration(SLIDE_OUT_MS);
    const animations = [
      item.animate(
        [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }],
        {
          duration,
          fill: "forwards",
        },
      ),
    ];
    if (!prefersReducedMotion()) {
      const timing: KeyframeAnimationOptions = {
        duration,
        easing: EASE_LEAVE,
        fill: "forwards",
      };
      animations.push(
        tile.animate(
          [
            { translate: `${removeFrom}px 0` },
            { translate: "calc(-100% - 32px) 0" },
          ],
          timing,
        ),
      );
      if (removeFrom < 0 && removeRef.current) {
        animations.push(
          removeRef.current.animate(
            [{ clipPath: capsule(removeFrom) }, { clipPath: capsule() }],
            timing,
          ),
        );
      }
    }
    Promise.all(animations.map(({ finished }) => finished))
      .then(() => {
        if (!cancelled) onRemovedRef.current();
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [removeFrom]);

  function startEditing() {
    if (shouldSuppressClick()) return;
    if (buttonRef.current) {
      handOffRef.current = openKeyboardNear(buttonRef.current);
    }
    finishedRef.current = false;
    setDraft("");
    onStartEditing();
  }

  // Each edit ends exactly once, whether by Enter, Escape or blur, even if
  // the field also reports a blur as it goes away.
  function finish(value: number | undefined) {
    clearTimeout(commitTimerRef.current);
    if (finishedRef.current) return;
    finishedRef.current = true;
    onFinishEditing(value);
  }

  function commit() {
    finish(draftToNumber(draft));
  }

  function cancel() {
    finish(undefined);
  }

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const next = parseDraft(input.value, symbols);
    const before = significantBefore(
      input.value,
      input.selectionStart ?? input.value.length,
      symbols,
    );
    caretRef.current = positionAfterSignificant(
      formatDraft(next, symbols),
      before,
      symbols,
    );
    setDraft(next);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      commit();
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancel();
    }
  }

  function multiply(places: number) {
    clearTimeout(commitTimerRef.current);
    if (draft === "") return;
    const next = shiftDecimal(draft, places);
    caretRef.current = formatDraft(next, symbols).length;
    setDraft(next);
    inputRef.current?.focus({ preventScroll: true });
  }

  function handleButtonKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Delete") {
      event.preventDefault();
      onRequestRemove();
    } else if (
      event.altKey &&
      (event.key === "ArrowUp" || event.key === "ArrowDown")
    ) {
      event.preventDefault();
      onMoveBy(event.key === "ArrowUp" ? -1 : 1);
    }
  }

  const itemClassName = [
    styles.item,
    gesture.dragging && !gesture.lifted && styles.shifting,
    gesture.lifted && styles.lifted,
  ]
    .filter(Boolean)
    .join(" ");
  const itemStyle: CSSProperties | undefined = gesture.offset
    ? { transform: `translateY(${gesture.offset}px)` }
    : undefined;
  // While being deleted, the tile stays where the swipe left it, with no
  // transition of its own to pull it back before the animation above starts.
  const isRemoving = removeFrom !== undefined;
  const swipeX = isRemoving ? removeFrom : gesture.swipeOffset;
  const isArmed = gesture.swipeArmed || (isRemoving && removeFrom < 0);
  const isFollowing = gesture.swiping || isRemoving || undefined;
  const capsuleWidth = Math.max(0, -swipeX - REMOVE_GAP_PX);

  return (
    <li
      ref={itemRef}
      className={itemClassName}
      style={itemStyle}
      data-ground={ground}
      onPointerDown={isEditing ? undefined : onPointerDown}
      {...{ [ROW_ITEM_ATTRIBUTE]: "", [GLIDING_ITEM_ATTRIBUTE]: code }}
    >
      <div
        ref={removeRef}
        className={styles.remove}
        style={{ clipPath: capsule(swipeX) }}
        data-swiping={isFollowing}
        data-armed={isArmed || undefined}
        aria-hidden="true"
      >
        <span
          className={styles.removeLabel}
          style={{ translate: `calc(50% - ${capsuleWidth / 2}px) 0` }}
        >
          <TrashIcon size={20} />
          <span className={styles.removeWord}>
            <span>Delete</span>
          </span>
        </span>
      </div>
      <div
        ref={rowRef}
        className={styles.tile}
        style={swipeX ? { translate: `${swipeX}px 0` } : undefined}
        data-swiping={isFollowing}
        data-editing={isEditing || undefined}
        data-own-line={hasOwnLine || undefined}
      >
        <span className={styles.well} />
        <div className={styles.main}>
          <span className={styles.flag} aria-hidden="true">
            {emoji ?? "💰"}
          </span>
          {/* The button over the tile says all of this when it is there. */}
          <span className={styles.label} aria-hidden={!isEditing}>
            <span className={styles.code}>{code}</span>
            <span ref={subtitleRef} className={styles.subtitle}>
              {shownSubtitle}
            </span>
          </span>
          {isEditing ? (
            <label
              className={styles.field}
              style={widths({
                "--symbol-ems": symbol,
                "--typed-ems": display,
                "--placeholder-ems": placeholder,
              })}
            >
              <span className="visually-hidden">Amount in {name}</span>
              {formatter.symbol && (
                <span className={styles.symbol} aria-hidden="true">
                  {formatter.symbol}
                </span>
              )}
              <input
                ref={inputRef}
                className={styles.input}
                type="text"
                inputMode="decimal"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="done"
                value={display}
                placeholder={placeholder}
                onChange={handleChange}
                onKeyDown={handleKeyDown}
                onFocus={() => clearTimeout(commitTimerRef.current)}
                onBlur={() => {
                  if (finishedRef.current) return;
                  commitTimerRef.current = setTimeout(commit, COMMIT_DELAY_MS);
                }}
              />
            </label>
          ) : (
            <span
              className={`${styles.figure} ${isPending ? styles.pending : ""}`}
              style={widths({ "--amount-ems": formatted })}
            >
              {hasValue && <Amount text={formatted} delay={changeDelay} />}
            </span>
          )}
          {!isEditing && !hasValue && isPending && (
            <span className={styles.awaited} />
          )}
        </div>
        <Reveal show={isEditing && offerMultipliers} contentRef={chipsRef}>
          <div className={styles.chips}>
            {MULTIPLIERS.map(({ label, word, places, description }) => (
              <button
                key={label}
                type="button"
                className={styles.chip}
                aria-label={`${word}, ${description}`}
                aria-disabled={draft === ""}
                // Keep focus, and the keyboard, in the amount field.
                onPointerDown={(event) => event.preventDefault()}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => multiply(places)}
              >
                {label} <span className={styles.chipWord}>{word}</span>
              </button>
            ))}
          </div>
        </Reveal>
        {!isEditing && (
          <button
            ref={buttonRef}
            type="button"
            className={styles.press}
            data-code={code}
            aria-keyshortcuts="Delete Alt+ArrowUp Alt+ArrowDown"
            aria-label={[
              name,
              formatted || "no amount",
              subtitle !== name && subtitle,
            ]
              .filter(Boolean)
              .join(", ")}
            onClick={startEditing}
            onKeyDown={handleButtonKeyDown}
          />
        )}
      </div>
    </li>
  );
}

/**
 * The part of the delete layer that shows: a capsule as wide as the space a
 * tile swiped to `offset` leaves, less the gap, or all of it.
 */
function capsule(offset?: number): string {
  const left =
    offset === undefined
      ? "0px"
      : `calc(100% - ${Math.max(0, -offset - REMOVE_GAP_PX)}px)`;
  return `inset(0px 0px 0px ${left} round var(--radius-tile))`;
}

/** How wide each text is, for the styles to choose a size that fits. */
function widths(texts: Record<`--${string}`, string>): CSSProperties {
  return Object.fromEntries(
    Object.entries(texts).map(([name, text]) => [name, widthInEms(text)]),
  );
}

interface CurrencyRowProps {
  code: string;
  emoji?: string;
  ground?: Ground;
  name: string;
  value?: string;
  /** The rate against the row last typed into, or the currency's name. */
  subtitle: string;
  formatter: AmountFormatter;
  wholeUnits: boolean;
  offerMultipliers: boolean;
  /** Another row's amount is being converted into this one. */
  isPending: boolean;
  isEditing: boolean;
  /** Holds back this row's change of amount, in milliseconds. */
  changeDelay: number;
  /** The width all tiles share, in pixels. */
  tileWidth: number;
  gesture: RowGestureState;
  /**
   * Set when the row is being deleted: the horizontal offset its slide-out
   * animation starts from (where the swipe left it, or 0).
   */
  removeFrom?: number;
  onPointerDown(event: PointerEvent<HTMLElement>): void;
  shouldSuppressClick(): boolean;
  onStartEditing(): void;
  /** Called with the new amount, or undefined when nothing was entered. */
  onFinishEditing(value: number | undefined): void;
  onMoveBy(delta: -1 | 1): void;
  /** The Delete key was pressed on the row. */
  onRequestRemove(): void;
  /** The delete animation has finished; the row can go. */
  onRemoved(): void;
}
