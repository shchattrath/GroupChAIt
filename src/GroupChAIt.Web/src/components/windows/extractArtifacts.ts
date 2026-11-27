import type { WindowPayload } from "./ArtifactWindow";

const FENCE = /```([A-Za-z0-9_+-]*)\r?\n([\s\S]*?)```/g;
const MD_HEADING = /^#{1,4}\s+\S/m;
const MD_LIST = /^(\s*[-*+]|\s*\d+\.)\s+\S/m;

/**
 * Extracts previewable artifacts (Mermaid diagrams, fenced code blocks, structured
 * Markdown plans) from a plain message body so any agent can trigger the preview
 * window without needing a separate protocol.
 */
export function extractArtifacts(text: string, authorName: string): WindowPayload[] {
  if (!text || text.length < 12) return [];
  const items: WindowPayload[] = [];
  let diagramCount = 0;
  let codeCount = 0;

  for (const match of text.matchAll(FENCE)) {
    const lang = (match[1] ?? "").trim().toLowerCase();
    const content = (match[2] ?? "").replace(/\r?\n$/, "");
    if (!content.trim()) continue;
    if (lang === "mermaid") {
      diagramCount++;
      items.push({
        type: "mermaid",
        title: diagramCount > 1 ? `Mermaid diagram #${diagramCount}` : "Mermaid diagram",
        subtitle: `from ${authorName}`,
        content,
      });
    } else if (lang === "markdown" || lang === "md") {
      items.push({
        type: "markdown",
        title: "Markdown preview",
        subtitle: `from ${authorName}`,
        content,
      });
    } else {
      codeCount++;
      const label = lang || "code";
      items.push({
        type: "code",
        title: codeCount > 1 ? `${label} snippet #${codeCount}` : `${label} preview`,
        subtitle: `from ${authorName}`,
        language: lang || "text",
        content,
      });
    }
  }

  const looksLikePlan =
    (MD_HEADING.test(text) && (text.length >= 100 || MD_LIST.test(text))) ||
    (text.includes("\n|") && text.includes("|---"));
  if (looksLikePlan) {
    items.unshift({
      type: "markdown",
      title: "Plan / Markdown",
      subtitle: `from ${authorName}`,
      content: text,
    });
  }

  return items;
}
