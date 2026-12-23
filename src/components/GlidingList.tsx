import { Component, createRef, type ReactNode, type RefObject } from "react";
import {
  DUR_SLOW_MS,
  EASE_OUT,
  GLIDE_MS,
  prefersReducedMotion,
  REDUCED_FADE_MS,
} from "../utils/motion.ts";

/** Names each item of the list by its key. */
export const GLIDING_ITEM_ATTRIBUTE = "data-glide";

// Newcomers arrive one after another, but the last never waits long.
const STAGGER_MS = 35;
const MAX_STAGGER_MS = 280;
// One coming back crosses the whole width.
const RETURN_MS = 420;

/**
 * A list whose items glide to their new places when it is reordered, or when
 * one joins, leaves or is let go. New ones rise into place, and one brought
 * back slides in from the side it was swept off to.
 *
 * A class because only getSnapshotBeforeUpdate can see where things are on
 * screen, halfway through a drag or another glide, just before React moves
 * them.
 */
export class GlidingList extends Component<GlidingListProps> {
  private ownRef = createRef<HTMLUListElement>();
  private glides = new Map<Element, Animation>();

  private get listRef(): RefObject<HTMLUListElement | null> {
    return this.props.listRef ?? this.ownRef;
  }

  componentDidMount() {
    if (this.props.arriving) this.arrive(this.items());
  }

  getSnapshotBeforeUpdate(prev: GlidingListProps): Map<Element, number> | null {
    const reordered = prev.order !== this.props.order;
    const letGo = prev.held !== undefined && this.props.held === undefined;
    return reordered || letGo ? this.places() : null;
  }

  componentDidUpdate(
    prev: GlidingListProps,
    _state: unknown,
    before: Map<Element, number> | null,
  ) {
    if (!before) return;
    for (const glide of this.glides.values()) glide.cancel();
    this.glides.clear();

    const now = this.places();
    const newcomers: HTMLElement[] = [];
    for (const item of this.items()) {
      const from = before.get(item);
      if (from === undefined) newcomers.push(item);
      else this.glide(item, from - (now.get(item) ?? from), prev.held);
    }
    this.arrive(newcomers);
  }

  private items(): HTMLElement[] {
    return [
      ...(this.listRef.current?.querySelectorAll<HTMLElement>(
        `[${GLIDING_ITEM_ATTRIBUTE}]`,
      ) ?? []),
    ];
  }

  /** Where each item is drawn now, whatever is moving it. */
  private places(): Map<Element, number> {
    const top = this.listRef.current?.getBoundingClientRect().top ?? 0;
    return new Map(
      this.items().map((item) => [
        item,
        item.getBoundingClientRect().top - top,
      ]),
    );
  }

  private glide(item: HTMLElement, distance: number, held?: string) {
    if (Math.abs(distance) < 1 || prefersReducedMotion()) return;
    // The one let go comes down over the others, not under them.
    const zIndex = item.getAttribute(GLIDING_ITEM_ATTRIBUTE) === held ? 2 : 0;
    this.play(
      item,
      [
        { translate: `0 ${distance}px`, zIndex },
        { translate: "0 0", zIndex },
      ],
      { duration: GLIDE_MS, easing: EASE_OUT },
    );
  }

  private arrive(items: HTMLElement[]) {
    const reduced = prefersReducedMotion();
    items.forEach((item, index) => {
      const code = item.getAttribute(GLIDING_ITEM_ATTRIBUTE) ?? "";
      const returns = this.props.returning?.has(code);
      if (reduced) {
        this.play(item, [{ opacity: 0 }, { opacity: 1 }], {
          duration: REDUCED_FADE_MS,
        });
      } else if (returns) {
        this.play(
          item,
          [{ translate: "calc(-100% - 32px) 0" }, { translate: "0 0" }],
          { duration: RETURN_MS, easing: EASE_OUT },
        );
      } else {
        this.play(
          item,
          [
            { opacity: 0, translate: "0 14px", scale: 0.985 },
            { opacity: 1, translate: "0 0", scale: 1 },
          ],
          {
            duration: DUR_SLOW_MS,
            delay: Math.min(index * STAGGER_MS, MAX_STAGGER_MS),
            easing: EASE_OUT,
            fill: "backwards",
          },
        );
      }
    });
  }

  private play(
    item: HTMLElement,
    frames: Keyframe[],
    options: KeyframeAnimationOptions,
  ) {
    if (!item.animate) return;
    const animation = item.animate(frames, options);
    this.glides.set(item, animation);
    animation.finished
      .then(() => {
        if (this.glides.get(item) === animation) this.glides.delete(item);
      })
      // The next change may cut it short: that is no error.
      .catch(() => {});
  }

  render() {
    return (
      <ul ref={this.listRef} className={this.props.className}>
        {this.props.children}
      </ul>
    );
  }
}

interface GlidingListProps {
  listRef?: RefObject<HTMLUListElement | null>;
  className?: string;
  /** Changes whenever items join, leave or change places. */
  order: string;
  /** The item being dragged, if any. */
  held?: string;
  /** Items that slide back in from the side if they reappear. */
  returning?: ReadonlySet<string>;
  /** The list itself has just come on screen, so its items rise into place. */
  arriving?: boolean;
  children: ReactNode;
}
