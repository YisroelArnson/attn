import { type CSSProperties, useLayoutEffect, useRef, useState } from "react";
import { AlarmClockOff, Archive, ArchiveRestore, ArrowUpRight, Clock, Eye, Pin, PinOff } from "lucide-react";
import { MenuTrigger } from "@ui-sdk/react/menu";
import type { AttnItem } from "../api.js";
import { rowMenu, snoozeMenu } from "./RowMenus.js";
import { SegmentedControl } from "./SegmentedControl.js";

export const SNOOZE_PRESETS = [
  { value: "10", label: "10m", minutes: 10 },
  { value: "60", label: "1h", minutes: 60 },
  { value: "1440", label: "24h", minutes: 60 * 24 },
] as const;

export type SnoozePresetValue = (typeof SNOOZE_PRESETS)[number]["value"];

export function snoozeMinutes(value: SnoozePresetValue): number {
  return SNOOZE_PRESETS.find((p) => p.value === value)?.minutes ?? 60;
}

/** Which section a row is rendered in; decides its actions. */
export type RowVariant = "active" | "pinned" | "snoozed" | "archived";
export type LeaveDirection = "left" | "right";

interface QueueItemRowProps {
  item: AttnItem;
  variant: RowVariant;
  timeLabel: string;
  active: boolean;
  leaving: LeaveDirection | null;
  isNew: boolean;
  swipeOpen: boolean;
  onSwipeOpenChange: (open: boolean) => void;
  onFocusRow: () => void;
  onOpen: (item: AttnItem) => void;
  onPeek: (item: AttnItem) => void;
  /** Archive (or restore, in the archived view). */
  onArchive: (item: AttnItem, direction: LeaveDirection) => void;
  onTogglePin: (item: AttnItem) => void;
  onSnooze: (item: AttnItem, minutes: number | null, direction?: LeaveDirection) => void;
}

const LONG_PRESS_MS = 400;
const MOVE_SLOP_PX = 8;
const SWIPE_BUTTON_GAP_PX = 8;

