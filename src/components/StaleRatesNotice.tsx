import { usePresence } from "../hooks/usePresence.ts";
import { ClockIcon, CloseIcon } from "./icons.tsx";
import notice from "./notice.module.css";
import styles from "./StaleRatesNotice.module.css";

const DAY_MS = 24 * 60 * 60 * 1000;
const SLIDE_OUT_MS = 250;

/**
 * A small, dismissible capsule noting that the rates in use are more than a
 * day old. The list can always be scrolled clear of it.
 */
export function StaleRatesNotice({
  show,
  fetchedAt,
  now,
  onDismiss,
}: StaleRatesNoticeProps) {
  const phase = usePresence(show, SLIDE_OUT_MS);
  if (phase === "hidden") return null;

  const fetchedDate = new Date(fetchedAt);
  const days = Math.max(
    1,
    Math.floor((now.getTime() - fetchedDate.getTime()) / DAY_MS),
  );
  const exactDate = fetchedDate.toLocaleString(undefined, {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <div
      className={`glass ${notice.capsule} ${styles.notice}`}
      data-tone="warning"
      data-phase={phase}
      inert={!show}
      role="status"
    >
      <span className={notice.chip}>
        <ClockIcon size={20} />
      </span>
      <p className={notice.text} title={exactDate}>
        Rates are {days === 1 ? "1 day" : `${days} days`} old
        <small className={notice.detail}>Amounts may be outdated</small>
      </p>
      <button
        type="button"
        className={notice.button}
        aria-label="Dismiss stale rates notice"
        onClick={onDismiss}
      >
        <CloseIcon size={18} />
      </button>
    </div>
  );
}

interface StaleRatesNoticeProps {
  show: boolean;
  fetchedAt: string;
  now: Date;
  onDismiss(): void;
}
