import {
  type ChangeEvent,
  type KeyboardEvent,
  type TouchEvent,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useCloseRequest } from "../hooks/useCloseRequest.ts";
import type { SearchSuggestionData } from "../types/SearchSuggestionData.ts";
import {
  getAllSuggestions,
  getCurrency,
  getLocalCurrency,
  getPopularCurrencies,
  searchCurrencies,
} from "../utils/currencySearch.ts";
import type { KeyboardHandOff } from "../utils/focusAndOpenKeyboard.ts";
import { growFrom } from "../utils/growFrom.ts";
import {
  DUR_BASE_MS,
  EASE_OUT,
  EASE_STANDARD,
  fadeDuration,
  prefersReducedMotion,
} from "../utils/motion.ts";
import { applySheetThemeColor } from "../utils/sheetThemeColor.ts";
import buttons from "./buttons.module.css";
import styles from "./CurrencyPicker.module.css";
import { CheckIcon, CloseIcon, SearchIcon } from "./icons.tsx";

// How far a finger drags the results before the keyboard is put away.
const DISMISS_KEYBOARD_DRAG_PX = 10;

interface Section {
  title?: string;
  items: SearchSuggestionData[];
}

/**
 * Chooses which currencies to show: check to add, uncheck to remove. As a
 * sheet it edits the current selection, growing out of the button that opened
 * it and folding back into it; as a page it is the first thing a new user sees.
 */
