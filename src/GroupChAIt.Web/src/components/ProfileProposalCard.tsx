import { useState } from "react";
import { api } from "../api";
import type { ProfileProposal } from "../types";
import { Avatar } from "./Avatars";
import { errText } from "./common";

const HEX = /^#[0-9A-Fa-f]{6}$/;

// Line diff via LCS; returns tagged lines.
export function lineDiff(a: string, b: string): { t: "add" | "del" | "same"; s: string }[] {
  const x = a.split("\n");
  const y = b.split("\n");
  const L = Array.from({ length: x.length + 1 }, () => new Array<number>(y.length + 1).fill(0));
  for (let i = x.length - 1; i >= 0; i--)
    for (let j = y.length - 1; j >= 0; j--) L[i]![j] = x[i] === y[j] ? L[i + 1]![j + 1]! + 1 : Math.max(L[i + 1]![j]!, L[i]![j + 1]!);
  const out: { t: "add" | "del" | "same"; s: string }[] = [];
  let i = 0;
  let j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) {
      out.push({ t: "same", s: x[i]! });
      i++;
      j++;
    } else if (j < y.length && (i >= x.length || L[i]![j + 1]! >= L[i + 1]![j]!)) out.push({ t: "add", s: y[j++]! });
    else out.push({ t: "del", s: x[i++]! });
  }
  return out;
}

interface Props {
  proposal: ProfileProposal;
  defaultCwd: string;
  refresh: () => Promise<void>;
  toast: (text: string, error?: boolean) => void;
}

export function ProfileProposalCard({ proposal: p, defaultCwd, refresh, toast }: Props) {
  const [open, setOpen] = useState(false);
  const [diff, setDiff] = useState(false);
  const [name, setName] = useState(p.proposedName);
  const [accent, setAccent] = useState(p.proposedAccent);
  const [prompt, setPrompt] = useState(p.proposedPrompt);
  const [cwd, setCwd] = useState(defaultCwd);
  const [allowTool, setAllowTool] = useState(false);
  const [allowAll, setAllowAll] = useState(false);
  const [busy, setBusy] = useState(false);

  const isCreate = p.kind === "create";
  const temp = p.scope === "temporary";
  const metaEditable = isCreate || !temp;
  const edited = prompt !== p.proposedPrompt || (metaEditable && (name !== p.proposedName || accent !== p.proposedAccent));
  const accentOk = HEX.test(accent);
  const badge = isCreate ? "Create Worker" : `Edit Worker · ${temp ? "Temporary" : "Permanent"}`;

  const act = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      await refresh();
    } catch (e) {
      toast(errText(e), true);
    } finally {
      setBusy(false);
    }
  };

  const approve = () =>
    act(async () => {
      const body: Parameters<typeof api.approveProposal>[1] = { prompt };
      if (metaEditable) {
        body.name = name.trim().replace(/^@/, "");
        body.accent = accent.toUpperCase();
      }
      if (isCreate) {
        if (cwd.trim()) body.cwd = cwd.trim();
        if (allowTool) body.allowGroupChaitTool = true;
        if (allowAll) body.allowAllActions = true;
      }
      const res = await api.approveProposal(p.id, body);
      toast(res.launchNotice ?? "Proposal approved");
    });

  const reject = () =>
    act(async () => {
      await api.rejectProposal(p.id);
      toast("Proposal rejected");
    });

  return (
    <div className="proposal-card" style={{ "--accent": accentOk ? accent : p.proposedAccent } as React.CSSProperties}>
      <div className="row">
        <Avatar seed={p.proposedName} accent={accentOk ? accent : p.proposedAccent} size={32} />
        <div className="grow proposal-main">
          <div className="row tight">
            <span className="pill soft">{badge}</span>
            <b>@{p.proposedName}</b>
            <span className="muted small">by @{p.proposedByName}</span>
          </div>
          <div className="small ellipsis" title={p.proposedDescription}>
            {p.proposedDescription}
          </div>
          <div className="muted small">Why: {p.reason}</div>
        </div>
        <button className="btn small" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          {open ? "Hide" : edited ? "Edit prompt" : "Show prompt"}
        </button>
        <button className="btn small primary" disabled={busy || (metaEditable && !accentOk)} onClick={() => void approve()}>
          {edited ? "Save & Approve" : "Approve"}
        </button>
        <button className="btn small" disabled={busy} onClick={() => void reject()}>
          Reject
        </button>
      </div>
      {open ? (
        <div className="proposal-body">
          {metaEditable ? (
            <div className="row">
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} spellCheck={false} aria-label="Name" />
              <input className={"input mono hex" + (accentOk ? "" : " invalid")} value={accent} onChange={(e) => setAccent(e.target.value)} maxLength={7} spellCheck={false} aria-label="Accent" />
            </div>
          ) : null}
          <textarea className="input" rows={8} value={prompt} onChange={(e) => setPrompt(e.target.value)} aria-label="Proposed prompt" />
          {!isCreate ? (
            <>
              <button className="btn small" onClick={() => setDiff((d) => !d)}>
                {diff ? "Hide diff" : "Show diff"}
              </button>
              {diff ? (
                <pre className="diff-view">
                  {lineDiff(p.currentPrompt ?? "", prompt).map((l, i) => (
                    <div key={i} className={l.t === "add" ? "diff-add" : l.t === "del" ? "diff-del" : undefined}>
                      {l.t === "add" ? "+ " : l.t === "del" ? "- " : "  "}
                      {l.s}
                    </div>
                  ))}
                </pre>
              ) : null}
            </>
          ) : (
            <>
              <input className="input mono" value={cwd} onChange={(e) => setCwd(e.target.value)} placeholder="Working directory (optional, launches the worker)" spellCheck={false} aria-label="Working directory" />
              <label className="check">
                <input type="checkbox" checked={allowAll} onChange={(e) => setAllowAll(e.target.checked)} />
                <span>Allow all actions</span>
              </label>
              <label className="check">
                <input type="checkbox" checked={allowTool || allowAll} disabled={allowAll} onChange={(e) => setAllowTool(e.target.checked)} />
                <span>Allow groupchait tool</span>
              </label>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
