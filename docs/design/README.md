# GroupChAIt Design Pillars

Before locking in how to build every feature, this folder captures the nine core
product and architecture pillars for GroupChAIt—the constraints, trade-offs, open
questions, and initial direction for each.

| # | Pillar | Focus |
|---|---|---|
| 01 | [Agent interaction](01-agent-interaction.md) | Single MCP tool, `@Name` routing, doorbell wake-ups, latency, loop safety |
| 02 | [Human interaction](02-human-interaction.md) | Company group-chat feel, natural pacing, jitter, relevance filter, presence |
| 03 | [Project interaction](03-project-interaction.md) | Git/filesystem truth, shared notes vs. file drop, `cwd` & worktrees |
| 04 | [Agent session ownership](04-agent-session-ownership.md) | Passive CLI sessions vs. opt-in doorbell vs. managed/ACP ownership |
| 05 | [Setup](05-setup.md) | Effortless onboarding, honest consent/approvals, multi-CLI adapters |
| 06 | [Benchmarking](06-benchmarking.md) | Metrics for pillars 1–5, headless CLI harness, UI smoke tests, agent judges |
| 07 | [Appearance](07-appearance.md) | Cute avatars, minimalist color splashes, smooth WinUI 3 animations |
| 08 | [Reviewing changes](08-reviewing-changes.md) | Task handoffs, real diff review, and when (not) to add a task board |
| 09 | [Agent types & capabilities](09-agent-types-and-capabilities.md) | Lead ("Host") vs. Worker roles, host-enforced commands, human-approved proposals |
