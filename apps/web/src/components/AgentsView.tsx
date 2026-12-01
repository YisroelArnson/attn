import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Pencil, RefreshCw } from "lucide-react";
import {
  type AttnAgent,
  type AttnInvite,
  type ConnectionConfig,
  type CreatedInviteResponse,
  type SimpleAccess,
  createInvite,
  deleteAgent,
  deleteInvite,
  fetchAgents,
  fetchInvites,
  formatRelativeTime,
  toSimpleAccess,
  updateAgent,
} from "../api.js";
import { SegmentedControl } from "./SegmentedControl.js";

const ACCESS_SEGMENTS: ReadonlyArray<{ value: SimpleAccess; label: string }> = [
  { value: "read_own", label: "Standard" },
  { value: "admin", label: "Full" },
];

const setupPrompt = (invite: CreatedInviteResponse) => invite.setupPrompt ?? invite.botPrompt;

interface AgentsViewProps {
  config: ConnectionConfig;
}

export function AgentsView({ config }: AgentsViewProps) {
  const [agents, setAgents] = useState<AttnAgent[]>([]);
  const [invites, setInvites] = useState<AttnInvite[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [creating, setCreating] = useState(false);
  const [createdInvite, setCreatedInvite] = useState<CreatedInviteResponse | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  useEffect(() => {
    if (!confirmRemoveId) return;
    const timer = window.setTimeout(() => setConfirmRemoveId(null), 3000);
    return () => window.clearTimeout(timer);
  }, [confirmRemoveId]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [a, i] = await Promise.all([fetchAgents(config), fetchInvites(config)]);
      setAgents(a);
      setInvites(i);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load agents");
    } finally {
      setLoading(false);
    }
  }, [config]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  function copyText(key: string, text: string) {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 2000);
  }

  async function handleOneClickInvite() {
    setCreating(true);
    setError(null);
    try {
      const res = await createInvite(config, {});
      setCreatedInvite(res);
      copyText("prompt", setupPrompt(res));
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create invite");
    } finally {
      setCreating(false);
    }
  }

  async function handleAccessChange(agent: AttnAgent, nextRole: SimpleAccess) {
    setAgents((prev) => prev.map((a) => (a.id === agent.id ? { ...a, role: nextRole } : a)));
    try {
      const updated = await updateAgent(config, agent.id, { role: nextRole });
      setAgents((prev) => prev.map((a) => (a.id === agent.id ? updated : a)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update access");
      void loadAll();
    }
  }

  async function handleCommitRename(agent: AttnAgent) {
    const trimmed = renameDraft.trim();
    setRenamingId(null);
    if (!trimmed || trimmed === agent.name) return;
    setAgents((prev) => prev.map((a) => (a.id === agent.id ? { ...a, name: trimmed } : a)));
    try {
      const updated = await updateAgent(config, agent.id, { name: trimmed });
      setAgents((prev) => prev.map((a) => (a.id === agent.id ? updated : a)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to rename agent");
      void loadAll();
    }
  }

  async function handleToggleRevoke(agent: AttnAgent) {
    const nextRevoked = agent.revokedAt === null;
    try {
      const updated = await updateAgent(config, agent.id, { revoked: nextRevoked });
      setAgents((prev) => prev.map((a) => (a.id === agent.id ? updated : a)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update status");
    }
  }

  async function handleDeleteAgent(agent: AttnAgent) {
    setAgents((prev) => prev.filter((a) => a.id !== agent.id));
    try {
      await deleteAgent(config, agent.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove agent");
      void loadAll();
    }
  }

  async function handleCancelInvite(invite: AttnInvite) {
    setInvites((prev) => prev.filter((i) => i.id !== invite.id));
    try {
      await deleteInvite(config, invite.id);
    } catch {
      void loadAll();
    }
  }

  return (
    <div className="agents-page">
      <div className="agents-header">
        <div className="agents-header-text">
          <h1 className="page-title">Agents</h1>
          <p className="page-subtitle">Each agent gets its own revocable token.</p>
        </div>
        <button
          type="button"
          className="icon-btn agents-refresh-btn"
          aria-label="Refresh agents"
          title="Refresh"
          disabled={loading}
          onClick={() => void loadAll()}
        >
          <RefreshCw size={16} className={loading ? "spin-icon" : undefined} aria-hidden="true" />
        </button>
      </div>

      {error ? (
        <div className="banner" role="alert">
          <span className="banner-text">{error}</span>
        </div>
      ) : null}

      <section className="card-panel add-agent">
        {createdInvite ? (
          <div className="invite-ready" key="invite">
            <div className="invite-ready-head">
              <h2 className="invite-ready-title">Setup prompt copied</h2>
              <span className="invite-ready-meta">
                Single use · expires in 15 min · paste into any agent to connect
              </span>
            </div>

            <pre className="prompt-preview">{setupPrompt(createdInvite)}</pre>

            <div className="invite-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => copyText("prompt", setupPrompt(createdInvite))}
              >
                {copiedKey === "prompt" ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
                {copiedKey === "prompt" ? "Copied" : "Copy setup prompt"}
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => copyText("url", createdInvite.claimUrl)}>
                {copiedKey === "url" ? "Copied link" : "Copy raw link"}
              </button>
              <span className="invite-actions-spacer" />
              <button type="button" className="btn btn-ghost" onClick={() => setCreatedInvite(null)}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <div className="add-agent-bar" key="idle">
            <div className="invite-ready-head">
              <h2 className="invite-ready-title">Connect an agent</h2>
              <span className="invite-ready-meta">
                Single-use invite with Standard access. The agent names itself.
              </span>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              disabled={creating}
              onClick={() => void handleOneClickInvite()}
            >
              <Copy size={15} aria-hidden="true" />
              {creating ? "Creating…" : "Copy setup prompt"}
            </button>
          </div>
        )}
      </section>

      {invites.length > 0 ? (
        <section>
          <h2 className="panel-heading">Pending invites ({invites.length})</h2>
          <ul className="agents-list">
            {invites.map((inv) => (
              <li key={inv.id} className="agent-row">
                <div className="agent-identity">
                  <div className="agent-name">{inv.name || "Pending agent"}</div>
                  <div className="agent-meta">
                    <span>{toSimpleAccess(inv.role) === "admin" ? "Full" : "Standard"}</span>
                    <span className="agent-meta-sep" aria-hidden="true">·</span>
                    <span className="agent-meta-mono">
                      {Math.max(1, Math.round((inv.expiresAt - Date.now()) / 60_000))}m left
                    </span>
                  </div>
                </div>
                <div className="agent-controls">
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost agent-quiet-btn"
                    onClick={() => void handleCancelInvite(inv)}
                  >
                    Cancel
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section>
        <h2 className="panel-heading">Connected agents ({agents.length})</h2>
        {agents.length === 0 ? (
          <p className="empty-sub">No agents connected yet. Copy a setup prompt above to add one.</p>
        ) : (
          <ul className="agents-list">
            {agents.map((agent) => {
              const revoked = agent.revokedAt !== null;
              const isEditing = renamingId === agent.id;
              const statusLabel = revoked
                ? "Revoked"
                : agent.lastUsedAt
                  ? `Active ${formatRelativeTime(agent.lastUsedAt)}`
                  : "Connected";
              return (
                <li key={agent.id} className="agent-row" data-revoked={revoked}>
                  <div className="agent-identity">
                    {isEditing ? (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleCommitRename(agent);
                        }}
                      >
                        <input
                          className="agent-rename-input"
                          type="text"
                          value={renameDraft}
                          autoFocus
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onBlur={() => void handleCommitRename(agent)}
                          onKeyDown={(e) => {
                            if (e.key === "Escape") {
                              setRenamingId(null);
                            }
                          }}
                        />
                      </form>
                    ) : (
                      <button
                        type="button"
                        className="agent-name-btn"
                        title="Click to rename"
                        onClick={() => {
                          setRenamingId(agent.id);
                          setRenameDraft(agent.name);
                        }}
                      >
                        <span className="agent-name">{agent.name}</span>
                        <Pencil size={12} className="agent-rename-icon" aria-hidden="true" />
                      </button>
                    )}
                    <div className="agent-meta">
                      <span>{statusLabel}</span>
                      <span className="agent-meta-sep" aria-hidden="true">·</span>
                      <span className="agent-meta-mono">{agent.tokenPrefix}…</span>
                    </div>
                  </div>

                  <div className="agent-controls">
                    {revoked ? (
                      <span className="pill-subtle">
                        {toSimpleAccess(agent.role) === "admin" ? "Full" : "Standard"}
                      </span>
                    ) : (
                      <SegmentedControl
                        ariaLabel={`Access for ${agent.name}`}
                        options={ACCESS_SEGMENTS}
                        value={toSimpleAccess(agent.role)}
                        onChange={(next) => void handleAccessChange(agent, next)}
                      />
                    )}
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost agent-quiet-btn"
                      onClick={() => void handleToggleRevoke(agent)}
                    >
                      {revoked ? "Restore" : "Revoke"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-danger agent-remove-btn"
                      data-confirm={confirmRemoveId === agent.id}
                      onClick={() => {
                        if (confirmRemoveId === agent.id) {
                          setConfirmRemoveId(null);
                          void handleDeleteAgent(agent);
                        } else {
                          setConfirmRemoveId(agent.id);
                        }
                      }}
                    >
                      {confirmRemoveId === agent.id ? "Confirm?" : "Remove"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