function cleanSnippetLine(line: string): string {
  return line
    .replace(/^\s*(?:[-*•]|\d+[.)]|#{1,6})\s+/, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*|__|`/g, "")
    .trim();
}

function contextLine(context: string | null): string | null {
  if (!context) return null;
  const prose: string[] = [];
  const codeFallback: string[] = [];
  let inFence = false;

  for (const raw of context.split(/\r?\n/)) {
    const trimmed = raw.trim();
    if (trimmed.startsWith("```")) {
      inFence = !inFence;
      continue;
    }
    const cleaned = cleanSnippetLine(raw);
    if (!cleaned) continue;
    if (inFence) codeFallback.push(cleaned);
    else prose.push(cleaned);
  }

  const lines = prose.length > 0 ? prose : codeFallback;
  if (lines.length === 0) return null;
  return lines
    .map((line, i) => (i < lines.length - 1 ? line.replace(/:$/, "") : line))
    .join(" · ");
}

interface Gesture {
  pointerId: number;
  pointerType: string;
  x0: number;
  y0: number;
  base: number;
  mode: "pending" | "swipe" | "other";
  dx: number;
}

export function QueueItemRow({
  item,
  variant,
  timeLabel,
  active,
  leaving,
  isNew,
  swipeOpen,
  onSwipeOpenChange,
  onFocusRow,
  onOpen,
  onPeek,
  onArchive,
  onTogglePin,
  onSnooze,
}: QueueItemRowProps) {
  const rowRef = useRef<HTMLDivElement | null>(null);
  const underlayRef = useRef<HTMLDivElement | null>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const suppressClickRef = useRef(false);
  const lastPointerTypeRef = useRef<string>("mouse");

  const [pressing, setPressing] = useState(false);
  const [dragDx, setDragDx] = useState<number | null>(null);
  const [swipeSnooze, setSwipeSnooze] = useState(false);
  const [revealWidth, setRevealWidth] = useState(108);

  const context = contextLine(item.context);
  const pinned = variant === "pinned";
  const archived = variant === "archived";
  const snoozed = variant === "snoozed";
  const canSwipeLeft = !archived;
  const showUnderlay = dragDx !== null || swipeOpen;

  useLayoutEffect(() => {
    if (!showUnderlay || !underlayRef.current) return;
    setRevealWidth(underlayRef.current.offsetWidth + SWIPE_BUTTON_GAP_PX);
  }, [showUnderlay, swipeSnooze]);

  if (!swipeOpen && swipeSnooze && dragDx === null) {
    setSwipeSnooze(false);
  }

  const offset = dragDx ?? (swipeOpen ? -revealWidth : 0);

  function clearLongPress() {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  }

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    lastPointerTypeRef.current = e.pointerType;
    if ((e.target as HTMLElement).closest("button, a")) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    gestureRef.current = {
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      x0: e.clientX,
      y0: e.clientY,
      base: swipeOpen ? -revealWidth : 0,
      mode: "pending",
      dx: 0,
    };
    setPressing(true);
    clearLongPress();
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      gestureRef.current = null;
      suppressClickRef.current = true;
      setPressing(false);
      onPeek(item);
    }, LONG_PRESS_MS);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const g = gestureRef.current;
    if (!g || g.pointerId !== e.pointerId) return;
    const mx = e.clientX - g.x0;
    const my = e.clientY - g.y0;

    if (g.mode === "pending") {
      if (Math.hypot(mx, my) < MOVE_SLOP_PX) return;
      clearLongPress();
      setPressing(false);
      if (g.pointerType === "touch" && Math.abs(mx) > Math.abs(my)) {
        g.mode = "swipe";
        e.currentTarget.setPointerCapture(e.pointerId);
      } else {
        g.mode = "other";
        return;
      }
    }
    if (g.mode !== "swipe") return;

    let next = g.base + mx;
    if (!canSwipeLeft) next = Math.max(0, next);
    if (next < -revealWidth) next = -revealWidth + (next + revealWidth) * 0.3;
    g.dx = next;
    setDragDx(next);
  }

  function endGesture(cancelled: boolean) {
    clearLongPress();
    setPressing(false);
    const g = gestureRef.current;
    gestureRef.current = null;
    if (!g || g.mode !== "swipe") return;

    suppressClickRef.current = true;
    const width = rowRef.current?.offsetWidth ?? 320;
    const commitAt = Math.min(140, width * 0.35);
    setDragDx(null);
    if (!cancelled && g.dx > commitAt) {
      onSwipeOpenChange(false);
      onArchive(item, "right");
      return;
    }
    onSwipeOpenChange(!cancelled && canSwipeLeft && g.dx < -revealWidth / 2);
  }

  function handleClick(e: React.MouseEvent) {
    if ((e.target as HTMLElement).closest("button, a")) return;
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (swipeOpen) {
      onSwipeOpenChange(false);
      return;
    }
    onFocusRow();
    if (item.url) onOpen(item);
    else onPeek(item);
  }

  const swipeThresholdPassed = dragDx !== null && dragDx > Math.min(140, (rowRef.current?.offsetWidth ?? 320) * 0.35);

  return (
    <li
      className="row-wrap"
      data-collapsed={leaving !== null}
      data-new={isNew}
    >
      <div className="row-wrap-inner">
        <div
          ref={rowRef}
          className="row"
          data-row-id={item.id}
          data-variant={variant}
          data-active={active}
          data-pressing={pressing}
          data-leaving={leaving ?? undefined}
          data-dragging={dragDx !== null}
          tabIndex={active ? 0 : -1}
          aria-label={item.text}
          onFocus={onFocusRow}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={() => endGesture(false)}
          onPointerCancel={() => endGesture(true)}
          onPointerLeave={(e) => {
            if (e.pointerType === "mouse") endGesture(true);
          }}
          onClick={handleClick}
          onContextMenu={(e) => {
            e.preventDefault();
            clearLongPress();
            setPressing(false);
            // Shift+F10 / the context-menu key fire at (0, 0); anchor the menu to the row instead.
            const fromKeyboard = e.clientX === 0 && e.clientY === 0;
            if (!fromKeyboard && lastPointerTypeRef.current === "touch") {
              // Touch keeps hold-to-peek; swipe reveals the row actions.
              onPeek(item);
              return;
            }
            onFocusRow();
            void rowMenu.open({
              payload: item,
              anchor: fromKeyboard ? e.currentTarget : { x: e.clientX, y: e.clientY },
            });
          }}
        >
          {showUnderlay ? (
            <>
              <div className="swipe-archive-hint" data-armed={swipeThresholdPassed} aria-hidden="true">
                {archived ? <ArchiveRestore size={18} /> : <Archive size={18} />}
              </div>
              {canSwipeLeft ? (
                <div className="swipe-actions" ref={underlayRef}>
                  {swipeSnooze ? (
                    <SegmentedControl
                      ariaLabel="Snooze for"
                      options={SNOOZE_PRESETS}
                      onChange={(value) => {
                        onSwipeOpenChange(false);
                        onSnooze(item, snoozeMinutes(value), "left");
                      }}
                    />
                  ) : (
                    <>
                      <button
                        type="button"
                        className="swipe-btn swipe-btn-pin"
                        aria-label={pinned ? "Unpin" : "Pin"}
                        onClick={() => {
                          onSwipeOpenChange(false);
                          onTogglePin(item);
                        }}
                      >
                        {pinned ? <PinOff size={18} /> : <Pin size={18} />}
                      </button>
                      {pinned ? null : snoozed ? (
                        <button
                          type="button"
                          className="swipe-btn swipe-btn-snooze"
                          aria-label="Unsnooze"
                          onClick={() => {
                            onSwipeOpenChange(false);
                            onSnooze(item, null);
                          }}
                        >
                          <AlarmClockOff size={18} />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="swipe-btn swipe-btn-snooze"
                          aria-label="Snooze"
                          onClick={() => setSwipeSnooze(true)}
                        >
                          <Clock size={18} />
                        </button>
                      )}
                    </>
                  )}
                </div>
              ) : null}
            </>
          ) : null}

          <div className="row-body" style={{ "--dx": `${offset}px` } as CSSProperties}>
            <div className="row-main">
              <span className="row-headline">
                {item.text}
                {item.url ? <ArrowUpRight className="row-link-cue" size={13} aria-hidden="true" /> : null}
              </span>
              <span className="row-trail">
                <time className="row-time" dateTime={new Date(item.createdAt).toISOString()}>
                  {timeLabel}
                </time>
              </span>
            </div>
            <div className="row-context-wrap" data-empty={!context}>
              <div className="row-context">{context}</div>
            </div>

            <div className="row-actions">
              {archived ? (
                <>
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm"
                    title="Peek details (Space)"
                    aria-label="Peek details"
                    onClick={() => onPeek(item)}
                  >
                    <Eye size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm"
                    title="Restore (E)"
                    aria-label="Restore"
                    aria-keyshortcuts="E"
                    onClick={() => onArchive(item, "right")}
                  >
                    <ArchiveRestore size={15} />
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm"
                    title="Peek details (Space)"
                    aria-label="Peek details"
                    onClick={() => onPeek(item)}
                  >
                    <Eye size={15} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm"
                    title={pinned ? "Unpin (P)" : "Pin (P)"}
                    aria-label={pinned ? "Unpin" : "Pin"}
                    aria-keyshortcuts="P"
                    onClick={() => onTogglePin(item)}
                  >
                    {pinned ? <PinOff size={15} /> : <Pin size={15} />}
                  </button>
                  {pinned ? null : snoozed ? (
                    <button
                      type="button"
                      className="icon-btn icon-btn-sm"
                      title="Unsnooze (S)"
                      aria-label="Unsnooze"
                      aria-keyshortcuts="S"
                      onClick={() => onSnooze(item, null)}
                    >
                      <AlarmClockOff size={15} />
                    </button>
                  ) : (
                    <MenuTrigger
                      controller={snoozeMenu}
                      payload={item}
                      className="icon-btn icon-btn-sm"
                      title="Snooze (S)"
                      aria-label="Snooze"
                      aria-keyshortcuts="S"
                    >
                      <Clock size={15} />
                    </MenuTrigger>
                  )}
                  <button
                    type="button"
                    className="icon-btn icon-btn-sm"
                    title="Archive (E)"
                    aria-label="Archive"
                    aria-keyshortcuts="E"
                    onClick={() => onArchive(item, "right")}
                  >
                    <Archive size={15} />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </li>
  );
}
