import type { ReactNode } from "react";
import type { RoomAttachment } from "../../types";

export type AttachmentRenderer = (props: { attachment: RoomAttachment }) => ReactNode;

const reducedMotion =
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function GifAttachmentCard({ attachment }: { attachment: RoomAttachment }) {
  const src = reducedMotion && attachment.previewUrl ? attachment.previewUrl : attachment.url;
  const label = attachment.title || "GIF";
  return (
    <figure className="gif-card">
      <img
        src={src}
        alt={label}
        loading="lazy"
        width={attachment.width ?? undefined}
        height={attachment.height ?? undefined}
      />
      <figcaption className="gif-meta">
        <span className="gif-badge">GIF</span>
        {attachment.provider ? <span className="muted small">via {attachment.provider}</span> : null}
      </figcaption>
    </figure>
  );
}

function FallbackAttachmentCard({ attachment }: { attachment: RoomAttachment }) {
  return (
    <div className="fallback-attach">
      <span className="pill soft">{attachment.type}</span>
      <span className="ellipsis">{attachment.title || attachment.url}</span>
    </div>
  );
}

/**
 * Pluggable attachment renderer registry keyed by attachment.type.
 * Register future types ("image", "file", "code", "diff") here without changing RoomView.
 */
export const attachmentRenderers: Record<string, AttachmentRenderer> = {
  gif: GifAttachmentCard,
};

export function AttachmentList({ attachments }: { attachments?: RoomAttachment[] }) {
  if (!attachments || attachments.length === 0) return null;
  return (
    <div className="attachments">
      {attachments.map((attachment) => {
        const Renderer = attachmentRenderers[attachment.type] ?? FallbackAttachmentCard;
        return <Renderer key={attachment.id} attachment={attachment} />;
      })}
    </div>
  );
}
