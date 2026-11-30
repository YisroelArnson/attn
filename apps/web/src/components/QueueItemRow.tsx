import { useRef, useState } from "react";
import { type AttnItem, formatRelativeTime } from "../api.js";

interface QueueItemRowProps {
  item: AttnItem;
  active: boolean;
  onFocusRow: () => void;
  onOpen: (item: AttnItem) => void;
  onPeek: (item: AttnItem) => void;
  onToggleDone: (item: AttnItem) => void;
}

const LONG_PRESS_MS = 380;

export function QueueItemRow({
  item,
  active,
  onFocusRow,
  onOpen,
  onPeek,
  onToggleDone,
}: QueueItemRowProps) {
  const timerRef = useRef<number | null>(null);
  const longPressedRef = useRef(false);
  const [pressing, setPressing] = useState(false);

  function cancelPress() {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setPressing(false);
  }

  function handlePointerDown(e: React.PointerEvent) {
    // Ignore clicks on inline action buttons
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
      tabIndex={active ? 0 : -1}
      role="option"
      aria-selected={active}
      onFocus={onFocusRow}
      onPointerDown={handlePointerDown}
      onPointerUp={cancelPress}
      onPointerLeave={cancelPress}
      onPointerCancel={cancelPress}
      onClick={handleClick}
      onContextMenu={handleContextMenu}
    >
      <div className="row-dot-wrap" aria-hidden="true">
        <span
          className="row-dot"
          data-kind={item.kind}
          data-seen={Boolean(item.seenAt)}
        />
      </div>

      <div className="row-body">
        <p className="row-text">{item.text}</p>
        <div className="row-meta">
          {item.kind === "question" ? <span className="kind-badge">Question</span> : null}
          {item.source ? <span>{item.source}</span> : null}
          {item.source && item.project ? <span className="meta-sep">·</span> : null}
          {item.project ? <span>{item.project}</span> : null}
          {(item.source || item.project) ? <span className="meta-sep">·</span> : null}
          <span>{formatRelativeTime(item.createdAt)}</span>
          {item.url ? (
            <>
              <span className="meta-sep">·</span>
              <span>↗</span>
            </>
          ) : null}
        </div>
      </div>

      <div className="row-actions">
        {item.context ? (
          <button
            type="button"
            className="row-action-btn"
            title="Peek context (Space or long-press)"
            aria-label="Peek context"
            onClick={(e) => {
              e.stopPropagation();
              onPeek(item);
            }}
          >
            ⋯
          </button>
        ) : null}
        <button
          type="button"
          className="row-action-btn"
          data-variant="done"
          title={item.status === "open" ? "Mark done (E)" : "Reopen (E)"}
          aria-label={item.status === "open" ? "Mark done" : "Reopen"}
          onClick={(e) => {
            e.stopPropagation();
            onToggleDone(item);
          }}
        >
          {item.status === "open" ? "✓" : "↺"}
        </button>
      </div>
    </li>
  );
}
