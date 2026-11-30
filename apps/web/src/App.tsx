import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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

type NavTab = "questions" | "inbox" | "search";

function formatDayLabel(timestampMs: number): string {
  const date = new Date(timestampMs);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

interface ProjectStack {
  key: string;
  label: string;
  count: number;
  summary: string;
  isArchive?: boolean;
}

export function App() {
  const [config, setConfig] = useState<ConnectionConfig>(() => loadConnection());
  const [navTab, setNavTab] = useState<NavTab>("inbox");
  const [statusView, setStatusView] = useState<AttnStatus>("open");
  const [projectFilter, setProjectFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [quickNote, setQuickNote] = useState("");
  const [submittingNote, setSubmittingNote] = useState(false);

  const [openItems, setOpenItems] = useState<AttnItem[]>([]);
  const [doneItems, setDoneItems] = useState<AttnItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [peekItem, setPeekItem] = useState<AttnItem | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);
  const [botsOpen, setBotsOpen] = useState(false);
  const [undoItem, setUndoItem] = useState<{ item: AttnItem; prevStatus: AttnStatus } | null>(null);

  const openEtagRef = useRef<string | undefined>(undefined);
  const doneEtagRef = useRef<string | undefined>(undefined);
  const undoTimerRef = useRef<number | null>(null);
  const bottomInputRef = useRef<HTMLInputElement | null>(null);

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

  // Visible rows based on active tab, project stack, or search
  const visibleItems = useMemo(() => {
    let base = statusView === "done" ? doneItems : openItems;
    if (navTab === "questions" && statusView === "open") {
      base = base.filter((i) => i.kind === "question");
    }
    if (projectFilter) {
      base = base.filter((i) => (i.project ?? "General") === projectFilter);
    }
    if (navTab === "search" && searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      base = [...openItems, ...doneItems].filter((i) =>
        [i.text, i.context, i.source, i.project].some((f) => f?.toLowerCase().includes(q))
      );
    }
    return base;
  }, [openItems, doneItems, statusView, navTab, projectFilter, searchQuery]);

  // Group project stacks for the bottom STACKS section
  const projectStacks = useMemo<ProjectStack[]>(() => {
    const grouped = new Map<string, AttnItem[]>();
    for (const item of openItems) {
      const key = item.project?.trim() || "General";
      const list = grouped.get(key) ?? [];
      list.push(item);
      grouped.set(key, list);
    }

    const stacks: ProjectStack[] = Array.from(grouped.entries())
      .sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0]))
      .map(([key, list]) => {
        const sources = Array.from(
          new Set(list.map((i) => i.source?.trim() || i.text.slice(0, 32)))
        );
        return {
          key,
          label: key,
          count: list.length,
          summary: sources.join(", "),
        };
      });

    if (doneItems.length > 0) {
      const doneSources = Array.from(
        new Set(doneItems.slice(0, 8).map((i) => i.source?.trim() || i.project?.trim() || "agent"))
      );
      stacks.push({
        key: "__archive__",
        label: "Archived",
        count: doneItems.length,
        summary: doneSources.join(", "),
        isArchive: true,
      });
    }

    return stacks;
  }, [openItems, doneItems]);

  // Compute left-gutter date labels (only show date on first row of each day group)
  const dateLabels = useMemo(() => {
    let lastDay = "";
    return visibleItems.map((item) => {
      const day = formatDayLabel(item.createdAt);
      if (day !== lastDay) {
        lastDay = day;
        return day;
      }
      return null;
    });
  }, [visibleItems]);

  useEffect(() => {
    setActiveIndex((idx) => Math.min(idx, Math.max(0, visibleItems.length - 1)));
  }, [visibleItems.length]);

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
      const updated = { ...item, status: nextStatus };

      if (nextStatus === "done") {
        setOpenItems((prev) => prev.filter((it) => it.id !== item.id));
        setDoneItems((prev) => [updated, ...prev.filter((it) => it.id !== item.id)]);
      } else {
        setDoneItems((prev) => prev.filter((it) => it.id !== item.id));
        setOpenItems((prev) => [updated, ...prev.filter((it) => it.id !== item.id)]);
      }

      openEtagRef.current = undefined;
      doneEtagRef.current = undefined;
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
    openEtagRef.current = undefined;
    doneEtagRef.current = undefined;
    try {
      await patchItem(config, item.id, { status: prevStatus });
      await refresh({ force: true });
    } catch {
      void refresh({ force: true });
    }
  }, [config, refresh, undoItem]);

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

  async function handleBottomSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (navTab === "search") return;
    const text = quickNote.trim();
    if (!text || submittingNote) return;
    setSubmittingNote(true);
    try {
      await sendTestItem(config, text, "");
      setQuickNote("");
      openEtagRef.current = undefined;
      await refresh({ force: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add note");
    } finally {
      setSubmittingNote(false);
    }
  }

  const modalOpen = Boolean(peekItem) || connectOpen || botsOpen;
  const activeItem = visibleItems[activeIndex] ?? null;

  useShortcut(
    "j",
    () => setActiveIndex((i) => Math.min(i + 1, Math.max(0, visibleItems.length - 1))),
    { when: () => !modalOpen && visibleItems.length > 0 }
  );
  useShortcut(
    "ArrowDown",
    (e) => {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, Math.max(0, visibleItems.length - 1)));
    },
    { when: () => !modalOpen && visibleItems.length > 0 }
  );
  useShortcut(
    "k",
    () => setActiveIndex((i) => Math.max(i - 1, 0)),
    { when: () => !modalOpen && visibleItems.length > 0 }
  );
  useShortcut(
    "ArrowUp",
    (e) => {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    },
    { when: () => !modalOpen && visibleItems.length > 0 }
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
    "/",
    (e) => {
      e.preventDefault();
      setNavTab("search");
      window.setTimeout(() => bottomInputRef.current?.focus(), 20);
    },
    { when: () => !modalOpen }
  );
  useShortcut(
    "r",
    () => {
      void refresh({ force: true });
    },
    { when: () => !modalOpen }
  );

  const sectionHeading =
    navTab === "search"
      ? searchQuery.trim()
        ? `RESULTS FOR "${searchQuery.trim()}"`
        : "SEARCH QUEUE"
      : statusView === "done"
        ? "ARCHIVED"
        : navTab === "questions"
          ? "QUESTIONS"
          : projectFilter
            ? projectFilter.toUpperCase()
            : "NEEDS YOUR ATTENTION";

  return (
    <div className="page">
      <header className="topbar">
        <div className="topbar-left" />

        <SegmentedControl
          className="nav-center"
          value={navTab}
          onValueChange={(next) => {
            const tab = (next === "questions" || next === "search" ? next : "inbox") as NavTab;
            setNavTab(tab);
            setStatusView("open");
            setProjectFilter(null);
            if (tab === "search") {
              window.setTimeout(() => bottomInputRef.current?.focus(), 20);
            } else {
              setSearchQuery("");
            }
          }}
        >
          <SegmentedControlIndicator className="nav-indicator" />
          <SegmentedControlItem className="nav-tab" value="questions" aria-label="Questions" title="Questions">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
            </svg>
          </SegmentedControlItem>
          <SegmentedControlItem className="nav-tab" value="inbox" aria-label="Inbox" title="Needs your attention">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="22 12 16 12 14 15 10 15 8 12 2 12" />
              <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
            </svg>
          </SegmentedControlItem>
          <SegmentedControlItem className="nav-tab" value="search" aria-label="Search" title="Search (/)">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
          </SegmentedControlItem>
        </SegmentedControl>

        <div className="topbar-right">
          <button
            type="button"
            className="subtle-icon-btn"
            onClick={() => setBotsOpen(true)}
            title="Bots & one-time invites"
            aria-label="Bots and invites"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
            </svg>
          </button>
          <button
            type="button"
            className="avatar-btn"
            onClick={() => setConnectOpen(true)}
            title="Connect & pair iPhone"
            aria-label="Connect and pair iPhone"
          >
            a
          </button>
        </div>
      </header>

      <main className="feed-wrap">
        {error ? (
          <div className="banner" role="alert">
            <span>{error}</span>
            <button type="button" className="icon-btn" onClick={() => setConnectOpen(true)}>
              Connect
            </button>
          </div>
        ) : null}

        {(projectFilter || statusView === "done") ? (
          <div className="filter-crumb">
            <span>{statusView === "done" ? "Archived" : projectFilter}</span>
            <button
              type="button"
              className="filter-crumb-clear"
              aria-label="Back to inbox"
              onClick={() => {
                setProjectFilter(null);
                setStatusView("open");
                setNavTab("inbox");
              }}
            >
              ×
            </button>
          </div>
        ) : null}

        <h2 className="section-kicker">{sectionHeading}</h2>

        {loading && visibleItems.length === 0 ? (
          <div className="empty-state">
            <p className="empty-sub">Loading…</p>
          </div>
        ) : visibleItems.length === 0 ? (
          <div className="empty-state">
            <p className="empty-title">
              {navTab === "questions"
                ? "No open questions"
                : statusView === "done"
                  ? "Nothing archived yet"
                  : "All clear"}
            </p>
            <p className="empty-sub">
              {navTab === "search"
                ? "Type below to filter across open and archived items."
                : "Updates and questions from your agents appear here."}
            </p>
          </div>
        ) : (
          <ul className="queue-list" role="listbox" aria-label="Agent attention queue">
            {visibleItems.map((item, index) => (
              <QueueItemRow
                key={item.id}
                item={item}
                dateLabel={dateLabels[index] ?? null}
                active={index === activeIndex}
                onFocusRow={() => setActiveIndex(index)}
                onOpen={handleOpenLink}
                onPeek={setPeekItem}
                onToggleDone={handleToggleDone}
              />
            ))}
          </ul>
        )}

        {navTab === "inbox" && statusView === "open" && !projectFilter && projectStacks.length > 0 ? (
          <section aria-label="Project stacks">
            <h2 className="section-kicker section-kicker-stacks">STACKS</h2>
            <ul className="stacks-list">
              {projectStacks.map((stack) => (
                <li
                  key={stack.key}
                  className="stack-row"
                  onClick={() => {
                    if (stack.isArchive) {
                      setStatusView("done");
                      setProjectFilter(null);
                    } else {
                      setStatusView("open");
                      setProjectFilter(stack.label);
                    }
                  }}
                >
                  <div className="stack-icon-cell" aria-hidden="true">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="22 12 16 12 14 15 10 15 8 12 2 12" />
                      <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
                    </svg>
                  </div>
                  <div className="stack-body">
                    <span className="stack-name">{stack.label}</span>
                    <span className="stack-count">{stack.count}</span>
                    <span className="stack-summary">{stack.summary}</span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </main>

      <div className="bottom-dock">
        <form className="bottom-bar" onSubmit={handleBottomSubmit}>
          <input
            ref={bottomInputRef}
            className="bottom-input"
            type="text"
            placeholder={
              navTab === "search" ? "Search agents, projects, or updates…" : "Add a note to your queue…"
            }
            value={navTab === "search" ? searchQuery : quickNote}
            onChange={(e) => {
              if (navTab === "search") setSearchQuery(e.target.value);
              else setQuickNote(e.target.value);
            }}
          />
          {navTab === "search" && searchQuery ? (
            <button
              type="button"
              className="send-circle-btn"
              aria-label="Clear search"
              onClick={() => setSearchQuery("")}
            >
              ×
            </button>
          ) : (
            <button
              type="submit"
              className="send-circle-btn"
              data-ready={navTab !== "search" && quickNote.trim().length > 0}
              disabled={navTab === "search" || !quickNote.trim() || submittingNote}
              aria-label="Send to queue"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="19" x2="12" y2="5" />
                <polyline points="5 12 12 5 19 12" />
              </svg>
            </button>
          )}
        </form>
      </div>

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
            "Test ping from attn web",
            "Long-press (iOS) or press Space (desktop) on any item to read full agent context."
          );
          setStatusView("open");
          setNavTab("inbox");
          setProjectFilter(null);
          openEtagRef.current = undefined;
          await refresh({ force: true });
        }}
      />

      {undoItem ? (
        <div className="undo-toast" role="status" aria-live="polite">
          <span>{undoItem.prevStatus === "open" ? "Archived" : "Restored"}</span>
          <button type="button" className="undo-btn" onClick={() => void handleUndo()}>
            Undo
          </button>
        </div>
      ) : null}
    </div>
  );
}
