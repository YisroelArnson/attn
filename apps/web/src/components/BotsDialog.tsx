import { useCallback, useEffect, useState } from "react";
import {
  Dialog,
  DialogBackdrop,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@ui-sdk/react/dialog";
import {
  AGENT_ROLE_OPTIONS,
  type AgentRole,
  type AttnAgent,
  type AttnInvite,
  type ConnectionConfig,
  type CreatedInviteResponse,
  createInvite,
  deleteAgent,
  deleteInvite,
  fetchAgents,
  fetchInvites,
  formatRelativeTime,
  updateAgent,
} from "../api.js";

interface BotsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config: ConnectionConfig;
}

export function BotsDialog({ open, onOpenChange, config }: BotsDialogProps) {
  const [agents, setAgents] = useState<AttnAgent[]>([]);
  const [invites, setInvites] = useState<AttnInvite[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [role, setRole] = useState<AgentRole>("read_own");
  const [project, setProject] = useState("");
  const [creating, setCreating] = useState(false);
  const [createdInvite, setCreatedInvite] = useState<CreatedInviteResponse | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [a, i] = await Promise.all([fetchAgents(config), fetchInvites(config)]);
      setAgents(a);
      setInvites(i);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load bots");
    } finally {
      setLoading(false);
    }
  }, [config]);

  useEffect(() => {
    if (open) {
      void loadAll();
    } else {
      setCreatedInvite(null);
      setCopiedKey(null);
    }
  }, [open, loadAll]);

  function copyText(key: string, text: string) {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 1800);
  }

  async function handleCreateInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const res = await createInvite(config, {
        name: name.trim(),
        role,
        project: project.trim() || undefined,
      });
      setCreatedInvite(res);
      setName("");
      setProject("");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create invite");
    } finally {
      setCreating(false);
    }
  }

  async function handleRoleChange(agent: AttnAgent, nextRole: AgentRole) {
    setAgents((prev) => prev.map((a) => (a.id === agent.id ? { ...a, role: nextRole } : a)));
    try {
      const updated = await updateAgent(config, agent.id, { role: nextRole });
      setAgents((prev) => prev.map((a) => (a.id === agent.id ? updated : a)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update permission");
      void loadAll();
    }
  }

  async function handleToggleRevoke(agent: AttnAgent) {
    const nextRevoked = agent.revokedAt === null;
    try {
      const updated = await updateAgent(config, agent.id, { revoked: nextRevoked });
      setAgents((prev) => prev.map((a) => (a.id === agent.id ? updated : a)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update bot status");
    }
  }

  async function handleDeleteAgent(agent: AttnAgent) {
    setAgents((prev) => prev.filter((a) => a.id !== agent.id));
    try {
      await deleteAgent(config, agent.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete bot");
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

  const selectedRoleHint = AGENT_ROLE_OPTIONS.find((r) => r.value === role)?.hint ?? "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogBackdrop className="dialog-backdrop" />
      <DialogContent className="dialog-content dialog-wide">
        <div className="dialog-header">
          <div>
            <DialogTitle className="dialog-title">Bots &amp; One-Time Invites</DialogTitle>
            <DialogDescription className="dialog-desc">
              Generate single-use invite links for Grokbot, Claude Code, Codex, or any agent — adjust or revoke access anytime.
            </DialogDescription>
          </div>
          <DialogClose className="icon-btn" aria-label="Close">
            Esc
          </DialogClose>
        </div>

        {error ? (
          <div className="banner" role="alert">
            <span>{error}</span>
          </div>
        ) : null}

        <form className="invite-form" onSubmit={handleCreateInvite}>
          <div className="field-row">
            <div className="field">
              <label htmlFor="bot-name">Bot / Agent Name</label>
              <input
                id="bot-name"
                type="text"
                placeholder="grokbot, claude-mac, codex…"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="bot-role">Permission</label>
              <select
                id="bot-role"
                value={role}
                onChange={(e) => setRole(e.target.value as AgentRole)}
              >
                {AGENT_ROLE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="field-row field-row-submit">
            <div className="field">
              <label htmlFor="bot-project">Default Project (optional)</label>
              <input
                id="bot-project"
                type="text"
                placeholder="e.g. billing-api"
                value={project}
                onChange={(e) => setProject(e.target.value)}
              />
            </div>
            <button type="submit" className="btn btn-primary" disabled={creating || !name.trim()}>
              {creating ? "Creating…" : "Create Invite Link"}
            </button>
          </div>

          <p className="field-hint">{selectedRoleHint}</p>
        </form>

        {createdInvite ? (
          <div className="invite-result">
            <div className="invite-result-head">
              <strong>One-time invite for {createdInvite.invite.name}</strong>
              <span className="pill-subtle">Single-use · 15m</span>
            </div>
            <code className="invite-url">{createdInvite.claimUrl}</code>
            <div className="invite-copy-row">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => copyText("bot", createdInvite.botPrompt)}
              >
                {copiedKey === "bot" ? "Copied!" : "Copy Bot Prompt (Grokbot / Web)"}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => copyText("local", createdInvite.localAgentPrompt)}
              >
                {copiedKey === "local" ? "Copied!" : "Copy Local Agent Prompt (Claude / Codex)"}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => copyText("url", createdInvite.claimUrl)}
              >
                {copiedKey === "url" ? "Copied!" : "Copy URL"}
              </button>
            </div>
          </div>
        ) : null}

        {invites.length > 0 ? (
          <section className="bots-section">
            <h3 className="section-label">Pending Invites ({invites.length})</h3>
            <ul className="bots-list">
              {invites.map((inv) => (
                <li key={inv.id} className="bot-row">
                  <div className="bot-info">
                    <div className="bot-name-line">
                      <span className="bot-name">{inv.name}</span>
                      <span className="pill-subtle">{inv.role}</span>
                      {inv.project ? <span className="pill-subtle">{inv.project}</span> : null}
                    </div>
                    <div className="bot-meta">
                      Unclaimed · expires in {Math.max(1, Math.round((inv.expiresAt - Date.now()) / 60_000))}m
                    </div>
                  </div>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => void handleCancelInvite(inv)}
                  >
                    Cancel
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="bots-section">
          <div className="section-header-row">
            <h3 className="section-label">Connected Bots ({agents.length})</h3>
            <button type="button" className="icon-btn" onClick={() => void loadAll()} disabled={loading}>
              {loading ? "…" : "Refresh"}
            </button>
          </div>

          {agents.length === 0 ? (
            <p className="empty-sub">No bots connected yet. Create a one-time invite link above.</p>
          ) : (
            <ul className="bots-list">
              {agents.map((agent) => {
                const revoked = agent.revokedAt !== null;
                return (
                  <li key={agent.id} className="bot-row" data-revoked={revoked}>
                    <div className="bot-info">
                      <div className="bot-name-line">
                        <span className="bot-name">{agent.name}</span>
                        {revoked ? (
                          <span className="pill-danger">Revoked</span>
                        ) : (
                          <span className="pill-ok">Active</span>
                        )}
                        {agent.project ? <span className="pill-subtle">{agent.project}</span> : null}
                      </div>
                      <div className="bot-meta">
                        <span>{agent.tokenPrefix}…</span>
                        <span className="meta-sep">·</span>
                        <span>
                          {agent.lastUsedAt ? `Active ${formatRelativeTime(agent.lastUsedAt)}` : "Never used"}
                        </span>
                      </div>
                    </div>

                    <div className="bot-controls">
                      <select
                        aria-label={`Permission for ${agent.name}`}
                        className="bot-role-select"
                        value={agent.role}
                        disabled={revoked}
                        onChange={(e) => void handleRoleChange(agent, e.target.value as AgentRole)}
                      >
                        {AGENT_ROLE_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>

                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => void handleToggleRevoke(agent)}
                      >
                        {revoked ? "Restore" : "Revoke"}
                      </button>

                      <button
                        type="button"
                        className="icon-btn btn-danger"
                        title="Delete bot permanently"
                        onClick={() => void handleDeleteAgent(agent)}
                      >
                        ×
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </DialogContent>
    </Dialog>
  );
}
