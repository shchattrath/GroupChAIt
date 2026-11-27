import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import {
  applyAppearance, DEFAULT_APPEARANCE, normalizeAccent, parseAppearance,
  type AppearanceSettings,
} from "../theme";
import { errText } from "./common";

export function Appearance({ initial, initialError, toast }: {
  initial: AppearanceSettings;
  initialError: string | null;
  toast: (text: string, error?: boolean) => void;
}) {
  const [settings, setSettings] = useState(initial);
  const [hex, setHex] = useState(initial.accent);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(initialError);
  const [invalid, setInvalid] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const pending = useRef(false);
  const preview = /^#[0-9a-f]{6}$/i.test(hex) ? hex : settings.accent;

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => applyAppearance(settings, media.matches);
    apply();
    if (settings.mode !== "system") return;
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [settings]);

  async function update(next: AppearanceSettings) {
    if (pending.current) return;
    pending.current = true;
    setSaving(true);
    setSaved(false);
    setInvalid(null);
    setSettings(next);
    setHex(next.accent);
    applyAppearance(next, window.matchMedia("(prefers-color-scheme: dark)").matches);
    try {
      parseAppearance(await api.saveAppearance(next));
      setError(null);
      setSaved(true);
    } catch (e) {
      const message = `Appearance is active but not saved. ${errText(e)}`;
      setError(message);
      toast(message, true);
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="appearance">
      <details>
        <summary>Appearance</summary>
        <label className="field">
          <span className="label">Color scheme</span>
          <select className="input" value={settings.mode} disabled={saving} onChange={(e) => {
            const mode = e.target.value;
            if (mode === "light" || mode === "dark" || mode === "system") void update({ ...settings, mode });
          }}>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
            <option value="system">System</option>
          </select>
        </label>
        <label className="field">
          <span className="label">UI accent color</span>
          <input type="color" value={preview} disabled={saving}
            onChange={(e) => { setHex(e.target.value.toUpperCase()); setInvalid(null); }} />
        </label>
        <form onSubmit={(e) => {
          e.preventDefault();
          try {
            void update({ ...settings, accent: normalizeAccent(hex.trim()) });
          } catch (e) {
            setInvalid(errText(e));
          }
        }}>
          <label className="field">
            <span className="label">Accent hex</span>
            <input className={"input mono" + (invalid ? " invalid" : "")} value={hex}
              disabled={saving} spellCheck={false} maxLength={7} aria-invalid={!!invalid}
              aria-describedby={invalid ? "accent-error" : "accent-hint"}
              onChange={(e) => { setHex(e.target.value); setInvalid(null); }} />
          </label>
          {invalid ? <p id="accent-error" className="error-text small" role="alert">{invalid}</p> : null}
          <button type="submit" className="btn small" disabled={saving}>Apply accent</button>
        </form>
        <p id="accent-hint" className="hint">Text and focus colors adjust for readable contrast. Agent colors are unchanged.</p>
        <button type="button" className="btn small" disabled={saving}
          onClick={() => void update(DEFAULT_APPEARANCE)}>Reset appearance</button>
      </details>
      {error ? <p className="error-text small" role="alert">{error}</p> :
        <span className="muted small" role="status">{saving ? "Saving appearance..." : saved ? "Appearance saved" : ""}</span>}
    </div>
  );
}
