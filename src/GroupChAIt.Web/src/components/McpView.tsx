import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import type { AppState, McpServer, McpServerInput } from "../types";
import { Avatar } from "./Avatars";

type Props = {
  state: AppState;
  toast: (message: string) => void;
};

type Draft = McpServerInput & {
  id: string;
  argsText: string;
  environmentText: string;
  headersText: string;
};

const NEW_DRAFT: Draft = {
  id: "",
  name: "",
  description: "",
  logoUrl: "",
  type: "http",
  enabled: true,
  agentIds: [],
  command: "",
  url: "",
  argsText: "",
  environmentText: "",
  headersText: "",
};

function parsePairs(value: string): Record<string, string> | undefined {
  if (!value.trim()) {
    return undefined;
  }

  return Object.fromEntries(
    value.split(/\r?\n/)
      .map((line) => {
        const index = line.indexOf("=");
        return index < 1 ? [line.trim(), ""] : [line.slice(0, index).trim(), line.slice(index + 1)];
      })
      .filter(([key]) => key)
  );
}

export function McpView({ state, toast }: Props) {
  const [servers, setServers] = useState<McpServer[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState<Draft>(NEW_DRAFT);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);

  const profiles = useMemo(
    () => state.profiles.filter((profile) => profile.role !== "lead"),
    [state.profiles]
  );

  async function load() {
    setLoading(true);
    try {
      setServers(await api.mcpServers());
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load MCP servers.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  function edit(server?: McpServer) {
    setEditing(true);
    setDraft(server ? {
      id: server.id,
      name: server.name,
      description: server.description,
      logoUrl: server.logoUrl ?? "",
      type: server.type,
      enabled: server.enabled,
      agentIds: [...server.agentIds],
      command: server.command ?? "",
      url: server.url ?? "",
      argsText: "",
      environmentText: "",
      headersText: "",
    } : { ...NEW_DRAFT, agentIds: [] });
  }

  async function save() {
    setSaving(true);
    try {
      const environment = parsePairs(draft.environmentText);
      const headers = parsePairs(draft.headersText);
      await api.saveMcpServer(draft.id.trim(), {
        name: draft.name,
        description: draft.description,
        logoUrl: draft.logoUrl?.trim() || null,
        type: draft.type,
        enabled: draft.enabled,
        agentIds: draft.agentIds,
        command: draft.type === "local" ? draft.command?.trim() : null,
        url: draft.type === "http" ? draft.url?.trim() : null,
        args: draft.argsText.trim()
          ? draft.argsText.split(/\r?\n/).map((value) => value.trim()).filter(Boolean)
          : undefined,
        environment,
        headers,
      });
      setEditing(false);
      toast("MCP server saved.");
      await load();
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Could not save MCP server.");
    } finally {
      setSaving(false);
    }
  }

  async function remove(server: McpServer) {
    if (!window.confirm(`Remove ${server.name}? Its credentials stay local and will be deleted.`)) {
      return;
    }

    try {
      await api.deleteMcpServer(server.id);
      toast("MCP server removed.");
      await load();
    } catch (cause) {
      toast(cause instanceof Error ? cause.message : "Could not remove MCP server.");
    }
  }

  return (
    <section className="mcp-view">
      <header className="page-header">
        <div>
          <h1>MCP servers</h1>
          <p className="muted">Configure the tools available to GroupChAIt agents. Secrets stay on this machine.</p>
        </div>
        <button className="primary" onClick={() => edit()}>Add MCP server</button>
      </header>

      {error ? <div className="banner error">{error}</div> : null}
      {loading ? <div className="empty">Loading MCP servers…</div> : null}
      {!loading && servers.length === 0 ? (
        <div className="mcp-empty">
          <div className="mcp-placeholder-logo">MCP</div>
          <h2>No MCP servers yet</h2>
          <p>Add a local process or HTTP MCP endpoint, give it a useful description and logo, then assign it to agents.</p>
          <button className="primary" onClick={() => edit()}>Set up an MCP server</button>
        </div>
      ) : null}

      <div className="mcp-grid">
        {servers.map((server) => (
          <article className="mcp-card" key={server.id}>
            <div className="mcp-card-head">
              {server.logoUrl
                ? <img className="mcp-logo" src={server.logoUrl} alt="" />
                : <div className="mcp-logo fallback">{server.name.slice(0, 2).toUpperCase()}</div>}
              <div className="grow">
                <h3>{server.name}</h3>
                <div className={`mcp-status ${server.enabled ? "enabled" : ""}`}>
                  {server.enabled ? "Enabled" : "Disabled"} · {server.type === "http" ? "HTTP" : "Local process"}
                </div>
              </div>
              <button className="ghost small" onClick={() => edit(server)}>Edit</button>
            </div>
            <p>{server.description}</p>
            <div className="mcp-details">
              {server.agentIds.map((id) => {
                const profile = profiles.find((item) => item.id === id);
                return profile ? (
                  <span className="agent-chip" key={id}>
                    <Avatar seed={id} accent={profile.accent} size={18} />
                    {profile.displayName}
                  </span>
                ) : null;
              })}
              {server.environmentVariableNames.map((name) => (
                <span className="secret-chip" key={name}>env: {name}</span>
              ))}
              {server.headerNames.map((name) => (
                <span className="secret-chip" key={name}>header: {name}</span>
              ))}
            </div>
            <div className="mcp-actions">
              <button onClick={() => {
                void api.saveMcpServer(server.id, {
                  name: server.name,
                  description: server.description,
                  logoUrl: server.logoUrl,
                  type: server.type,
                  enabled: !server.enabled,
                  agentIds: server.agentIds,
                  command: server.command,
                  url: server.url,
                }).then(load);
              }}>{server.enabled ? "Disable" : "Enable"}</button>
              <button className="danger ghost" onClick={() => void remove(server)}>Remove</button>
            </div>
          </article>
        ))}
      </div>

      {editing ? (
        <div className="overlay" onMouseDown={() => setEditing(false)}>
          <section className="drawer mcp-editor" role="dialog" aria-modal="true" onMouseDown={(event) => event.stopPropagation()}>
            <div className="drawer-head">
              <h2>{draft.id ? `Edit ${draft.name}` : "Add MCP server"}</h2>
              <button className="icon-button" onClick={() => setEditing(false)} aria-label="Close">×</button>
            </div>
            <div className="form-grid">
              <label>ID<input value={draft.id} disabled={!!servers.some((server) => server.id === draft.id)} onChange={(event) => setDraft({ ...draft, id: event.target.value })} placeholder="github" /></label>
              <label>Name<input value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="GitHub" /></label>
              <label className="span-2">Description<textarea value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="What this MCP server lets the agent do." /></label>
              <label className="span-2">Logo URL<input value={draft.logoUrl ?? ""} onChange={(event) => setDraft({ ...draft, logoUrl: event.target.value })} placeholder="https://…" /></label>
              <label>Connection type<select value={draft.type} onChange={(event) => setDraft({ ...draft, type: event.target.value as "local" | "http" })}><option value="http">HTTP MCP</option><option value="local">Local process</option></select></label>
              <label className="toggle"><input type="checkbox" checked={draft.enabled} onChange={(event) => setDraft({ ...draft, enabled: event.target.checked })} /> Enabled</label>
              {draft.type === "http" ? (
                <label className="span-2">MCP URL<input value={draft.url ?? ""} onChange={(event) => setDraft({ ...draft, url: event.target.value })} placeholder="https://mcp.example.com" /></label>
              ) : (
                <>
                  <label className="span-2">Command<input value={draft.command ?? ""} onChange={(event) => setDraft({ ...draft, command: event.target.value })} placeholder="npx" /></label>
                  <label className="span-2">Arguments, one per line<textarea value={draft.argsText} onChange={(event) => setDraft({ ...draft, argsText: event.target.value })} placeholder={"-y\n@modelcontextprotocol/server-filesystem"} /></label>
                </>
              )}
              <label className="span-2">Environment secrets, one `NAME=value` per line<textarea value={draft.environmentText} onChange={(event) => setDraft({ ...draft, environmentText: event.target.value })} placeholder="TOKEN=…" /><small>Leave blank while editing to keep existing secret values.</small></label>
              <label className="span-2">HTTP headers, one `Name=value` per line<textarea value={draft.headersText} onChange={(event) => setDraft({ ...draft, headersText: event.target.value })} placeholder="Authorization=Bearer …" /><small>Values are stored locally and never shown in server cards.</small></label>
              <fieldset className="span-2">
                <legend>Assign to agents</legend>
                <div className="mcp-agent-list">
                  {profiles.map((profile) => (
                    <label key={profile.id} className="mcp-agent-option">
                      <input type="checkbox" checked={draft.agentIds.includes(profile.id)} onChange={(event) => {
                        setDraft({
                          ...draft,
                          agentIds: event.target.checked
                            ? [...draft.agentIds, profile.id]
                            : draft.agentIds.filter((id) => id !== profile.id),
                        });
                      }} />
                      <Avatar seed={profile.id} accent={profile.accent} size={22} />
                      {profile.displayName}
                    </label>
                  ))}
                </div>
              </fieldset>
            </div>
            <div className="drawer-actions">
              <button onClick={() => setEditing(false)}>Cancel</button>
              <button className="primary" disabled={saving || !draft.id.trim() || !draft.name.trim() || !draft.description.trim()} onClick={() => void save()}>{saving ? "Saving…" : "Save MCP server"}</button>
            </div>
          </section>
        </div>
      ) : null}
    </section>
  );
}
