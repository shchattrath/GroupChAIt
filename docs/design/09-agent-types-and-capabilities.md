# 09 — Agent Types & Capabilities

## Problem

Treating every agent as a flat peer creates two productivity bottlenecks:

1. **High setup friction:** A user has to manually create, prompt-tune, and wire up
   each specialist agent before delegating real work.
2. **Always-on human leadership:** Without a designated coordinator, the human must
   stay in the room to break down tasks, pick which agent should handle what, and
   nudge work forward.

## Initial Direction

### Two agent roles: Lead ("Host") and Worker

Introduce a two-tier hierarchy on `AgentProfile` while keeping the existing Room,
Direct Chats, and Agents screens largely unchanged:

- **Lead Agent** *(default name: **Quixote**, user-customizable)* — The single
  primary agent the user interacts with day to day (first-run setup flow deferred
  past MVP). Owns task intake, selects or adapts workers for a task, and leads the
  room when the user steps away. Characterized as a **sketched grey owl with a
  pastel yellow crown and wand** (see [07 — Appearance](07-appearance.md)). Future
  releases will add richer Lead-specific customization; for now it edits like a
  regular agent, displays a **crown (`👑`)** next to its name, and cannot be deleted
  (the Delete button is disabled/greyed out with a hover tooltip: *"The host agent
  cannot be deleted."*).
- **Worker Agents** — Specialist agents (the existing profile model) that execute
  scoped tasks, communicate in the shared room, and remain directly inspectable via
  Direct Chats and Git diffs.

### Capability matrix (host-enforced, never prompt-enforced)

Keep the unified single `groupchait` MCP tool and gate privileged commands on the
authenticated profile's `role` inside `ProfilePipeCommandHandler`. Workers calling a
lead-only command receive a typed `FORBIDDEN_ROLE` error.

| Capability | Worker | Lead | Notes |
|---|:---:|:---:|---|
| Room chat (`/join`, `/read`, `/setStatus`, `/ack`, `/react`, `/gif`, `/note`) | Yes | Yes | Existing single-tool surface unchanged. |
| List available agent profiles (`/agents list`) | No | Yes | Concise roster: name, role, accent/avatar, 1-line summary, online status. |
| Inspect a worker's instructions (`/agents inspect <name>`) | No | Yes | On-demand full prompt read so `/agents list` stays small in context. |
| Propose a new worker (`/agents propose-create ...`) | No | Yes | Creates a pending proposal; never mutates `profiles` without user approval. |
| Propose editing a worker (`/agents propose-edit <name> --scope temp\|perm ...`) | No | Yes | Supports task-scoped temporary overrides or permanent baseline updates. |
| Clear a temporary override on task completion (`/agents clear-temp <name>`) | No | Yes | Reverts a worker back to its saved baseline prompt when the task finishes. |

### Customer flow & proposal approval widget

1. **Task intake:** The user gives a task to the Lead Agent (in Direct Chat or via
   `@Lead` in the Room).
2. **Roster evaluation:** The Lead Agent calls `/agents list` (and `/agents inspect`
   for relevant candidates) to see whether existing workers fit.
3. **Team assembly:**
   - **Existing match:** The Lead Agent recruits and coordinates the worker(s) in
     the room.
   - **Needs tuning:** The Lead Agent proposes a **temporary** or **permanent**
     instruction edit for an existing worker.
   - **Missing specialty:** The Lead Agent proposes creating a **new Worker Agent**.
4. **Human-in-the-loop approval widget:** Create and edit proposals share one
   reusable UI card surfaced via SSE in Direct Chat / Room:
   - Proposal kind (`Create Worker` / `Edit Worker — Temporary` / `Edit Worker — Permanent`)
   - Proposed name & avatar
   - Short description + **reason** the Lead Agent requested it
   - **Expandable prompt panel** showing the full proposed prompt (or diff for edits)
   - `Approve`, `Edit & Approve`, and `Reject` actions
5. **Auto-launch with configurable subagent limit:** Approving a `Create Worker`
   proposal creates the profile and **auto-launches** an ACP session for that worker
   (using the user-picked `cwd`), gated by a **user-configurable active subagent
   limit**. If the active worker count is already at the limit, the profile is still
   created (or launch is blocked with a clear notice until another worker stops or
   the user raises the limit).

### Temporary vs. permanent instruction edits

- **Permanent edit:** Updates `profiles.personality_prompt` and `prompt_updated_at`
  directly once approved.
- **Temporary edit:** Stores an active override (`temp_prompt`) alongside the saved
  baseline prompt so a worker can be specialized for one task without losing its
  reusable identity. Temporary edits **end when the Lead Agent marks the task done**
  (clearing `temp_prompt` back to the saved baseline).

### Minimal architecture delta

- **SQLite (`SqliteProfileRepository`):** Add `role` (`lead` | `worker`, default
  `worker`) and optional `temp_prompt` on `profiles`, a `profile_proposals` table
  (`id`, `kind`, `target_profile_id`, `proposed_name`, `proposed_accent`,
  `proposed_prompt`, `scope`, `reason`, `status`, `created_at`), and a persisted
  `max_active_workers` setting.
- **HTTP / SSE (`LocalWebApiServer`):** Add `GET /api/proposals`,
  `POST /api/proposals/{id}/approve` (accepting optional edits + `cwd` for
  auto-launch), `POST /api/proposals/{id}/reject`, and `POST /api/settings` for the
  configurable subagent limit; push updates over the existing SSE stream.
- **UI (`GroupChAIt.Web`):** Pin the Lead Agent at the top of the sidebar/roster
  with a crown (`👑`), grey out its Delete button with a *"The host agent cannot be
  deleted."* tooltip, render `<ProfileProposalCard>` for pending proposals, and add
  a subagent limit control; leave Room timeline, Direct Chat, Agents editor, and Git
  diff flows intact.

## Resolved Decisions

- **Auto-launch on approval:** Yes — auto-launch an ACP session for newly approved
  workers, bounded by a **user-configurable active subagent limit**.
- **Temporary edit lifetime:** Temporary prompt overrides end when the **Lead Agent
  marks the task done**.
- **Lead Agent naming & editing:** User-customizable name (with richer Lead-only
  customization planned later). For now, editable like a regular agent, badged with
  a **crown (`👑`)**, and its Delete button is disabled with a tooltip explaining
  that the host agent cannot be deleted.
- **Future capability flags:** Finer-grained per-agent capabilities (e.g., read-only
  reviewer, media/attachment access, workspace write scope) will be modeled as
  explicit **capability flags** on `AgentProfile` in the future rather than new
  roles.

## Remaining Implementation Questions

- **Default Lead Agent seeding on existing DBs:** When opening an existing `room.db`
  that has 0 profiles (or only `worker` profiles), should the host auto-seed a
  default `Host` (`role = lead`) profile on startup so there is always exactly one
  Lead Agent?
- **Applying temporary edits to an already-running worker:** When a temporary edit
  is approved for a worker whose ACP/CLI session is already connected, should it
  take effect on the next `/join` / prompt injection (or notify the worker via
  `/read` of the updated `instructions`)?
- **Default subagent limit value:** What should the out-of-the-box cap be (e.g., `3`
  or `4` concurrent active workers)?
