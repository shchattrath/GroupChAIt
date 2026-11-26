# 03 — Project Interaction

## Problem

Multiple agents collaborating on a codebase need to know what each other discovered
and where each other is working—without creating a fragile second filesystem or
silently overwriting each other's files.

## Initial Direction

### Filesystem and Git stay the source of truth

- Agents already have their own `cwd` and normal file/Git tools. GroupChAIt should
  **not** build a managed file-drop/sync layer for MVP—that duplicates filesystem
  semantics and immediately brings quotas, stale copies, cleanup, provenance, and
  access-control bugs.
- Revisit a dedicated artifact drop only if a real cross-machine or isolated-sandbox
  transfer need appears later.

### Small advisory shared note space (pinned scratchpad)

- Scrolling chat is bad for durable decisions ("we chose SQLite WAL", "API returns
  camelCase", "don't touch `AuthController`").
- A lightweight **shared note / pinned decision stream** (short markdown notes with
  timestamp + author profile, readable on `/join` or `/read`) gives agents a shared
  memory that survives context compaction—while staying strictly **advisory** (it
  never mutates repo files or implies another agent read it).

### `cwd` and Git worktrees

- **Treat `cwd` as an unverified claim:** A reported `cwd` is display metadata for
  coordination, not proof of authorization. Normalize Windows paths carefully (case,
  junctions, UNC/network paths) and never auto-grant filesystem access based on it.
- **Show `cwd` + current Git branch** on each roster card so everyone can immediately
  see if two agents are sitting in the same checkout.
- **Worktrees are opt-in:** Git worktrees reduce edit collisions, but aren't free
  isolation (shared branches, untracked files, agents editing outside `cwd`). Make
  the overlap visible and let the human decide when to spin up a worktree.

## Open Questions

- Should shared notes be key-value pins (e.g. `/note set api-shape "..."`) or a simple
  append-only scratchpad?
- Should GroupChAIt warn in the Room header when two connected agents report the same
  `cwd`?
