import { useEffect, useMemo, useRef, useState } from "react";
import { useContentWidth } from "../hooks/useContentWidth.ts";
import { useRowGestures } from "../hooks/useRowGestures.ts";
import type { CurrencyRowData } from "../types/CurrencyRowData.ts";
import { describeCrossRate } from "../utils/crossRate.ts";
import { createAmountFormatter } from "../utils/currencyFormat.ts";
import { showsWholeUnits, usesLargeAmounts } from "../utils/currencyScale.ts";
import { getCurrency } from "../utils/currencySearch.ts";
import { SCROLL_CONTAINER_ATTRIBUTE } from "../utils/keepAboveKeyboard.ts";
import type { LoadedRates } from "../utils/rates.ts";
import { moveItem } from "../utils/reorder.ts";
import buttons from "./buttons.module.css";
import styles from "./CurrencyList.module.css";
import { CurrencyRow } from "./CurrencyRow.tsx";
import { GlidingList } from "./GlidingList.tsx";
import { PlusIcon } from "./icons.tsx";

// A new amount spreads from the row it was typed into to its neighbors.
const WAVE_STEP_MS = 30;
const MAX_WAVE_MS = 180;

export function CurrencyList({
  arriving,
  currencyRows,
  anchorCode,
  rates,
  convertingCode,
  onCommitValue,
  onReorder,
  onRemove,
  onManageCurrencies,
}: CurrencyListProps) {
  const [editingCode, setEditingCode] = useState<string | null>(null);
  // The row playing its delete animation, and where that starts from.
  const [removing, setRemoving] = useState<{
    code: string;
    from: number;
  } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  // The header is part of the page until something is under it.
  const [isScrolled, setIsScrolled] = useState(false);
  // Rows that were swept off to the side, and come back from there on Undo.
  const [removedCodes, setRemovedCodes] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const focusCodeRef = useRef<string | null>(null);
  const gestures = useRowGestures<HTMLUListElement>({
    enabled: editingCode === null && removing === null,
    onMove: move,
    onSwipeDelete: (index, offset) => {
      const row = currencyRows[index];
      if (row) setRemoving({ code: row.code, from: offset });
    },
  });

  const tileWidth = useContentWidth(gestures.listRef, guessTileWidth);

  // After a keyboard reorder or delete, keep focus where the user was.
  useEffect(() => {
    const code = focusCodeRef.current;
    if (!code) return;
    focusCodeRef.current = null;
    gestures.listRef.current
      ?.querySelector<HTMLButtonElement>(`[data-code="${code}"]`)
      ?.focus();
  });

  const display = useMemo(
    () =>
      currencyRows.map((row) => {
        const name = getCurrency(row.code)?.name ?? row.code;
        const wholeUnits = showsWholeUnits(row.code, rates);
        const crossRate =
          rates && anchorCode && row.code !== anchorCode
            ? describeCrossRate(row.code, anchorCode, rates)
            : undefined;
        return {
          name,
          wholeUnits,
          subtitle: crossRate ?? name,
          formatter: createAmountFormatter(row.code, { wholeUnits }),
          offerMultipliers: usesLargeAmounts(row.code, rates),
        };
      }),
    [currencyRows, rates, anchorCode],
  );

  const anchorIndex = currencyRows.findIndex(({ code }) => code === anchorCode);
  const draggedCode =
    gestures.draggedIndex === undefined
      ? undefined
      : currencyRows[gestures.draggedIndex]?.code;

  function move(from: number, to: number) {
    const row = currencyRows[from];
    if (!row || to < 0 || to >= currencyRows.length) return;
    onReorder(moveItem(currencyRows, from, to));
    setAnnouncement(
      `${row.code} moved to position ${to + 1} of ${currencyRows.length}`,
    );
  }

  return (
    <div className={styles.view}>
      <header
        className={`glass-bar ${styles.header}`}
        data-scrolled={isScrolled || undefined}
      >
        <div className="status-bar-ground" aria-hidden="true" />
        <div className={styles.headerBar}>
          <h1 className={styles.title}>Currencies</h1>
          <button
            type="button"
            className={`glass ${buttons.button} ${buttons.accentGlass} ${buttons.round}`}
            aria-label="Add or remove currencies"
            onClick={(event) => {
              // Any added again from here are new, not brought back.
              setRemovedCodes(new Set());
              onManageCurrencies(event.currentTarget);
            }}
          >
            <PlusIcon size={22} />
          </button>
        </div>
      </header>
      <div
        className={styles.scroller}
        onScroll={(event) => setIsScrolled(event.currentTarget.scrollTop > 0)}
        {...{ [SCROLL_CONTAINER_ATTRIBUTE]: "" }}
      >
        <GlidingList
          listRef={gestures.listRef}
          className={styles.list}
          order={currencyRows.map(({ code }) => code).join()}
          held={draggedCode}
          returning={removedCodes}
          arriving={arriving}
        >
          {currencyRows.map((row, index) => (
            <CurrencyRow
              key={row.code}
              code={row.code}
              emoji={row.emoji}
              ground={row.ground}
              value={row.value}
              {...display[index]}
              isPending={convertingCode !== null && convertingCode !== row.code}
              isEditing={editingCode === row.code}
              changeDelay={Math.min(
                Math.abs(index - anchorIndex) * WAVE_STEP_MS,
                MAX_WAVE_MS,
              )}
              tileWidth={tileWidth}
              gesture={gestures.itemState(index)}
              removeFrom={
                removing?.code === row.code ? removing.from : undefined
              }
              onPointerDown={(event) => gestures.onPointerDown(index, event)}
              shouldSuppressClick={gestures.shouldSuppressClick}
              onStartEditing={() => setEditingCode(row.code)}
              onFinishEditing={(value) => {
                setEditingCode((code) => (code === row.code ? null : code));
                if (value !== undefined) onCommitValue(row.code, value);
              }}
              onMoveBy={(delta) => {
                focusCodeRef.current = row.code;
                move(index, index + delta);
              }}
              onRequestRemove={() => {
                if (removing) return;
                const neighbour =
                  currencyRows[index + 1] ?? currencyRows[index - 1];
                focusCodeRef.current = neighbour?.code ?? null;
                setRemoving({ code: row.code, from: 0 });
              }}
              onRemoved={() => {
                setRemoving(null);
                setRemovedCodes((codes) => new Set(codes).add(row.code));
                onRemove(row.code);
              }}
            />
          ))}
        </GlidingList>
        <p className={styles.hint}>
          Tap an amount to change it. Hold and drag to reorder, or swipe left to
          delete.
        </p>
      </div>
      <div className="visually-hidden" aria-live="polite">
        {announcement}
      </div>
    </div>
  );
}

/** The screen, or the column on larger ones, less the margins. */
function guessTileWidth(): number {
  return Math.min(globalThis.innerWidth, 440) - 32;
}

interface CurrencyListProps {
  /** Coming on screen after another view, so the tiles rise into place. */
  arriving: boolean;
  currencyRows: CurrencyRowData[];
  /** The row the other amounts are converted from. */
  anchorCode: string | undefined;
  rates: LoadedRates | undefined;
  convertingCode: string | null;
  onCommitValue(code: string, value: number): void;
  onReorder(rows: CurrencyRowData[]): void;
  onRemove(code: string): void;
  /** Called with the button that was pressed. */
  onManageCurrencies(button: HTMLElement): void;
}
