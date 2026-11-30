import { useCallback, useEffect, useState } from "react";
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

interface AgentsViewProps {
  config: ConnectionConfig;
}

export function AgentsView({ config }: AgentsViewProps) {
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
        <div>
          <h1 className="page-title">Agents</h1>
          <p className="page-subtitle">
            Create single-use invite links with scoped permissions, and manage or revoke connected agents anytime.
          </p>
        </div>
        <button type="button" className="btn btn-sm btn-ghost" onClick={() => void loadAll()} disabled={loading}>
          {loading ? "Refreshing…" : "Refresh"}
        </button>
      </div>

      {error ? (
        <div className="banner" role="alert">
          <span>{error}</span>
        </div>
      ) : null}

      <section className="card-panel">
        <h2 className="panel-heading">Add an Agent</h2>
        <form onSubmit={handleCreateInvite}>
          <div className="grid-12">
            <div className="field col-6">
              <label htmlFor="agent-name">Name</label>
              <input
                id="agent-name"
                type="text"
                placeholder="grokbot, claude-mac, codex…"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
            </div>

            <div className="field col-6">
              <label htmlFor="agent-project">Default project (optional)</label>
              <input
                id="agent-project"
                type="text"
                placeholder="e.g. billing-api"
                value={project}
                onChange={(e) => setProject(e.target.value)}
              />
            </div>

            <div className="field col-12">
              <label>Permission level</label>
              <div className="role-grid" role="radiogroup" aria-label="Permission level">
                {AGENT_ROLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={role === opt.value}
                    className="role-card"
                    data-selected={role === opt.value}
                    onClick={() => setRole(opt.value)}
                  >
                    <span className="role-card-title">{opt.label}</span>
                    <span className="role-card-desc">{opt.hint}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="form-footer">
            <button type="submit" className="btn btn-primary" disabled={creating || !name.trim()}>
              {creating ? "Creating link…" : "Create One-Time Invite Link"}
            </button>
          </div>
        </form>
      </section>

      {createdInvite ? (
        <section className="invite-ready">
          <div className="invite-ready-head">
            <span className="invite-ready-title">Invite ready for {createdInvite.invite.name}</span>
            <span className="pill-subtle">Single-use · expires in 15m</span>
          </div>

          <code className="invite-url">{createdInvite.claimUrl}</code>

          <div className="invite-actions-grid">
            <div className="prompt-option-card">
              <div>
                <div className="prompt-option-title">Web Bot (Grokbot, Claude Web, etc.)</div>
                <div className="prompt-option-sub">
                  Paste this prompt so the bot fetches its token and saves the instructions.
                </div>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => copyText("bot", createdInvite.botPrompt)}
              >
                {copiedKey === "bot" ? "Copied prompt!" : "Copy Bot Prompt"}
              </button>
            </div>

            <div className="prompt-option-card">
              <div>
                <div className="prompt-option-title">Local Agent (Claude Code, Codex, Gemini)</div>
                <div className="prompt-option-sub">
                  Claims the token to ~/.config/attn and installs the attn skill across local agents.
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => copyText("local", createdInvite.localAgentPrompt)}
              >
                {copiedKey === "local" ? "Copied setup prompt!" : "Copy Local Setup Prompt"}
              </button>
            </div>
          </div>

          <div className="dialog-actions">
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => copyText("url", createdInvite.claimUrl)}
            >
              {copiedKey === "url" ? "Copied URL!" : "Copy Raw URL"}
            </button>
          </div>
        </section>
      ) : null}

      {invites.length > 0 ? (
        <section>
          <h2 className="panel-heading">Pending Invites ({invites.length})</h2>
          <ul className="agents-table-list">
            {invites.map((inv) => (
              <li key={inv.id} className="agent-table-row">
                <div className="col-4">
                  <div className="agent-name">{inv.name}</div>
                  {inv.project ? <div className="agent-sub">{inv.project}</div> : null}
                </div>
                <div className="col-3 status-cell">
                  Unclaimed · {Math.max(1, Math.round((inv.expiresAt - Date.now()) / 60_000))}m left
                </div>
                <div className="col-3">
                  <span className="pill-subtle">
                    {AGENT_ROLE_OPTIONS.find((r) => r.value === inv.role)?.label ?? inv.role}
                  </span>
                </div>
                <div className="col-2 agent-actions-cell">
                  <button
                    type="button"
                    className="btn btn-sm btn-ghost"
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
        <h2 className="panel-heading">Connected Agents ({agents.length})</h2>
        {agents.length === 0 ? (
          <p className="empty-sub">No agents connected yet. Create an invite link above to connect one.</p>
        ) : (
          <>
            <div className="agents-table-head">
              <div className="col-4">Agent</div>
              <div className="col-3">Status</div>
              <div className="col-3">Permission</div>
              <div className="col-2" style={{ textAlign: "right" }}>Actions</div>
            </div>
            <ul className="agents-table-list">
              {agents.map((agent) => {
                const revoked = agent.revokedAt !== null;
                return (
                  <li key={agent.id} className="agent-table-row" data-revoked={revoked}>
                    <div className="col-4">
                      <div className="agent-name">{agent.name}</div>
                      <div className="agent-sub">
                        {agent.tokenPrefix}…{agent.project ? ` · ${agent.project}` : ""}
                      </div>
                    </div>

                    <div className="col-3 status-cell">
                      <span className="status-dot" data-revoked={revoked} />
                      <span>
                        {revoked
                          ? "Revoked"
                          : agent.lastUsedAt
                            ? `Active ${formatRelativeTime(agent.lastUsedAt)}`
                            : "Connected"}
                      </span>
                    </div>

                    <div className="col-3">
                      <select
                        aria-label={`Permission for ${agent.name}`}
                        className="agent-role-select"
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
                    </div>

                    <div className="col-2 agent-actions-cell">
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        onClick={() => void handleToggleRevoke(agent)}
                      >
                        {revoked ? "Restore" : "Revoke"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost btn-danger"
                        onClick={() => void handleDeleteAgent(agent)}
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>
    </div>
  );
}
