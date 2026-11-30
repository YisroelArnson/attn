import { useCallback, useEffect, useRef, useState } from "react";
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from "@ui-sdk/react/segmented-control";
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
import { BotsDialog } from "./components/BotsDialog.js";
import { ConnectDialog } from "./components/ConnectDialog.js";
import { ContextPeekDialog } from "./components/ContextPeekDialog.js";
import { QueueItemRow } from "./components/QueueItemRow.js";

function getInitialStatus(): AttnStatus {
  const tab = new URLSearchParams(window.location.search).get("status");
  return tab === "done" ? "done" : "open";
}

export function App() {
  const [config, setConfig] = useState<ConnectionConfig>(() => loadConnection());
  const [status, setStatus] = useState<AttnStatus>(() => getInitialStatus());
  const [items, setItems] = useState<AttnItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [peekItem, setPeekItem] = useState<AttnItem | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);
  const [botsOpen, setBotsOpen] = useState(false);
  const [undoItem, setUndoItem] = useState<{ item: AttnItem; prevStatus: AttnStatus } | null>(null);

  const etagRef = useRef<string | undefined>(undefined);
  const undoTimerRef = useRef<number | null>(null);

  const syncStatusUrl = useCallback((next: AttnStatus) => {
    const url = new URL(window.location.href);
    if (next === "open") {
      url.searchParams.delete("status");
    } else {
      url.searchParams.set("status", next);
    }
    window.history.replaceState(null, "", url.toString());
  }, []);

  const refresh = useCallback(
    async (opts?: { force?: boolean }) => {
      try {
        const res = await fetchItems(config, {
          status,
          etag: opts?.force ? undefined : etagRef.current,
        });
        if (!res.notModified) {
          etagRef.current = res.etag ?? undefined;
          setItems(res.items);
          setActiveIndex((idx) => Math.min(idx, Math.max(0, res.items.length - 1)));
        }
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
    [config, status]
  );

  // Initial load & status/config change
  useEffect(() => {
    etagRef.current = undefined;
    setLoading(true);
    void refresh({ force: true });
  }, [refresh]);

  // Lightweight ETag polling when page is visible
  useEffect(() => {
    const interval = window.setInterval(() => {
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

  const handleOpenLink = useCallback(
    (item: AttnItem) => {
      if (item.url) {
        openExternalUrl(item.url);
      }
      if (!item.seenAt) {
        const now = Date.now();
        setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, seenAt: now } : it)));
        void patchItem(config, item.id, { seenAt: now }).catch(() => {});
      }
    },
    [config]
  );

  const showUndo = useCallback((item: AttnItem, prevStatus: AttnStatus) => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
    }
    setUndoItem({ item, prevStatus });
    undoTimerRef.current = window.setTimeout(() => {
      setUndoItem(null);
    }, 4500);
  }, []);

  const handleToggleDone = useCallback(
    async (item: AttnItem) => {
      const nextStatus: AttnStatus = item.status === "open" ? "done" : "open";
      // Optimistic removal from current view
      setItems((prev) => prev.filter((it) => it.id !== item.id));
      etagRef.current = undefined;
      showUndo(item, item.status);

      try {
        await patchItem(config, item.id, { status: nextStatus });
      } catch {
        void refresh({ force: true });
      }
    },
    [config, refresh, showUndo]
  );

  const handleUndo = useCallback(async () => {
    if (!undoItem) return;
    const { item, prevStatus } = undoItem;
    setUndoItem(null);
    etagRef.current = undefined;
    try {
      await patchItem(config, item.id, { status: prevStatus });
      await refresh({ force: true });
    } catch {
      void refresh({ force: true });
    }
  }, [config, refresh, undoItem]);

  const handleDelete = useCallback(
    async (item: AttnItem) => {
      setItems((prev) => prev.filter((it) => it.id !== item.id));
      etagRef.current = undefined;
      try {
        await deleteItem(config, item.id);
      } catch {
        void refresh({ force: true });
      }
    },
    [config, refresh]
  );

  const modalOpen = Boolean(peekItem) || connectOpen || botsOpen;
  const activeItem = items[activeIndex] ?? null;

  // Keyboard shortcuts via @ui-sdk/react/shortcuts
  useShortcut(
    "j",
    () => setActiveIndex((i) => Math.min(i + 1, Math.max(0, items.length - 1))),
    { when: () => !modalOpen && items.length > 0 }
  );
  useShortcut(
    "ArrowDown",
    (e) => {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, Math.max(0, items.length - 1)));
    },
    { when: () => !modalOpen && items.length > 0 }
  );
  useShortcut(
    "k",
    () => setActiveIndex((i) => Math.max(i - 1, 0)),
    { when: () => !modalOpen && items.length > 0 }
  );
  useShortcut(
    "ArrowUp",
    (e) => {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    },
    { when: () => !modalOpen && items.length > 0 }
  );
  useShortcut(
    "Enter",
    (e) => {
      if (!activeItem) return;
      e.preventDefault();
      if (activeItem.url) handleOpenLink(activeItem);
      else setPeekItem(activeItem);
    },
    { when: () => !modalOpen && Boolean(activeItem) }
  );
  useShortcut(
    "Space",
    (e) => {
      if (!activeItem) return;
      e.preventDefault();
      setPeekItem(activeItem);
    },
    { when: () => !modalOpen && Boolean(activeItem) }
  );
  useShortcut(
    "e",
    () => {
      if (activeItem) void handleToggleDone(activeItem);
    },
    { when: () => !modalOpen && Boolean(activeItem) }
  );
  useShortcut(
    "r",
    () => {
      void refresh({ force: true });
    },
    { when: () => !modalOpen }
  );
  useShortcut(
    "1",
    () => {
      setStatus("open");
      syncStatusUrl("open");
    },
    { when: () => !modalOpen }
  );
  useShortcut(
    "2",
    () => {
      setStatus("done");
      syncStatusUrl("done");
    },
    { when: () => !modalOpen }
  );

  return (
    <main className="shell">
      <header className="topbar">
        <div className="brand">
          <h1 className="brand-title">attn</h1>
          <span className="count-pill" aria-label={`${items.length} items`}>
            {items.length}
          </span>
        </div>
        <div className="topbar-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={() => void refresh({ force: true })}
            title="Refresh (R)"
          >
            Refresh
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setBotsOpen(true)}
          >
            Bots
          </button>
          <button
            type="button"
            className="icon-btn"
            onClick={() => setConnectOpen(true)}
          >
            Connect
          </button>
        </div>
      </header>

      <div className="controls-row">
        <SegmentedControl
          className="segmented"
          value={status}
          onValueChange={(next) => {
            const nextStatus = next === "done" ? "done" : "open";
            setStatus(nextStatus);
            syncStatusUrl(nextStatus);
          }}
        >
          <SegmentedControlIndicator className="segmented-indicator" />
          <SegmentedControlItem className="segmented-item" value="open">
            Open
          </SegmentedControlItem>
          <SegmentedControlItem className="segmented-item" value="done">
            Done
          </SegmentedControlItem>
        </SegmentedControl>

        <div className="kbd-hint" aria-hidden="true">
          <span>
            <span className="kbd">Space</span> peek
          </span>
          <span>
            <span className="kbd">Enter</span> open
          </span>
          <span>
            <span className="kbd">E</span> done
          </span>
        </div>
      </div>

      {error ? (
        <div className="banner" role="alert">
          <span>{error}</span>
          <button type="button" className="icon-btn" onClick={() => setConnectOpen(true)}>
            Settings
          </button>
        </div>
      ) : null}

      {loading && items.length === 0 ? (
        <div className="empty-state">
          <p className="empty-sub">Loading…</p>
        </div>
      ) : items.length === 0 ? (
        <div className="empty-state">
          <p className="empty-title">{status === "open" ? "Queue is clear" : "No archived items"}</p>
          <p className="empty-sub">
            {status === "open"
              ? "When an agent posts an update or question, it appears here immediately."
              : "Items you mark done will show up here."}
          </p>
        </div>
      ) : (
        <ul className="queue-list" role="listbox" aria-label="Agent attention queue">
          {items.map((item, index) => (
            <QueueItemRow
              key={item.id}
              item={item}
              active={index === activeIndex}
              onFocusRow={() => setActiveIndex(index)}
              onOpen={handleOpenLink}
              onPeek={setPeekItem}
              onToggleDone={handleToggleDone}
            />
          ))}
        </ul>
      )}

      <ContextPeekDialog
        item={peekItem}
        onClose={() => setPeekItem(null)}
        onOpenLink={handleOpenLink}
        onToggleDone={handleToggleDone}
        onDelete={handleDelete}
      />

      <BotsDialog
        open={botsOpen}
        onOpenChange={setBotsOpen}
        config={config}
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
            "Test ping from attn web — ready for agents",
            "Long-press (iOS) or press Space (desktop) on any item to read full agent context."
          );
          setStatus("open");
          syncStatusUrl("open");
          etagRef.current = undefined;
          await refresh({ force: true });
        }}
      />

      {undoItem ? (
        <div className="undo-toast" role="status" aria-live="polite">
          <span>{undoItem.prevStatus === "open" ? "Marked done" : "Reopened"}</span>
          <button type="button" className="undo-btn" onClick={() => void handleUndo()}>
            Undo
          </button>
        </div>
      ) : null}
    </main>
  );
}
