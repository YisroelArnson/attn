import { useRef, useState } from "react";
import type { AttnItem } from "../api.js";

export const SNOOZE_PRESETS = [
  { label: "10m", minutes: 10 },
  { label: "1h", minutes: 60 },
  { label: "24h", minutes: 60 * 24 },
] as const;

interface QueueItemRowProps {
  item: AttnItem;
  dateLabel: string | null;
  snoozeLabel?: string | null;
  active: boolean;
  onFocusRow: () => void;
  onOpen: (item: AttnItem) => void;
  onPeek: (item: AttnItem) => void;
  onToggleDone: (item: AttnItem) => void;
  onSnooze: (item: AttnItem, minutes: number | null) => void;
}

const LONG_PRESS_MS = 350;

function firstContextLine(context: string | null): string | null {
  if (!context) return null;
  const cleaned = context
    .split(/\r?\n/)
    .map((line) => line.replace(/^[•\-*]\s*/, "").trim())
    .filter(Boolean)
    .join(" · ");
  return cleaned || null;
}

export function QueueItemRow({
  item,
  dateLabel,
  snoozeLabel,
  active,
  onFocusRow,
  onOpen,
  onPeek,
  onToggleDone,
  onSnooze,
}: QueueItemRowProps) {
  const timerRef = useRef<number | null>(null);
  const longPressedRef = useRef(false);
  const [pressing, setPressing] = useState(false);
  const [snoozeOpen, setSnoozeOpen] = useState(false);

  const snippet = firstContextLine(item.context);
  const sender = item.source || item.project || "agent";
  const isUnread = !item.seenAt && item.status === "open" && !snoozeLabel;

  function cancelPress() {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setPressing(false);
  }

  function handlePointerDown(e: React.PointerEvent) {
    if ((e.target as HTMLElement).closest("button")) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    longPressedRef.current = false;
    setPressing(true);
    timerRef.current = window.setTimeout(() => {
      longPressedRef.current = true;
      setPressing(false);
      onPeek(item);
    }, LONG_PRESS_MS);
  }

  function handleClick(e: React.MouseEvent) {
    if ((e.target as HTMLElement).closest("button")) return;
    if (longPressedRef.current) {
      longPressedRef.current = false;
      return;
    }
    onFocusRow();
    if (item.url) {
      onOpen(item);
    } else {
      onPeek(item);
    }
  }

  function handleContextMenu(e: React.MouseEvent) {
    e.preventDefault();
    onPeek(item);
  }

  return (
    <li
      className="queue-row"
      data-active={active}
      data-pressing={pressing}
      data-snooze-open={snoozeOpen}
      tabIndex={active ? 0 : -1}
      role="option"
      aria-selected={active}
      onFocus={onFocusRow}
      onMouseLeave={() => setSnoozeOpen(false)}
      onPointerDown={handlePointerDown}
      onPointerUp={cancelPress}
      onPointerLeave={cancelPress}
      onPointerCancel={cancelPress}
      onClick={handleClick}
      onContextMenu={handleContextMenu}
    >
      <div className="row-gutter" aria-hidden="true">
        {dateLabel ? <span className="row-gutter-date">{dateLabel}</span> : null}
        {isUnread ? <span className="unread-dot" data-kind={item.kind} /> : null}
      </div>

      <div className="row-sender" data-seen={!isUnread}>
        {sender}
      </div>

      <div className="row-content">
        <span className="row-headline" data-no-snippet={!snippet}>
          {item.text}
        </span>
        {snippet ? <span className="row-snippet">{snippet}</span> : null}
        {snoozeLabel ? <span className="snooze-tag">{snoozeLabel}</span> : null}
      </div>

      <div className="row-hover-actions">
        {snoozeLabel ? (
          <button
            type="button"
            className="hover-action-btn"
            onClick={(e) => {
              e.stopPropagation();
              onSnooze(item, null);
            }}
          >
            Wake
          </button>
        ) : item.status === "open" ? (
          snoozeOpen ? (
            <div className="snooze-inline-group" onClick={(e) => e.stopPropagation()}>
              {SNOOZE_PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className="snooze-chip"
                  onClick={() => {
                    setSnoozeOpen(false);
                    onSnooze(item, p.minutes);
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          ) : (
            <button
              type="button"
              className="hover-action-btn"
              title="Snooze"
              onClick={(e) => {
                e.stopPropagation();
                setSnoozeOpen(true);
              }}
            >
              Snooze
            </button>
          )
        ) : null}

        <button
          type="button"
          className="hover-action-btn"
          title="Peek context (Space)"
          onClick={(e) => {
            e.stopPropagation();
            onPeek(item);
          }}
        >
          Peek
        </button>

        <button
          type="button"
          className="hover-action-btn"
          title={item.status === "open" ? "Archive (E)" : "Restore (E)"}
          onClick={(e) => {
            e.stopPropagation();
            onToggleDone(item);
          }}
        >
          <span>{item.status === "open" ? "Archive" : "Restore"}</span>
          <span className="shortcut-hint">E</span>
        </button>
      </div>
    </li>
  );
}
