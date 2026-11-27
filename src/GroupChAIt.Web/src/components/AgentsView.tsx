import { useEffect, useState, type CSSProperties } from "react";
import { api } from "../api";
import type { AppState, ConfigInspect, Profile } from "../types";
import { Avatar, AvatarPicker, getAvatarId, setAvatarId, type AvatarId } from "./Avatars";
import { ConfirmButton, Crown, Drawer, copyText, errText, leadFirst } from "./common";

interface Props {
  state: AppState;
  refresh: () => Promise<void>;
  toast: (text: string, error?: boolean) => void;
}

const SWATCHES = ["#6366F1", "#EC4899", "#F59E0B", "#10B981", "#06B6D4", "#8B5CF6", "#EF4444", "#64748B"];
const HEX = /^#[0-9A-Fa-f]{6}$/;
const NEW_ID = "__new__";

export function AgentsView({ state, refresh, toast }: Props) {
  const [selected, setSelected] = useState<string>(state.profiles[0]?.id ?? NEW_ID);
  const profile = state.profiles.find((p) => p.id === selected);
  const current = selected === NEW_ID || !profile ? NEW_ID : selected;

  return (
    <div className="agents">
      <aside className="roster">
        <div className="row between">
          <div className="rail-title">Profiles</div>
          <WorkerLimit state={state} refresh={refresh} toast={toast} />
        </div>
        {leadFirst(state.profiles).map((p) => (
          <button key={p.id} className={"nav-item" + (p.id === current ? " active" : "")} style={{ "--accent": p.accent } as CSSProperties} onClick={() => setSelected(p.id)}>
            <Avatar seed={p.id} accent={p.accent} size={30} />
            <b>@{p.displayName}</b>
            {p.role === "lead" ? <Crown /> : null}
            {p.tempPrompt ? <span className="temp-chip">Temp</span> : null}
            <i className="dot accent" />
          </button>
        ))}
        <button className={"nav-item new" + (current === NEW_ID ? " active" : "")} onClick={() => setSelected(NEW_ID)}>
          + New agent
        </button>
      </aside>
      <section className="editor enter" key={current}>
        <Editor
          profile={current === NEW_ID ? undefined : profile}
          profiles={state.profiles}
          refresh={refresh}
          toast={toast}
          onSaved={(id) => setSelected(id)}
          onDeleted={() => setSelected(NEW_ID)}
        />
      </section>
    </div>
  );
}

function WorkerLimit({ state, refresh, toast }: Props) {
  const max = state.maxActiveWorkers ?? 4;
  const [val, setVal] = useState(String(max));
  useEffect(() => setVal(String(max)), [max]);
  const commit = async () => {
    const n = Math.round(Number(val));
    if (!(n >= 1 && n <= 16)) return setVal(String(max));
    if (n === max) return;
    try {
      await api.saveSettings(n);
      await refresh();
    } catch (e) {
      toast(errText(e), true);
      setVal(String(max));
    }
  };
  return (
    <label className="worker-limit small muted" title="Maximum active workers">
      Workers: {state.activeWorkerCount ?? 0} /
      <input className="input" type="number" min={1} max={16} value={val} onChange={(e) => setVal(e.target.value)} onBlur={() => void commit()} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} aria-label="Max active workers" />
    </label>
  );
}

