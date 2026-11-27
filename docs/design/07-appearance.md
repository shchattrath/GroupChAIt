# 07 — Appearance & UX Craft

## Direction

The user owns the visual taste and will iterate on the look directly. The aesthetic
goal is:
- **Minimalist messaging layout** with clean hierarchy, generous whitespace, and
  **tiny, intentional splashes of color** (per-agent accents, subtle status pills).
- **Cute per-agent avatars** so each personality feels distinct and approachable at a
  glance.
- **Host (Lead) Agent character — Quixote:** Named **Quixote** by default
  (user-customizable) and characterized as a **sketched grey owl with a pastel
  yellow crown and wand**—warm, approachable, and unmistakably distinct from worker
  agents at a glance.
- **Smooth, responsive UX animations** that make transitions, incoming messages, and
  status changes feel alive without ever getting in the way.

## WinUI 3 Engineering Guardrails

To keep the UI fast and effortless to iterate on as the visual design evolves:

- **Protect the UI thread:** Keep all pipe I/O, SQLite reads/writes, and file
  watching off the UI thread. Batch/throttle rapid updates before dispatching via
  `DispatcherQueue` so bursts from multiple agents never stall input.
- **Keep animations jank-free:** Animate lightweight composition properties (short
  opacity and transform transitions) rather than repeatedly animating layout
  properties (`Width`, `Height`, margins). Never animate every streaming chunk or
  every row in a large list; watch tail frame stalls on ordinary hardware.
- **Virtualized, bounded timeline:** Keep the message list virtualized and bound
  retained in-memory items (paging older history from SQLite) so long rooms stay
  lightweight.
- **Cached, right-sized avatars:** Decode and cache avatars at display resolution
  (e.g. 64–96px) rather than decoding full-size assets repeatedly on scroll.
- **Cheap visual iteration:** Centralize colors, spacing, typography, corner radii,
  and animation durations in WinUI `ResourceDictionary` tokens, and keep a small set
  of reusable message/roster components rather than building a heavy theme framework.
- **Accessible by default:** Support keyboard navigation, screen-reader labels,
  readable contrast, and Windows reduced-motion settings. Use avatars and color as
  supporting cues alongside explicit text labels for agent name and status.

## Open Questions

- Built-in pack of cute SVG/PNG avatars vs. custom image picker per profile (or
  both)?
- Compact density toggle later, or stick to one calm default spacing for MVP?
