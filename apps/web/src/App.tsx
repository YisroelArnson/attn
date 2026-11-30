import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useShortcut } from "@ui-sdk/react/shortcuts";
import {
  type AttnItem,
  type AttnStatus,
  type ConnectionConfig,
  UnauthorizedError,
  deleteItem,
  fetchItems,
  loadConnection,
  openExternalUrl,
  patchItem,
  saveConnection,
  sendTestItem,
} from "./api.js";
import { AgentsView } from "./components/AgentsView.js";
import { ConnectDialog } from "./components/ConnectDialog.js";
import { ContextPeekDialog } from "./components/ContextPeekDialog.js";
import { QueueItemRow } from "./components/QueueItemRow.js";

type ActivePage = "queue" | "agents";

function formatDayLabel(timestampMs: number): string {
  return new Date(timestampMs).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

function formatSnoozeUntil(timestampMs: number): string {
  const diffMin = Math.max(1, Math.round((timestampMs - Date.now()) / 60_000));
  if (diffMin < 60) return `in ${diffMin}m`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `in ${diffHr}h`;
  return new Date(timestampMs).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function App() {
  const [config, setConfig] = useState<ConnectionConfig>(() => loadConnection());
  const [page, setPage] = useState<ActivePage>("queue");
  const [showArchived, setShowArchived] = useState(false);

  const [openItems, setOpenItems] = useState<AttnItem[]>([]);
  const [doneItems, setDoneItems] = useState<AttnItem[]>([]);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [peekItem, setPeekItem] = useState<AttnItem | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);
  const [undoToast, setUndoToast] = useState<{
    label: string;
    item: AttnItem;
    patch: { status?: AttnStatus; snoozedUntil?: number | null };
  } | null>(null);

  const openEtagRef = useRef<string | undefined>(undefined);
  const doneEtagRef = useRef<string | undefined>(undefined);
  const undoTimerRef = useRef<number | null>(null);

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

  const activeQueue = useMemo(
    () => openItems.filter((item) => !item.snoozedUntil || item.snoozedUntil <= nowMs),
    [openItems, nowMs]
  );

  const snoozedQueue = useMemo(
    () =>
      openItems
        .filter((item) => Boolean(item.snoozedUntil && item.snoozedUntil > nowMs))
        .sort((a, b) => (a.snoozedUntil ?? 0) - (b.snoozedUntil ?? 0)),
    [openItems, nowMs]
  );

  const primaryList = showArchived ? doneItems : activeQueue;

  const dateLabels = useMemo(() => {
    let lastDay = "";
    return primaryList.map((item) => {
      const day = formatDayLabel(item.createdAt);
      if (day !== lastDay) {
        lastDay = day;
        return day;
      }
      return null;
    });
  }, [primaryList]);

  useEffect(() => {
    setActiveIndex((idx) => Math.min(idx, Math.max(0, primaryList.length - 1)));
  }, [primaryList.length]);

  const showUndo = useCallback(
    (label: string, item: AttnItem, patch: { status?: AttnStatus; snoozedUntil?: number | null }) => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
      setUndoToast({ label, item, patch });
      undoTimerRef.current = window.setTimeout(() => {
        setUndoToast(null);
      }, 4500);
    },
    []
  );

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
    async (item: AttnItem) => {
      const nextStatus: AttnStatus = item.status === "open" ? "done" : "open";
      const updated = { ...item, status: nextStatus, snoozedUntil: null };

      if (nextStatus === "done") {
        setOpenItems((prev) => prev.filter((it) => it.id !== item.id));
        setDoneItems((prev) => [updated, ...prev.filter((it) => it.id !== item.id)]);
      } else {
        setDoneItems((prev) => prev.filter((it) => it.id !== item.id));
        setOpenItems((prev) => [updated, ...prev.filter((it) => it.id !== item.id)]);
      }

      openEtagRef.current = undefined;
      doneEtagRef.current = undefined;
      showUndo(nextStatus === "done" ? "Archived" : "Restored", item, {
        status: item.status,
        snoozedUntil: item.snoozedUntil,
      });

      try {
        await patchItem(config, item.id, { status: nextStatus, snoozedUntil: null });
      } catch {
        void refresh({ force: true });
      }
    },
    [config, refresh, showUndo]
  );

  const handleSnooze = useCallback(
    async (item: AttnItem, minutes: number | null) => {
      const nextUntil = minutes === null ? null : Date.now() + minutes * 60_000;
      setOpenItems((prev) =>
        prev.map((it) => (it.id === item.id ? { ...it, snoozedUntil: nextUntil } : it))
      );
      openEtagRef.current = undefined;
      const label =
        minutes === null
          ? "Unsnoozed"
          : minutes >= 60 * 24
            ? "Snoozed for 24h"
            : minutes >= 60
              ? `Snoozed for ${Math.round(minutes / 60)}h`
              : `Snoozed for ${minutes}m`;
      showUndo(label, item, { snoozedUntil: item.snoozedUntil });

      try {
        await patchItem(config, item.id, { snoozedUntil: nextUntil });
      } catch {
        void refresh({ force: true });
      }
    },
    [config, refresh, showUndo]
  );

  const handleUndo = useCallback(async () => {
    if (!undoToast) return;
    const { item, patch } = undoToast;
    setUndoToast(null);
    openEtagRef.current = undefined;
    doneEtagRef.current = undefined;
    try {
      await patchItem(config, item.id, patch);
      await refresh({ force: true });
    } catch {
      void refresh({ force: true });
    }
  }, [config, refresh, undoToast]);

  const handleDelete = useCallback(
    async (item: AttnItem) => {
      setOpenItems((prev) => prev.filter((it) => it.id !== item.id));
      setDoneItems((prev) => prev.filter((it) => it.id !== item.id));
      openEtagRef.current = undefined;
      doneEtagRef.current = undefined;
      try {
        await deleteItem(config, item.id);
      } catch {
        void refresh({ force: true });
      }
    },
    [config, refresh]
  );

  const shortcutsEnabled = page === "queue" && !peekItem && !connectOpen;
  const activeItem = primaryList[activeIndex] ?? null;

  useShortcut(
    "j",
    () => setActiveIndex((i) => Math.min(i + 1, Math.max(0, primaryList.length - 1))),
    { when: () => shortcutsEnabled && primaryList.length > 0 }
  );
  useShortcut(
    "ArrowDown",
    (e) => {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, Math.max(0, primaryList.length - 1)));
    },
    { when: () => shortcutsEnabled && primaryList.length > 0 }
  );
  useShortcut(
    "k",
    () => setActiveIndex((i) => Math.max(i - 1, 0)),
    { when: () => shortcutsEnabled && primaryList.length > 0 }
  );
  useShortcut(
    "ArrowUp",
    (e) => {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    },
    { when: () => shortcutsEnabled && primaryList.length > 0 }
  );
  useShortcut(
    "Enter",
    (e) => {
      if (!activeItem) return;
      e.preventDefault();
      if (activeItem.url) handleOpenLink(activeItem);
      else setPeekItem(activeItem);
    },
    { when: () => shortcutsEnabled && Boolean(activeItem) }
  );
  useShortcut(
    "Space",
    (e) => {
      if (!activeItem) return;
      e.preventDefault();
      setPeekItem(activeItem);
    },
    { when: () => shortcutsEnabled && Boolean(activeItem) }
  );
  useShortcut(
    "e",
    () => {
      if (activeItem) void handleToggleDone(activeItem);
    },
    { when: () => shortcutsEnabled && Boolean(activeItem) }
  );
  useShortcut(
    "r",
    () => {
      void refresh({ force: true });
    },
    { when: () => shortcutsEnabled }
  );

  return (
    <div className="page">
      <header className="topbar">
        <button
          type="button"
          className="wordmark"
          onClick={() => {
            setPage("queue");
            setShowArchived(false);
          }}
        >
          attn
        </button>

        <nav className="topbar-nav" aria-label="Primary">
          <button
            type="button"
            className="text-nav-btn"
            data-active={page === "queue" && !showArchived}
            onClick={() => {
              setPage("queue");
              setShowArchived(false);
            }}
          >
            Queue
          </button>
          <button
            type="button"
            className="text-nav-btn"
            data-active={page === "agents"}
            onClick={() => setPage("agents")}
          >
            Agents
          </button>
          <button
            type="button"
            className="text-nav-btn"
            onClick={() => setConnectOpen(true)}
          >
            Settings
          </button>
        </nav>
      </header>

      {page === "agents" ? (
        <AgentsView config={config} />
      ) : (
        <main>
          {error ? (
            <div className="banner" role="alert">
              <span>{error}</span>
              <button type="button" className="btn btn-sm" onClick={() => setConnectOpen(true)}>
                Settings
              </button>
            </div>
          ) : null}

          <section className="section-block">
            <div className="section-grid">
              <h2 className="section-kicker">
                {showArchived ? `Archived (${doneItems.length})` : "Needs your attention"}
              </h2>
            </div>

            {loading && primaryList.length === 0 ? (
              <div className="empty-grid">
                <div className="empty-cell">
                  <p className="empty-sub">Loading…</p>
                </div>
              </div>
            ) : primaryList.length === 0 ? (
              <div className="empty-grid">
                <div className="empty-cell">
                  <p className="empty-title">{showArchived ? "Nothing archived" : "Queue is clear"}</p>
                  <p className="empty-sub">
                    {showArchived
                      ? "Items you settle appear here."
                      : "Updates and questions from your agents appear here."}
                  </p>
                </div>
              </div>
            ) : (
              <ul className="queue-list" role="listbox" aria-label="Attention queue">
                {primaryList.map((item, index) => (
                  <QueueItemRow
                    key={item.id}
                    item={item}
                    dateLabel={dateLabels[index] ?? null}
                    active={index === activeIndex}
                    onFocusRow={() => setActiveIndex(index)}
                    onOpen={handleOpenLink}
                    onPeek={setPeekItem}
                    onToggleDone={handleToggleDone}
                    onSnooze={handleSnooze}
                  />
                ))}
              </ul>
            )}
          </section>

          {!showArchived && snoozedQueue.length > 0 ? (
            <section className="section-block">
              <div className="section-grid">
                <h2 className="section-kicker">Snoozed ({snoozedQueue.length})</h2>
              </div>
              <ul className="queue-list" aria-label="Snoozed items">
                {snoozedQueue.map((item) => (
                  <QueueItemRow
                    key={item.id}
                    item={item}
                    dateLabel={null}
                    snoozeLabel={item.snoozedUntil ? formatSnoozeUntil(item.snoozedUntil) : null}
                    active={false}
                    onFocusRow={() => {}}
                    onOpen={handleOpenLink}
                    onPeek={setPeekItem}
                    onToggleDone={handleToggleDone}
                    onSnooze={handleSnooze}
                  />
                ))}
              </ul>
            </section>
          ) : null}

          <div className="section-grid">
            <div className="section-kicker">
              <button
                type="button"
                className="subtle-footer-link"
                onClick={() => setShowArchived((v) => !v)}
              >
                {showArchived
                  ? "← Back to Queue"
                  : `View Archived${doneItems.length > 0 ? ` (${doneItems.length})` : ""}`}
              </button>
            </div>
          </div>
        </main>
      )}

      <ContextPeekDialog
        item={peekItem}
        onClose={() => setPeekItem(null)}
        onOpenLink={handleOpenLink}
        onToggleDone={handleToggleDone}
        onSnooze={handleSnooze}
        onDelete={handleDelete}
      />

      <ConnectDialog
        open={connectOpen}
        onOpenChange={setConnectOpen}
        config={config}
        onSave={(next) => {
          saveConnection(next);
          setConfig(next);
        }}
        onSendTest={async () => {
          await sendTestItem(
            config,
            "Test ping from attn",
            "Hold down on iPhone (or press Space on desktop) to open the full scrollable context panel."
          );
          setPage("queue");
          setShowArchived(false);
          openEtagRef.current = undefined;
          await refresh({ force: true });
        }}
      />

      {undoToast ? (
        <div className="undo-toast" role="status" aria-live="polite">
          <span>{undoToast.label}</span>
          <button type="button" className="undo-btn" onClick={() => void handleUndo()}>
            Undo
          </button>
        </div>
      ) : null}
    </div>
  );
}