function Editor({ profile, profiles, refresh, toast, onSaved, onDeleted }: { profile?: Profile; profiles: Profile[]; refresh: () => Promise<void>; toast: Props["toast"]; onSaved: (id: string) => void; onDeleted: () => void }) {
  const [name, setName] = useState(profile?.displayName ?? "");
  const [accent, setAccent] = useState(profile?.accent ?? SWATCHES[0] ?? "#6366F1");
  const [prompt, setPrompt] = useState(profile?.personalityPrompt ?? "");
  const [allowAllActions, setAllowAllActions] = useState(profile?.allowAllActions ?? false);
  const [avatar, setAvatar] = useState<AvatarId>(getAvatarId(profile?.id ?? "new"));
  const [busy, setBusy] = useState(false);

  const cleanName = name.trim().replace(/^@/, "");
  const nameError = !cleanName
    ? "Pick a name agents can be @mentioned by."
    : !/^[A-Za-z0-9_-]{1,80}$/.test(cleanName)
      ? "Use 1–80 letters, digits, “_” or “-” (no spaces)."
      : cleanName.toLowerCase() === "everyone"
        ? "“everyone” is reserved."
        : profiles.some((p) => p.id !== profile?.id && p.displayName.toLowerCase() === cleanName.toLowerCase())
          ? "Another agent already uses that name."
          : null;
  const accentOk = HEX.test(accent);
  const promptOk = prompt.trim().length > 0 && prompt.length <= 16384;
  const valid = !nameError && accentOk && promptOk;
  const previewAccent = accentOk ? accent : "#94A3B8";

  const save = async () => {
    if (!valid || busy) return;
    setBusy(true);
    try {
      const input = { displayName: cleanName, accent: accent.toUpperCase(), personalityPrompt: prompt.trim(), allowAllActions };
      const res = profile ? await api.updateProfile(profile.id, input) : await api.createProfile(input);
      setAvatarId(res.profile.id, avatar);
      await refresh();
      onSaved(res.profile.id);
      toast(profile ? "Saved" : "Agent created");
    } catch (e) {
      toast(errText(e), true);
    } finally {
      setBusy(false);
    }
  };

  const clearTemp = async () => {
    if (!profile) return;
    try {
      await api.clearTempPrompt(profile.id);
      await refresh();
      toast("Temporary override cleared");
    } catch (e) {
      toast(errText(e), true);
    }
  };

  const remove = async () => {
    if (!profile) return;
    try {
      await api.deleteProfile(profile.id);
      await refresh();
      onDeleted();
      toast("Agent deleted");
    } catch (e) {
      toast(errText(e), true);
    }
  };

  return (
    <>
      <header className="editor-head">
        <Avatar seed={profile?.id ?? "new"} accent={previewAccent} size={48} avatar={avatar} />
        <div>
          <h1>{profile ? `@${profile.displayName}` : "New agent"}</h1>
          <div className="muted small">{profile ? "Edit profile" : "Give your agent a name, a face and a personality."}</div>
        </div>
      </header>

      <label className="field">
        <span className="label">Name</span>
        <div className={"input-adorn" + (nameError && name ? " invalid" : "")}>
          <span>@</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Reviewer" maxLength={80} spellCheck={false} />
        </div>
        <span className={"hint" + (nameError && name ? " error-text" : "")}>{nameError && name ? nameError : "Used for @mentions. No spaces."}</span>
      </label>

      <div className="field">
        <span className="label">Avatar</span>
        <AvatarPicker value={avatar} accent={previewAccent} onChange={setAvatar} />
      </div>

      <div className="field">
        <span className="label">Accent color</span>
        <div className="swatches">
          {SWATCHES.map((s) => (
            <button key={s} type="button" aria-label={`Accent ${s}`} aria-pressed={accent.toUpperCase() === s} className={"swatch" + (accent.toUpperCase() === s ? " selected" : "")} style={{ background: s }} onClick={() => setAccent(s)} />
          ))}
          <input className={"input mono hex" + (accentOk ? "" : " invalid")} value={accent} onChange={(e) => setAccent(e.target.value)} maxLength={7} spellCheck={false} aria-label="Hex color" />
        </div>
      </div>

      <label className="field">
        <span className="label">Personality prompt</span>
        <textarea className="input" rows={6} value={prompt} onChange={(e) => setPrompt(e.target.value)} placeholder="You are a meticulous reviewer. Keep replies short and specific…" />
        <span className={"hint" + (prompt && !promptOk ? " error-text" : "")}>{prompt.length.toLocaleString()} / 16,384</span>
      </label>

      <label className="check">
        <input type="checkbox" checked={allowAllActions} onChange={(e) => setAllowAllActions(e.target.checked)} />
        <span>
          Allow all actions <span className="muted small">(auto-approves tool, file, and shell actions for this agent)</span>
        </span>
      </label>

      <div className="row">
        <button className="btn primary" disabled={!valid || busy} onClick={() => void save()}>
          {profile ? "Save" : "Create agent"}
        </button>
        {profile ? <ConfirmButton label="Delete" confirmLabel="Delete agent" onConfirm={() => void remove()} disabled={profile.role === "lead"} title={profile.role === "lead" ? "The host agent cannot be deleted." : undefined} /> : null}
      </div>

      {profile?.tempPrompt ? (
        <div className="card temp-callout">
          <div className="row between">
            <span className="label">
              <span className="temp-chip">Temp</span> Active temporary override
            </span>
            <button className="btn small" onClick={() => void clearTemp()}>
              Clear temp
            </button>
          </div>
          <pre className="code">{profile.tempPrompt}</pre>
        </div>
      ) : null}

      {profile ? <ConnectionCard profile={profile} refresh={refresh} toast={toast} /> : null}
    </>
  );
}

function ConnectionCard({ profile, refresh, toast }: { profile: Profile; refresh: () => Promise<void>; toast: Props["toast"] }) {
  const [allowTool, setAllowTool] = useState(false);
  const [inspect, setInspect] = useState<ConfigInspect | null>(null);
  const command = profile.allowAllActions && profile.allowAllCommand
    ? profile.allowAllCommand
    : allowTool
      ? profile.allowToolCommand
      : profile.command;

  const copy = async (text: string, what: string) => toast((await copyText(text)) ? `${what} copied` : "Copy failed", false);

  const doInspect = async () => {
    try {
      setInspect(await api.config(profile.id));
    } catch (e) {
      toast(errText(e), true);
    }
  };

  const regenerate = async () => {
    try {
      await api.regenerate(profile.id);
      await refresh();
      toast("Token regenerated — relaunch the agent with the new config");
    } catch (e) {
      toast(errText(e), true);
    }
  };

  return (
    <section className="card connection">
      <h2>Copilot CLI connection</h2>
      <pre className="code command">{command}</pre>
      <label className="check">
        <input type="checkbox" checked={allowTool} onChange={(e) => setAllowTool(e.target.checked)} />
        <span>
          Include <code>--allow-tool groupchait</code> <span className="muted small">(skips tool approval prompts)</span>
        </span>
      </label>
      <div className="row wrap">
        <button className="btn primary" onClick={() => void copy(command, "Command")}>
          Copy Command
        </button>
        <button className="btn" onClick={() => void copy(profile.configPath, "Path")}>
          Copy Path
        </button>
        <button className="btn" onClick={() => void doInspect()}>
          Inspect Config
        </button>
        <ConfirmButton label="Regenerate Token" confirmLabel="Regenerate" onConfirm={() => void regenerate()} />
      </div>
      <div className="muted small mono ellipsis" title={profile.configPath}>
        {profile.configPath} {profile.configExists ? "" : "(not created yet)"}
      </div>
      {inspect ? (
        <Drawer title="Config (redacted)" subtitle={<code>{inspect.configPath}</code>} onClose={() => setInspect(null)}>
          {inspect.exists && inspect.redactedJson ? <pre className="code">{inspect.redactedJson}</pre> : <p className="muted">Config file not found. Regenerate the token to create it.</p>}
        </Drawer>
      ) : null}
    </section>
  );
}