export function CurrencyPicker({
  variant,
  selectedCodes,
  onDone,
  onCancel,
  onCoverChange,
  opener,
  keyboardHandOff,
  arriving,
}: CurrencyPickerProps) {
  const [query, setQuery] = useState("");
  const [selection, setSelection] = useState<string[]>(selectedCodes);
  const [isClosing, setIsClosing] = useState(false);
  const [hasGrown, setHasGrown] = useState(false);
  // The header is part of the sheet until something is under it.
  const [isScrolled, setIsScrolled] = useState(false);
  const sheetRef = useRef<HTMLElement>(null);
  const headerRef = useRef<HTMLElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const growthRef = useRef<ReturnType<typeof growFrom> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dragStartYRef = useRef<number | null>(null);
  const titleId = useId();
  const isSheet = variant === "sheet";

  // Sections are laid out from the selection the picker opened with, so
  // unchecking a currency does not make it jump away from under the finger.
  const [initialCodes] = useState(selectedCodes);
  const sections = useMemo(
    () => buildSections(query, initialCodes),
    [query, initialCodes],
  );

  // Opened from the list, the sheet is there to search, so the field takes
  // focus at once, along with the keyboard the tap opened. The first-run page
  // only does so where no on-screen keyboard would cover the suggestions.
  // biome-ignore lint/correctness/useExhaustiveDependencies: runs once, when the picker opens
  useLayoutEffect(() => {
    const input = inputRef.current;
    if (keyboardHandOff) {
      keyboardHandOff(input);
    } else if (isSheet || globalThis.matchMedia?.("(pointer: fine)").matches) {
      input?.focus({ preventScroll: true });
    }
    const sheet = sheetRef.current;
    const contents = [headerRef.current, resultsRef.current];
    if (isSheet && opener && sheet) {
      growthRef.current = growFrom(
        opener,
        sheet,
        contents.filter((element) => element !== null),
        () => setHasGrown(true),
      );
    } else if (arriving) {
      sheet?.animate?.(pageFrames(), {
        duration: fadeDuration(DUR_BASE_MS),
        easing: EASE_OUT,
      });
    }
  }, []);

  // Until it starts to fold, when the page shows at the top again.
  useLayoutEffect(() => {
    if (!isSheet || isClosing || !sheetRef.current) return;
    return applySheetThemeColor(sheetRef.current);
  }, [isSheet, isClosing]);

  // Not before it has grown, as its header is not at the top of the screen yet.
  const covers = hasGrown && !isClosing;
  useLayoutEffect(() => {
    if (!covers) return;
    onCoverChange?.(true);
    return () => onCoverChange?.(false);
  }, [covers, onCoverChange]);

  useCloseRequest(isSheet && !isClosing, cancel);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // As in iOS's own search screens, dragging the results puts the keyboard
  // away so the whole list can be reached. The jitter of a tap does not.
  function handleResultsTouchStart(event: TouchEvent<HTMLDivElement>) {
    dragStartYRef.current = event.touches[0]?.clientY ?? null;
  }

  function handleResultsTouchMove(event: TouchEvent<HTMLDivElement>) {
    const startY = dragStartYRef.current;
    const y = event.touches[0]?.clientY;
    const input = inputRef.current;
    if (startY == null || y === undefined || !input) return;
    if (
      Math.abs(y - startY) > DISMISS_KEYBOARD_DRAG_PX &&
      document.activeElement === input
    ) {
      dragStartYRef.current = null;
      input.blur();
    }
  }

  /** Leaves the way it came, and only then hands over. */
  async function close(callback: () => void) {
    // The keyboard leaves along with the sheet, not after it.
    inputRef.current?.blur();
    setIsClosing(true);
    if (growthRef.current) {
      await growthRef.current.fold();
    } else {
      await sheetRef.current
        ?.animate?.(pageFrames().reverse(), {
          duration: fadeDuration(DUR_BASE_MS),
          easing: EASE_STANDARD,
          fill: "forwards",
        })
        .finished.catch(() => {});
    }
    if (mountedRef.current) callback();
  }

  function finish() {
    if (selection.length === 0 || isClosing) return;
    void close(() => onDone(orderedSelection(initialCodes, selection)));
  }

  function cancel() {
    if (!onCancel || isClosing) return;
    void close(onCancel);
  }

  function toggle(code: string) {
    setSelection((codes) =>
      codes.includes(code)
        ? codes.filter((selected) => selected !== code)
        : [...codes, code],
    );
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    const results = query.trim() ? sections.flatMap(({ items }) => items) : [];
    if (results.length === 1) {
      const [{ code }] = results;
      if (!selection.includes(code)) toggle(code);
      setQuery("");
    } else if (query.trim() === "") {
      finish();
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      if (query) setQuery("");
      else cancel();
    }
  }

  return (
    <div className={isSheet ? styles.overlay : styles.page} inert={isClosing}>
      <section
        ref={sheetRef}
        className={styles.sheet}
        {...(isSheet && { role: "dialog", "aria-modal": true })}
        aria-labelledby={titleId}
        onKeyDown={handleKeyDown}
      >
        <header
          ref={headerRef}
          className={`glass-bar ${styles.header}`}
          data-scrolled={isScrolled || undefined}
        >
          <div className={styles.bar}>
            <h2 id={titleId} className={styles.title}>
              {isSheet ? "Currencies" : "Choose currencies"}
            </h2>
            {onCancel && (
              <button type="button" className={buttons.button} onClick={cancel}>
                Cancel
              </button>
            )}
            <button
              type="button"
              className={`${buttons.button} ${buttons.primary} ${styles.done}`}
              disabled={selection.length === 0}
              onClick={finish}
            >
              Done
            </button>
          </div>
          <label className={styles.search}>
            <SearchIcon size={18} />
            <span className="visually-hidden">Search currency or country</span>
            <input
              ref={inputRef}
              className={styles.searchInput}
              type="search"
              placeholder="Search currency or country"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="search"
              value={query}
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                setQuery(event.target.value)
              }
              onKeyDown={handleSearchKeyDown}
            />
            {query && (
              <button
                type="button"
                className={styles.clear}
                aria-label="Clear search"
                onClick={() => {
                  setQuery("");
                  inputRef.current?.focus();
                }}
              >
                <CloseIcon size={18} />
              </button>
            )}
          </label>
        </header>

        <div
          ref={resultsRef}
          className={styles.results}
          onTouchStart={handleResultsTouchStart}
          onTouchMove={handleResultsTouchMove}
          onScroll={(event) => setIsScrolled(event.currentTarget.scrollTop > 0)}
        >
          {!isSheet && (
            <p className={styles.intro}>
              Pick the currencies you want to compare. You can change them any
              time.
            </p>
          )}
          {sections.map((section) => (
            <div key={section.title ?? "results"}>
              {section.title && (
                <h3 className={styles.sectionTitle}>{section.title}</h3>
              )}
              <ul className={styles.list}>
                {section.items.map((item) => (
                  <li key={item.code}>
                    <Option
                      item={item}
                      selected={selection.includes(item.code)}
                      onToggle={() => toggle(item.code)}
                    />
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {sections.length === 0 && (
            <p className={styles.empty}>
              No currency or country matches “{query.trim()}”.
            </p>
          )}
        </div>
      </section>
    </div>
  );
}

function Option({
  item,
  selected,
  onToggle,
}: {
  item: SearchSuggestionData;
  selected: boolean;
  onToggle(): void;
}) {
  const detail = item.matchedCountry
    ? `${item.name} · ${item.matchedCountry}`
    : item.name;
  return (
    <button
      type="button"
      className={styles.option}
      aria-pressed={selected}
      aria-label={`${item.code}, ${detail}`}
      onClick={onToggle}
    >
      <span className={styles.flag} aria-hidden="true">
        {item.emoji ?? "💰"}
      </span>
      <span className={styles.label}>
        <span className={styles.code}>{item.code}</span>
        <span className={styles.detail}>{detail}</span>
      </span>
      <span className={styles.check} aria-hidden="true">
        <CheckIcon size={16} />
      </span>
    </button>
  );
}

/** The first-run page's way in; played backwards, its way out. */
function pageFrames(): Keyframe[] {
  return prefersReducedMotion()
    ? [{ opacity: 0 }, { opacity: 1 }]
    : [
        { opacity: 0, translate: "0 14px", scale: 0.985 },
        { opacity: 1, translate: "0 0", scale: 1 },
      ];
}

function buildSections(query: string, initialCodes: string[]): Section[] {
  if (query.trim()) {
    const results = searchCurrencies(query);
    return results.length > 0 ? [{ items: results }] : [];
  }

  const sections: Section[] = [];
  const shown = new Set<string>();
  const add = (title: string, items: SearchSuggestionData[]) => {
    const fresh = items.filter(({ code }) => !shown.has(code));
    for (const { code } of fresh) shown.add(code);
    if (fresh.length > 0) sections.push({ title, items: fresh });
  };

  const local = getLocalCurrency();
  if (local && !initialCodes.includes(local.currency.code)) {
    add(`You're in ${local.countryName}`, [local.currency]);
  }
  add(
    "Your currencies",
    initialCodes.flatMap((code) => {
      const currency = getCurrency(code);
      return currency ? [currency] : [];
    }),
  );
  add("Popular", getPopularCurrencies());
  add("All currencies", getAllSuggestions());
  return sections;
}

/** Keeps existing currencies in place and appends new ones in tap order. */
function orderedSelection(initialCodes: string[], selection: string[]) {
  return [
    ...initialCodes.filter((code) => selection.includes(code)),
    ...selection.filter((code) => !initialCodes.includes(code)),
  ];
}

interface CurrencyPickerProps {
  variant: "sheet" | "page";
  selectedCodes: string[];
  onDone(codes: string[]): void;
  onCancel?(): void;
  /** Whether a sheet covers the whole app, up to its top edge. */
  onCoverChange?(covers: boolean): void;
  /** The button a sheet grows out of. */
  opener?: HTMLElement;
  /** Hands the keyboard that opening the picker opened to the search field. */
  keyboardHandOff?: KeyboardHandOff;
  /** Coming on screen after another view, rather than with the app. */
  arriving?: boolean;
}
