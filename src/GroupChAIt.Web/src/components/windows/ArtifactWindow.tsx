import { useEffect, useId, useState, type ReactNode } from "react";
import { copyText } from "../common";

export interface WindowPayload {
  type: string;
  title: string;
  subtitle?: string;
  content: string;
  language?: string;
  meta?: Record<string, unknown>;
}

export type WindowRenderer = (props: {
  payload: WindowPayload;
  onOpenWindow: (next: WindowPayload) => void;
}) => ReactNode;

function MermaidWindow({ payload }: { payload: WindowPayload }) {
  const id = useId().replace(/:/g, "");
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showSource, setShowSource] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setSvg(null);
    setError(null);
    void (async () => {
      try {
        const mod = await import("mermaid");
        const mermaid = mod.default;
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: "neutral",
        });
        const rendered = await mermaid.render(`mmd-${id}`, payload.content);
        if (!cancelled) setSvg(rendered.svg);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not render Mermaid diagram.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, payload.content]);

  return (
    <div className="win-section">
      <div className="row between">
        <span className="muted small">Mermaid diagram</span>
        <button className="btn small" onClick={() => setShowSource((v) => !v)}>
          {showSource ? "Show diagram" : "View source"}
        </button>
      </div>
      {showSource ? (
        <pre className="code win-code">{payload.content}</pre>
      ) : error ? (
        <div className="card">
          <p className="error-text small">{error}</p>
          <pre className="code win-code">{payload.content}</pre>
        </div>
      ) : svg ? (
        <div className="mermaid-stage" dangerouslySetInnerHTML={{ __html: svg }} />
      ) : (
        <p className="muted small">Rendering diagram…</p>
      )}
    </div>
  );
}

