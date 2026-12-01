import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { shortcuts, useShortcut } from "@ui-sdk/react/shortcuts";
import {
  AlarmClockOff,
  Archive,
  ArchiveRestore,
  ChevronRight,
  CircleAlert,
  Clock,
  type LucideIcon,
  Pin,
  PinOff,
  Settings,
  Undo2,
} from "lucide-react";
import {
  type AttnAgent,
  type AttnItem,
  type ConnectionConfig,
  type ItemPatch,
  UnauthorizedError,
  fetchAgents,
  fetchItems,
  formatRelativeTime,
  loadConnection,
  openExternalUrl,
  patchItem,
  saveConnection,
  sendTestItem,
  signInSession,
} from "./api.js";
import { AgentsView } from "./components/AgentsView.js";
import { ConnectDialog } from "./components/ConnectDialog.js";
import { ContextPeekDialog } from "./components/ContextPeekDialog.js";
import type { LeaveDirection } from "./components/QueueItemRow.js";
import { QueueSection, type RowHandlers } from "./components/QueueSection.js";
import { RowMenus, snoozeMenu } from "./components/RowMenus.js";
import { type ShortcutGroup, ShortcutHelpDialog } from "./components/ShortcutHelpDialog.js";
import { Toasts, showToast } from "./components/Toast.js";
import { groupItems, type ItemGroup } from "./grouping.js";
import { MOTION, useDensity } from "./hooks.js";

type ActivePage = "queue" | "agents";

/** What a change is called in toasts: "Archived · Undo" on success, "Offline, not archived · Retry" on failure. */
interface ChangeCopy {
  icon: LucideIcon;
  done: string;
  verb: string;
  past: string;
}

const COPY = {
  archive: { icon: Archive, done: "Archived", verb: "archive", past: "archived" },
  restore: { icon: ArchiveRestore, done: "Restored", verb: "restore", past: "restored" },
  pin: { icon: Pin, done: "Pinned", verb: "pin", past: "pinned" },
  unpin: { icon: PinOff, done: "Unpinned", verb: "unpin", past: "unpinned" },
  unsnooze: { icon: AlarmClockOff, done: "Unsnoozed", verb: "unsnooze", past: "unsnoozed" },
  undo: { icon: Undo2, done: "Undone", verb: "undo", past: "undone" },
} satisfies Record<string, ChangeCopy>;

function snoozeCopy(minutes: number): ChangeCopy {
  const span = minutes >= 60 ? `${Math.round(minutes / 60)}h` : `${minutes}m`;
  return { icon: Clock, done: `Snoozed for ${span}`, verb: "snooze", past: "snoozed" };
}

function formatSnoozeUntil(timestampMs: number, nowMs: number): string {
  const diffMin = Math.max(1, Math.round((timestampMs - nowMs) / 60_000));
  if (diffMin < 60) return `in ${diffMin}m`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `in ${diffHr}h`;
  return new Date(timestampMs).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function upsert(list: AttnItem[], item: AttnItem): AttnItem[] {
  const index = list.findIndex((it) => it.id === item.id);
  if (index === -1) return [item, ...list];
  const next = list.slice();
  next[index] = item;
  return next;
}

function flatten(...sections: ItemGroup[][]): AttnItem[] {
  return sections.flatMap((groups) => groups.flatMap((group) => group.items));
}

function leaveDuration(): number {
  const reduced =
    typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  return reduced ? 160 : MOTION.exit + MOTION.spring;
}

function isTypingTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && Boolean(target.closest("button, a, input, textarea, select"));
}

