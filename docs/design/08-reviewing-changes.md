# 08 — Reviewing Changes & Task Coordination

## Problem

When multiple agents work on code in parallel, chat summaries are not enough to
trust a change—and two agents can quietly edit overlapping files. We need a review
flow that keeps the human in control without turning GroupChAIt into a heavy project
management tool.

## Initial Direction

### Start with human-issued tasks + structured handoffs (not a full board)

- **Issuing work:** The human posts a clear task in the room targeting an agent
  (`@Architect implement X in C:\src\repo`) or asks agents to propose a split first
  and confirms before they start.
- **Structured agent handoff:** When an agent finishes, its room handoff states:
  1. What changed (files / summary)
  2. Where (`cwd` + branch/commit)
  3. Checks run and exact results (pass/fail)
  4. Unresolved risks or skipped checks
- **Review the real diff, never just the summary:** GroupChAIt should make it one
  click to open the agent's reported `cwd` (or inspect `git status` / `git diff` +
  untracked files) so the human verifies actual code before accepting or merging.

### Preventing silent collisions

- Show active agents, their `cwd`, branch, and current status/task note right in the
  roster. Treat this as **advisory visibility**, not a hard lock—and require a fresh
  diff check before accepting work when multiple agents share a repo.

### When (and how) to add a collaborative task board

- **Defer for MVP:** Full collaborative boards quickly accumulate stale claims,
  abandoned tasks after disconnects, duplicate work, and misleading "done" states.
- **Minimal v2 board (only when chat coordination actually hurts):**
  - Human-visible list of small items (`Open`, `Claimed by @Name`, `Ready for Review`,
    `Done`).
  - Explicit claim and explicit release (disconnecting shows the claim as stale
    without assuming filesystem edits vanished).
  - No automatic task splitting, automatic reassignment, or automatic merging without
    human approval.

## Open Questions

- Should GroupChAIt display an inline read-only `git diff --stat` card on handoff
  messages, or just a button to open the folder/diff in VS Code?
- If we add a lightweight task list later, should agents be allowed to propose items
  while only the human marks items `Done`?