function CodeWindow({ payload }: { payload: WindowPayload }) {
  const [wrap, setWrap] = useState(false);
  const lines = payload.content.split(/\r?\n/);
  return (
    <div className="win-section">
      <div className="row between">
        <span className="pill soft mono">{payload.language || "text"} · {lines.length} lines</span>
        <button className="btn small" onClick={() => setWrap((v) => !v)}>
          {wrap ? "No wrap" : "Wrap lines"}
        </button>
      </div>
      <div className={"code-preview" + (wrap ? " wrap" : "")}>
        {lines.map((line, i) => (
          <div key={i} className="code-line">
            <span className="code-ln">{i + 1}</span>
            <span className="code-txt">{line || " "}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const INLINE = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\((https?:\/\/[^)\s]+)\))/g;

function InlineMd({ text }: { text: string }) {
  const parts: ReactNode[] = [];
  let last = 0;
  let k = 0;
  for (const m of text.matchAll(INLINE)) {
    const idx = m.index ?? 0;
    if (idx > last) parts.push(text.slice(last, idx));
    const tok = m[0];
    if (tok.startsWith("`")) {
      parts.push(<code key={k++}>{tok.slice(1, -1)}</code>);
    } else if (tok.startsWith("**")) {
      parts.push(<strong key={k++}>{tok.slice(2, -2)}</strong>);
    } else if (tok.startsWith("*")) {
      parts.push(<em key={k++}>{tok.slice(1, -1)}</em>);
    } else if (tok.startsWith("[")) {
      const label = tok.slice(1, tok.indexOf("]("));
      const href = m[2] ?? "";
      parts.push(
        <a key={k++} href={href} target="_blank" rel="noreferrer">
          {label}
        </a>,
      );
    }
    last = idx + tok.length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}

function MarkdownWindow({ payload, onOpenWindow }: { payload: WindowPayload; onOpenWindow: (next: WindowPayload) => void }) {
  const lines = payload.content.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let i = 0;
  let key = 0;

  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.trim()) {
      i++;
      continue;
    }

    // Fenced code or mermaid block
    const fence = line.match(/^```([A-Za-z0-9_+-]*)\s*$/);
    if (fence) {
      const lang = (fence[1] ?? "").trim().toLowerCase();
      const buf: string[] = [];
      i++;
      while (i < lines.length && !lines[i]!.startsWith("```")) {
        buf.push(lines[i]!);
        i++;
      }
      i++;
      const blockContent = buf.join("\n");
      const targetType = lang === "mermaid" ? "mermaid" : "code";
      blocks.push(
        <div key={key++} className="md-fence">
          <div className="row between md-fence-head">
            <span className="mono small muted">{lang || "code"}</span>
            <button
              className="btn small"
              onClick={() =>
                onOpenWindow({
                  type: targetType,
                  title: targetType === "mermaid" ? "Mermaid diagram" : `${lang || "code"} preview`,
                  subtitle: payload.subtitle,
                  language: lang || "text",
                  content: blockContent,
                })
              }
            >
              {targetType === "mermaid" ? "Render diagram" : "Open code"}
            </button>
          </div>
          <pre className="code">{blockContent}</pre>
        </div>,
      );
      continue;
    }

    // Headings
    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      const level = heading[1]!.length;
      const text = heading[2]!;
      const Tag = (`h${Math.min(level + 1, 5)}`) as "h2" | "h3" | "h4" | "h5";
      blocks.push(
        <Tag key={key++} className="md-h">
          <InlineMd text={text} />
        </Tag>,
      );
      i++;
      continue;
    }

    // Blockquote
    if (line.startsWith(">")) {
      const q: string[] = [];
      while (i < lines.length && lines[i]!.startsWith(">")) {
        q.push(lines[i]!.replace(/^>\s?/, ""));
        i++;
      }
      blocks.push(
        <blockquote key={key++} className="md-quote">
          <InlineMd text={q.join(" ")} />
        </blockquote>,
      );
      continue;
    }

    // Bullet / ordered list
    if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
      const ordered = /^\s*\d+\./.test(line);
      const items: string[] = [];
      while (i < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[i]!)) {
        items.push(lines[i]!.replace(/^\s*([-*+]|\d+\.)\s+/, ""));
        i++;
      }
      const ListTag = ordered ? "ol" : "ul";
      blocks.push(
        <ListTag key={key++} className="md-list">
          {items.map((item, idx) => (
            <li key={idx}>
              <InlineMd text={item} />
            </li>
          ))}
        </ListTag>,
      );
      continue;
    }

    // Markdown table
    if (line.includes("|") && i + 1 < lines.length && /^\s*\|?[\s:-]+\|/.test(lines[i + 1]!)) {
      const parseRow = (row: string) =>
        row
          .trim()
          .replace(/^\||\|$/g, "")
          .split("|")
          .map((c) => c.trim());
      const headers = parseRow(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i]!.includes("|") && lines[i]!.trim()) {
        rows.push(parseRow(lines[i]!));
        i++;
      }
      blocks.push(
        <div key={key++} className="table-wrap">
          <table>
            <thead>
              <tr>
                {headers.map((h, idx) => (
                  <th key={idx}>
                    <InlineMd text={h} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, rIdx) => (
                <tr key={rIdx}>
                  {r.map((c, cIdx) => (
                    <td key={cIdx}>
                      <InlineMd text={c} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }

    // Paragraph
    const para: string[] = [];
    while (
      i < lines.length &&
      lines[i]!.trim() &&
      !lines[i]!.startsWith("```") &&
      !lines[i]!.startsWith("#") &&
      !lines[i]!.startsWith(">") &&
      !/^\s*([-*+]|\d+\.)\s+/.test(lines[i]!)
    ) {
      para.push(lines[i]!);
      i++;
    }
    blocks.push(
      <p key={key++} className="md-p">
        <InlineMd text={para.join(" ")} />
      </p>,
    );
  }

  return <div className="md-body">{blocks}</div>;
}

function FallbackWindow({ payload }: { payload: WindowPayload }) {
  return <pre className="code win-code">{payload.content}</pre>;
}

/**
 * Extendable window renderer registry keyed by WindowPayload.type.
 * Register future preview window types ("diff", "image", "logs", "json") here
 * without modifying ArtifactWindow or callers.
 */
export const windowRenderers: Record<string, WindowRenderer> = {
  markdown: MarkdownWindow,
  mermaid: MermaidWindow,
  code: CodeWindow,
};

export function ArtifactWindow({
  payload,
  onClose,
  onOpenWindow,
  onToast,
}: {
  payload: WindowPayload | null;
  onClose: () => void;
  onOpenWindow: (next: WindowPayload) => void;
  onToast: (text: string, error?: boolean) => void;
}) {
  useEffect(() => {
    if (!payload) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [payload, onClose]);

  if (!payload) return null;
  const Renderer = windowRenderers[payload.type] ?? FallbackWindow;

  const copy = async () => {
    onToast((await copyText(payload.content)) ? "Copied to clipboard" : "Copy failed");
  };

  return (
    <div className="scrim" onClick={onClose}>
      <aside className="drawer artifact-window" onClick={(e) => e.stopPropagation()} aria-label={payload.title}>
        <header className="drawer-head">
          <div>
            <div className="row tight">
              <span className="pill soft">{payload.type}</span>
              <h2>{payload.title}</h2>
            </div>
            {payload.subtitle ? <div className="muted small">{payload.subtitle}</div> : null}
          </div>
          <div className="row tight">
            <button className="btn small" onClick={() => void copy()}>
              Copy
            </button>
            <button className="icon-btn" aria-label="Close preview window" onClick={onClose}>
              ✕
            </button>
          </div>
        </header>
        <div className="drawer-body">
          <Renderer payload={payload} onOpenWindow={onOpenWindow} />
        </div>
      </aside>
    </div>
  );
}

export function ArtifactChips({
  artifacts,
  onOpenWindow,
}: {
  artifacts: WindowPayload[];
  onOpenWindow: (payload: WindowPayload) => void;
}) {
  if (artifacts.length === 0) return null;
  return (
    <div className="artifact-chips">
      {artifacts.map((art, idx) => (
        <button key={`${art.type}-${idx}`} type="button" className="btn small artifact-chip" onClick={() => onOpenWindow(art)}>
          {art.type === "mermaid" ? "📊 " : art.type === "code" ? "</> " : "📄 "}
          {art.title}
        </button>
      ))}
    </div>
  );
}