export function App() {
  const [config, setConfig] = useState<ConnectionConfig>(() => loadConnection());
  const [page, setPage] = useState<ActivePage>("queue");
  const [showArchived, setShowArchived] = useState(false);
  const [density, setDensity] = useDensity();

  const [openItems, setOpenItems] = useState<AttnItem[]>([]);
  const [doneItems, setDoneItems] = useState<AttnItem[]>([]);
  const [agents, setAgents] = useState<AttnAgent[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [peekItem, setPeekItem] = useState<AttnItem | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);
  const [shortcutHelp, setShortcutHelp] = useState<ShortcutGroup[] | null>(null);
  const [leaving, setLeaving] = useState<Map<string, LeaveDirection>>(() => new Map());
  const [swipeOpenId, setSwipeOpenId] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [keyboardMode, setKeyboardMode] = useState(false);

  const openEtagRef = useRef<string | undefined>(undefined);
  const doneEtagRef = useRef<string | undefined>(undefined);
  const knownIdsRef = useRef<Set<string> | null>(null);

  // One-time silent migration: move any previously stored same-origin owner token
  // out of localStorage and into an HttpOnly session cookie.
  useEffect(() => {
    if (config.baseUrl || !config.ownerToken) return;
    let cancelled = false;
    signInSession({ baseUrl: "", ownerToken: "" }, config.ownerToken)
      .then(() => {
        if (cancelled) return;
        const clean: ConnectionConfig = { baseUrl: "", ownerToken: "" };
        saveConnection(clean);
        setConfig(clean);
      })
      .catch(() => {
        // Keep the token until the user signs in again if the server is temporarily unreachable.
      });
    return () => {
      cancelled = true;
    };
  }, [config.baseUrl, config.ownerToken]);

  const refresh = useCallback(
    async (opts?: { force?: boolean }) => {
      try {
        const [openRes, doneRes] = await Promise.all([
          fetchItems(config, {
            status: "open",
            etag: opts?.force ? undefined : openEtagRef.current,
          }),
          fetchItems(config, {
            status: "done",
            etag: opts?.force ? undefined : doneEtagRef.current,
          }),
        ]);
        if (!openRes.notModified) {
          openEtagRef.current = openRes.etag ?? undefined;
          setOpenItems(openRes.items);
        }
        if (!doneRes.notModified) {
          doneEtagRef.current = doneRes.etag ?? undefined;
          setDoneItems(doneRes.items);
        }
        setNowMs(Date.now());
        setError(null);
      } catch (err) {
        if (err instanceof UnauthorizedError) {
          setError(err.message);
          setConnectOpen(true);
        } else {
          setError(err instanceof Error ? err.message : "Unable to reach attn server");
        }
      } finally {
        setLoading(false);
      }
    },
    [config]
  );

  useEffect(() => {
    openEtagRef.current = undefined;
    doneEtagRef.current = undefined;
    knownIdsRef.current = null;
    setLoading(true);
    void refresh({ force: true });
  }, [refresh]);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
      if (document.visibilityState === "visible") {
        void refresh();
      }
    }, 3000);
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void refresh();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [refresh]);

  // Agent names for the peek header. Refetched when returning from the Agents screen.
  useEffect(() => {
    let cancelled = false;
    fetchAgents(config)
      .then((list) => {
        if (!cancelled) setAgents(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [config, page]);

  const agentName = useCallback(
    (item: AttnItem) => (item.agentId ? (agents.find((a) => a.id === item.agentId)?.name ?? null) : null),
    [agents]
  );

  // Items that arrive after the first load get the "new item" entrance; the initial render doesn't animate.
  const newIds = useMemo(() => {
    const known = knownIdsRef.current;
    if (!known) return new Set<string>();
    return new Set(openItems.filter((it) => !known.has(it.id)).map((it) => it.id));
  }, [openItems]);

  useEffect(() => {
    if (loading) return;
    const known = knownIdsRef.current ?? new Set<string>();
    for (const it of openItems) known.add(it.id);
    for (const it of doneItems) known.add(it.id);
    knownIdsRef.current = known;
  }, [openItems, doneItems, loading]);

  const { pinnedGroups, activeGroups, snoozedGroups, snoozedCount } = useMemo(() => {
    const pinned: AttnItem[] = [];
    const active: AttnItem[] = [];
    const snoozed: AttnItem[] = [];
    for (const item of openItems) {
      if (item.pinnedAt != null) pinned.push(item);
      else if (item.snoozedUntil && item.snoozedUntil > nowMs) snoozed.push(item);
      else active.push(item);
    }
    return {
      pinnedGroups: groupItems(pinned, (it) => it.pinnedAt ?? it.createdAt),
      activeGroups: groupItems(active, (it) => it.createdAt),
      snoozedGroups: groupItems(snoozed, (it) => it.createdAt),
      snoozedCount: snoozed.length,
    };
  }, [openItems, nowMs]);

  const archivedGroups = useMemo(() => groupItems(doneItems, (it) => it.createdAt), [doneItems]);

  const orderedItems = useMemo(
    () =>
      showArchived
        ? flatten(pinnedGroups, activeGroups, snoozedGroups, archivedGroups)
        : flatten(pinnedGroups, activeGroups, snoozedGroups),
    [showArchived, archivedGroups, pinnedGroups, activeGroups, snoozedGroups]
  );

  /* --------------------------------------------------------------- changes */

  const applyLocal = useCallback((updated: AttnItem) => {
    setOpenItems((prev) =>
      updated.status === "open" ? upsert(prev, updated) : prev.filter((it) => it.id !== updated.id)
    );
    setDoneItems((prev) =>
      updated.status === "done" ? upsert(prev, updated) : prev.filter((it) => it.id !== updated.id)
    );
    openEtagRef.current = undefined;
    doneEtagRef.current = undefined;
  }, []);

  /**
   * Applies a patch optimistically, shows "<done> · Undo", and on failure puts the item back and
   * shows an error toast with Retry that stays until dismissed.
   */
  const commitChange = useCallback(
    async (item: AttnItem, patch: ItemPatch, copy: ChangeCopy, opts: { undoable: boolean }) => {
      const updated: AttnItem = { ...item, ...patch };
      const revert = Object.fromEntries(
        Object.keys(patch).map((key) => [key, item[key as keyof ItemPatch] ?? null])
      ) as ItemPatch;

      applyLocal(updated);
      if (opts.undoable) {
        showToast({
          icon: copy.icon,
          message: copy.done,
          detail: item.text,
          action: {
            label: "Undo",
            onAction: () => void commitChange(updated, revert, COPY.undo, { undoable: false }),
          },
        });
      }

      try {
        await patchItem(config, item.id, patch);
      } catch (err) {
        applyLocal(item);
        if (err instanceof UnauthorizedError) setError(err.message);
        showToast({
          icon: CircleAlert,
          error: true,
          message: navigator.onLine ? `Couldn't ${copy.verb}` : `Offline, not ${copy.past}`,
          detail: item.text,
          action: {
            label: "Retry",
            onAction: () => void commitChange(item, patch, copy, opts),
          },
        });
      }
    },
    [applyLocal, config]
  );

  /** Slides the row out (and closes the gap) before the change lands in state. */
  const leaveThen = useCallback((id: string, direction: LeaveDirection, then: () => void) => {
    setSwipeOpenId((curr) => (curr === id ? null : curr));
    setLeaving((prev) => new Map(prev).set(id, direction));
    window.setTimeout(() => {
      then();
      setLeaving((prev) => {
        if (!prev.has(id)) return prev;
        const next = new Map(prev);
        next.delete(id);
        return next;
      });
    }, leaveDuration());
  }, []);

  const handleOpenLink = useCallback(
    (item: AttnItem) => {
      if (item.url) {
        openExternalUrl(item.url);
      }
      if (!item.seenAt) {
        const now = Date.now();
        setOpenItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, seenAt: now } : it)));
        void patchItem(config, item.id, { seenAt: now }).catch(() => {});
      }
    },
    [config]
  );

  const handleToggleDone = useCallback(
    (item: AttnItem, direction: LeaveDirection = "right") => {
      if (leaving.has(item.id)) return;
      if (item.status === "open") {
        const patch: ItemPatch = { status: "done", snoozedUntil: null };
        if (item.pinnedAt != null) patch.pinnedAt = null;
        leaveThen(item.id, direction, () => void commitChange(item, patch, COPY.archive, { undoable: true }));
      } else {
        leaveThen(item.id, direction, () =>
          void commitChange(item, { status: "open" }, COPY.restore, { undoable: true })
        );
      }
    },
    [commitChange, leaveThen, leaving]
  );

  const handleSnooze = useCallback(
    (item: AttnItem, minutes: number | null, direction?: LeaveDirection) => {
      if (leaving.has(item.id)) return;
      const patch: ItemPatch = { snoozedUntil: minutes === null ? null : Date.now() + minutes * 60_000 };
      const copy = minutes === null ? COPY.unsnooze : snoozeCopy(minutes);
      const run = () => void commitChange(item, patch, copy, { undoable: true });
      if (direction) leaveThen(item.id, direction, run);
      else run();
    },
    [commitChange, leaveThen, leaving]
  );

  const handleTogglePin = useCallback(
    (item: AttnItem) => {
      if (item.pinnedAt != null) {
        void commitChange(item, { pinnedAt: null }, COPY.unpin, { undoable: true });
        return;
      }
      // Pinned items are never snoozed, so pinning also wakes a snoozed item.
      const patch: ItemPatch = { pinnedAt: Date.now() };
      if (item.snoozedUntil) patch.snoozedUntil = null;
      void commitChange(item, patch, COPY.pin, { undoable: true });
    },
    [commitChange]
  );

  /* -------------------------------------------------------------- keyboard */

  useEffect(() => {
    if (!keyboardMode) return;
    const onMouseMove = () => setKeyboardMode(false);
    window.addEventListener("mousemove", onMouseMove, { once: true });
    return () => window.removeEventListener("mousemove", onMouseMove);
  }, [keyboardMode]);

  // Tapping anywhere outside an open swipe row closes it.
  useEffect(() => {
    if (!swipeOpenId) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest(`[data-row-id="${CSS.escape(swipeOpenId)}"]`)) return;
      setSwipeOpenId(null);
    };
    window.addEventListener("pointerdown", onPointerDown, true);
    return () => window.removeEventListener("pointerdown", onPointerDown, true);
  }, [swipeOpenId]);

  const activeIndex = activeId ? orderedItems.findIndex((it) => it.id === activeId) : -1;
  const activeItem = activeIndex >= 0 ? (orderedItems[activeIndex] ?? null) : null;

  const moveActive = useCallback(
    (delta: number) => {
      if (orderedItems.length === 0) return;
      const from = activeIndex === -1 ? (delta > 0 ? -1 : orderedItems.length) : activeIndex;
      const nextIndex = Math.min(orderedItems.length - 1, Math.max(0, from + delta));
      const next = orderedItems[nextIndex];
      if (!next) return;
      setActiveId(next.id);
      setKeyboardMode(true);
      const el = document.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(next.id)}"]`);
      el?.focus({ preventScroll: true });
      el?.scrollIntoView({ block: "nearest" });
    },
    [activeIndex, orderedItems]
  );

  // Queue shortcuts run only on the Queue page. Dialogs and menus are modal layers, so the SDK
  // already pauses page shortcuts while the peek sheet, settings or a menu is open.
  useEffect(() => {
    shortcuts.setScope("queue", page === "queue");
    return () => shortcuts.setScope("queue", false);
  }, [page]);

  const hasItems = () => orderedItems.length > 0;
  const hasActive = () => Boolean(activeItem);
  useShortcut("j", () => moveActive(1), { scope: "queue", repeat: true, when: hasItems, description: "Next item" });
  useShortcut("ArrowDown", () => moveActive(1), { scope: "queue", repeat: true, when: hasItems });
  useShortcut("k", () => moveActive(-1), { scope: "queue", repeat: true, when: hasItems, description: "Previous item" });
  useShortcut("ArrowUp", () => moveActive(-1), { scope: "queue", repeat: true, when: hasItems });
  // Enter and Space belong to a focused button or field; only a focused row (or nothing) hands them to the queue.
  const rowKeysFree = () => hasActive() && !isTypingTarget(document.activeElement);
  useShortcut(
    "Enter",
    () => {
      if (!activeItem) return;
      if (activeItem.url) handleOpenLink(activeItem);
      else setPeekItem(activeItem);
    },
    { scope: "queue", when: rowKeysFree, description: "Open session (or peek)" }
  );
  useShortcut("Space", () => activeItem && setPeekItem(activeItem), {
    scope: "queue",
    when: rowKeysFree,
    description: "Peek",
  });
  useShortcut(
    "p",
    () => {
      if (activeItem && activeItem.status === "open") handleTogglePin(activeItem);
    },
    { scope: "queue", when: () => Boolean(activeItem && activeItem.status === "open"), description: "Pin or unpin" }
  );
  useShortcut(
    "s",
    () => {
      if (!activeItem || activeItem.status !== "open" || activeItem.pinnedAt != null) return;
      if (activeItem.snoozedUntil && activeItem.snoozedUntil > Date.now()) {
        handleSnooze(activeItem, null);
        return;
      }
      const el = document.querySelector<HTMLElement>(`[data-row-id="${CSS.escape(activeItem.id)}"]`);
      if (el) void snoozeMenu.open({ payload: activeItem, anchor: el });
    },
    {
      scope: "queue",
      when: () => Boolean(activeItem && activeItem.status === "open" && activeItem.pinnedAt == null),
      description: "Snooze or wake",
    }
  );
  useShortcut("e", () => activeItem && handleToggleDone(activeItem), {
    scope: "queue",
    when: hasActive,
    description: "Archive or restore",
  });
  useShortcut("r", () => void refresh({ force: true }), { scope: "queue", description: "Refresh" });
  const openShortcutHelp = useCallback(() => {
    setShortcutHelp([
      {
        label: "Queue",
        items: [
          { keys: "J / K", description: "Move selection" },
          { keys: "R", description: "Refresh queue" },
          { keys: "?", description: "Keyboard shortcuts" },
        ],
      },
      {
        label: "Selected item",
        items: [
          { keys: "Enter", description: "Open session (or peek)" },
          { keys: "Space", description: "Peek details" },
          { keys: "P", description: "Pin or unpin" },
          { keys: "S", description: "Snooze or wake" },
          { keys: "E", description: "Archive or restore" },
        ],
      },
    ]);
  }, []);

  useShortcut("?", openShortcutHelp, { description: "Show keyboard shortcuts" });

  // Reflect live attention count (pinned + active) in the browser tab title.
  const attentionCount = useMemo(
    () =>
      pinnedGroups.reduce((sum, g) => sum + g.items.length, 0) +
      activeGroups.reduce((sum, g) => sum + g.items.length, 0),
    [pinnedGroups, activeGroups]
  );

  useEffect(() => {
    document.title = attentionCount > 0 ? `(${attentionCount}) attn` : "attn";
    return () => {
      document.title = "attn";
    };
  }, [attentionCount]);

  /* ---------------------------------------------------------------- render */

  const handlers: RowHandlers = {
    activeId: keyboardMode ? activeId : null,
    leaving,
    newIds,
    swipeOpenId,
    setSwipeOpenId,
    onFocusRow: (item) => setActiveId(item.id),
    onOpen: handleOpenLink,
    onPeek: setPeekItem,
    onArchive: handleToggleDone,
    onTogglePin: handleTogglePin,
    onSnooze: handleSnooze,
  };

  const relativeTime = (item: AttnItem) => formatRelativeTime(item.createdAt, nowMs);
  const snoozeTime = (item: AttnItem) =>
    item.snoozedUntil ? formatSnoozeUntil(item.snoozedUntil, nowMs) : relativeTime(item);

  const goToQueue = () => {
    setPage("queue");
    setShowArchived(false);
  };

  return (
    <div className="page">
      <header className="topbar">
        <button type="button" className="wordmark" onClick={goToQueue}>
          attn
        </button>

        <nav className="topbar-nav" aria-label="Primary">
          <button
            type="button"
            className="nav-btn"
            data-active={page === "agents"}
            aria-current={page === "agents" ? "page" : undefined}
            onClick={() => (page === "agents" ? goToQueue() : setPage("agents"))}
          >
            Agents
          </button>
          <button
            type="button"
            className="nav-btn nav-icon-btn"
            aria-label="Settings"
            title="Settings"
            onClick={() => setConnectOpen(true)}
          >
            <Settings size={18} />
          </button>
        </nav>
      </header>

      {page === "agents" ? (
        <AgentsView config={config} />
      ) : (
        <main className="queue" data-density={density}>
          {error ? (
            <div className="banner" role="alert">
              <CircleAlert className="banner-icon" size={16} aria-hidden="true" />
              <span className="banner-text">{error}</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConnectOpen(true)}>
                Settings
              </button>
            </div>
          ) : null}

          {loading && openItems.length === 0 && doneItems.length === 0 ? null : (
            <>
              {!error &&
              pinnedGroups.length === 0 &&
              activeGroups.length === 0 &&
              snoozedGroups.length === 0 ? (
                <div className="empty-queue">
                  {agents.length === 0 && doneItems.length === 0 ? (
                    <>
                      <p className="empty-queue-text">No agents connected yet</p>
                      <button type="button" className="btn btn-sm" onClick={() => setPage("agents")}>
                        Connect an agent
                      </button>
                    </>
                  ) : (
                    <p className="empty-queue-text">All clear</p>
                  )}
                </div>
              ) : null}
              <QueueSection
                label="Pinned"
                ariaLabel="Pinned"
                groups={pinnedGroups}
                variant="pinned"
                timeLabel={relativeTime}
                handlers={handlers}
              />
              <QueueSection
                label="Needs your attention"
                ariaLabel="Needs your attention"
                groups={activeGroups}
                variant="active"
                timeLabel={relativeTime}
                handlers={handlers}
              />
              <QueueSection
                label={`Snoozed (${snoozedCount})`}
                ariaLabel="Snoozed"
                groups={snoozedGroups}
                variant="snoozed"
                timeLabel={snoozeTime}
                handlers={handlers}
              />
              {doneItems.length > 0 ? (
                <section className="queue-section archive-section" data-variant="archived" aria-label="Archived">
                  <button
                    type="button"
                    className="archive-toggle"
                    aria-expanded={showArchived}
                    onClick={() => setShowArchived((v) => !v)}
                  >
                    <span>Archived ({doneItems.length})</span>
                    <ChevronRight className="archive-chevron" size={13} aria-hidden="true" />
                  </button>
                  {showArchived ? (
                    <QueueSection
                      ariaLabel="Archived items"
                      groups={archivedGroups}
                      variant="archived"
                      timeLabel={relativeTime}
                      handlers={handlers}
                    />
                  ) : null}
                </section>
              ) : null}
            </>
          )}
        </main>
      )}

      {page === "queue" ? (
        <button
          type="button"
          className="shortcut-fab"
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts (?)"
          onClick={openShortcutHelp}
        >
          ?
        </button>
      ) : null}

      <ContextPeekDialog
        item={peekItem}
        agentName={agentName}
        onClose={() => setPeekItem(null)}
        onOpenLink={handleOpenLink}
        onToggleDone={(item) => handleToggleDone(item)}
        onTogglePin={handleTogglePin}
        onSnooze={(item, minutes) => handleSnooze(item, minutes, minutes === null ? undefined : "left")}
      />

      <ConnectDialog
        open={connectOpen}
        onOpenChange={setConnectOpen}
        config={config}
        density={density}
        onDensityChange={setDensity}
        onSave={(next) => {
          saveConnection(next);
          setConfig({ ...next });
        }}
        onSendTest={async () => {
          await sendTestItem(
            config,
            "Test ping from attn",
            "Hold down on a row (or press Space on desktop) to open the full scrollable context panel."
          );
          goToQueue();
          openEtagRef.current = undefined;
          await refresh({ force: true });
        }}
      />

      <RowMenus
        onOpen={handleOpenLink}
        onPeek={setPeekItem}
        onArchive={handleToggleDone}
        onTogglePin={handleTogglePin}
        onSnooze={handleSnooze}
      />
      <ShortcutHelpDialog shortcuts={shortcutHelp} onClose={() => setShortcutHelp(null)} />
      <Toasts />
    </div>
  );
}
