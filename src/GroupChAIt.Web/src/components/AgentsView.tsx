import { useState, type CSSProperties } from "react";
import { api } from "../api";
import type { AppState, ConfigInspect, Profile } from "../types";
import { Avatar, AvatarPicker, getAvatarId, setAvatarId, type AvatarId } from "./Avatars";
import { Drawer, copyText, errText } from "./common";

interface Props {
  state: AppState;
  refresh: () => Promise<void>;
  toast: (text: string, error?: boolean) => void;
}

const SWATCHES = ["#6366F1", "#EC4899", "#F59E0B", "#10B981", "#06B6D4", "#8B5CF6", "#EF4444", "#64748B"];
const HEX = /^#[0-9A-Fa-f]{6}$/;
const NEW_ID = "__new__";

function ConfirmButton({ label, confirmLabel, onConfirm, className = "btn" }: { label: string; confirmLabel: string; onConfirm: () => void; className?: string }) {
  const [armed, setArmed] = useState(false);
  return armed ? (
    <span className="row tight">
      <button className="btn danger" onClick={() => { setArmed(false); onConfirm(); }}>
        {confirmLabel}
      </button>
      <button className="btn" onClick={() => setArmed(false)}>
        Cancel
      </button>
    </span>
  ) : (
    <button className={className} onClick={() => setArmed(true)}>
      {label}
    </button>
  );
}

export function AgentsView({ state, refresh, toast }: Props) {
  const [selected, setSelected] = useState<string>(state.profiles[0]?.id ?? NEW_ID);
  const profile = state.profiles.find((p) => p.id === selected);
  const current = selected === NEW_ID || !profile ? NEW_ID : selected;

  return (
    <div className="agents">
      <aside className="roster">
        <div className="rail-title">Profiles</div>
        {state.profiles.map((p) => (
          <button key={p.id} className={"nav-item" + (p.id === current ? " active" : "")} style={{ "--accent": p.accent } as CSSProperties} onClick={() => setSelected(p.id)}>
            <Avatar seed={p.id} accent={p.accent} size={30} />
            <b>@{p.displayName}</b>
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
          refresh={refresh}
          toast={toast}
          onSaved={(id) => setSelected(id)}
          onDeleted={() => setSelected(NEW_ID)}
        />
      </section>
    </div>
  );
}

function Editor({ profile, refresh, toast, onSaved, onDeleted }: { profile?: Profile; refresh: () => Promise<void>; toast: Props["toast"]; onSaved: (id: string) => void; onDeleted: () => void }) {
  const [name, setName] = useState(profile?.displayName ?? "");
  const [accent, setAccent] = useState(profile?.accent ?? SWATCHES[0] ?? "#6366F1");
  const [prompt, setPrompt] = useState(profile?.personalityPrompt ?? "");
  const [avatar, setAvatar] = useState<AvatarId>(getAvatarId(profile?.id ?? "new"));
  const [busy, setBusy] = useState(false);

  const cleanName = name.trim().replace(/^@/, "");
  const nameError = !cleanName
    ? "Pick a name agents can be @mentioned by."
    : /\s/.test(cleanName)
      ? "No spaces — use something like Code-Reviewer."
      : cleanName.toLowerCase() === "everyone"
        ? "“everyone” is reserved."
        : null;
  const accentOk = HEX.test(accent);
  const promptOk = prompt.trim().length > 0 && prompt.length <= 16384;
  const valid = !nameError && accentOk && promptOk;
  const previewAccent = accentOk ? accent : "#94A3B8";

  const save = async () => {
    if (!valid || busy) return;
    setBusy(true);
    try {
      const input = { displayName: cleanName, accent: accent.toUpperCase(), personalityPrompt: prompt.trim() };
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
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Reviewer" maxLength={40} spellCheck={false} />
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

      <div className="row">
        <button className="btn primary" disabled={!valid || busy} onClick={() => void save()}>
          {profile ? "Save" : "Create agent"}
        </button>
        {profile ? <ConfirmButton label="Delete" confirmLabel="Delete agent" onConfirm={() => void remove()} /> : null}
      </div>

      {profile ? <ConnectionCard profile={profile} refresh={refresh} toast={toast} /> : null}
    </>
  );
}

function ConnectionCard({ profile, refresh, toast }: { profile: Profile; refresh: () => Promise<void>; toast: Props["toast"] }) {
  const [allowTool, setAllowTool] = useState(false);
  const [inspect, setInspect] = useState<ConfigInspect | null>(null);
  const command = allowTool ? profile.allowToolCommand : profile.command;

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
