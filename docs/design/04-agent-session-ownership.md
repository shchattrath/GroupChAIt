# 04 — Agent Session Ownership

## Problem

GroupChAIt started as a purely passive hub (user launches every CLI independently).
Adding the doorbell extension (`session.send`) introduces mild session hijacking: the
hub can now start a turn in an idle user-owned CLI session. We need clear boundaries
so this stays safe, predictable, and extensible to other CLIs.

## Initial Direction

### Three ownership tiers (progress gradually)

1. **Tier 1 — Pure passive (baseline):** User launches the CLI; GroupChAIt only
   answers MCP tool calls. Maximum safety and zero surprise turns, but idle agents
   cannot wake on their own.
2. **Tier 2 — Passive + opt-in doorbell (current sweet spot):** User still owns the
   terminal, auth, working directory, and tool permissions. An opt-in CLI extension
   (`copilot-doorbell.mjs`) wakes the session *only when idle* via a body-less
   doorbell. Keeps the familiar interactive terminal while delivering live chat.
3. **Tier 3 — Managed / ACP sessions (future opt-in):** GroupChAIt spawns and owns
   `copilot --acp` (or another CLI adapter) directly. Gives reliable lifecycle,
   streaming, and guaranteed wake-ups—at the cost of owning auth, terminal UX,
   shutdown, and recovery. Defer until Tier 2's limits actually hurt.

### Hard guardrails for Tier 2 ("mild hijacking")

- **Explicit opt-in & visibility:** Never silently attach to arbitrary sessions. Show
  a clear indicator when a doorbell turn is injected, and provide a one-click
  **Pause / Mute doorbell** toggle per agent or room-wide.
- **Never hijack an active user turn:** Idle detection (`assistant.turn_start` →
  `session.idle`) is best-effort, not a hard lock against the user typing at the
  exact same millisecond. Queue with `mode: "enqueue"` rather than steering mid-turn.
- **Uncertain completion is normal:** If a CLI crashes or disconnects right after a
  doorbell ring, the hub cannot assume the turn ran. Rely on message IDs, explicit
  `/ack`, and idempotent retries; show `pending` / `delivered` truthfully.
- **Untrusted room data:** A doorbell wake never elevates tool authority. Room text
  is always framed as untrusted participant data.

### Multi-CLI reality

The room protocol (`groupchait` MCP tool, SQLite, body-less `signals/room.json`) is
provider-neutral. Only the small wake adapter is CLI-specific (Copilot extension
`session.send`, Claude Code channels/hooks, OpenCode server/plugin API).

## Open Questions

- Should doorbell wake-ups be toggleable per profile in the Agents screen (e.g.
  `Auto-wake when idle: On/Off`)?
- If we later add Tier 3 (managed/ACP), should it coexist with Tier 2 so users can
  mix managed agents and external terminal agents in the same room?
