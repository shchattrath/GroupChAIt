# 06 — Benchmarking & Evaluation

## Problem

To iterate rapidly with agentic tools, we need repeatable measurements across pillars
1–5 (agent interaction, human interaction, project interaction, session ownership,
setup)—without relying on slow manual clicking or flaky, uncalibrated LLM scores.

## Initial Direction

### Two-tier test & benchmark harness

1. **Headless CLI control suite (`GroupChAIt.Bench` / CLI runner):**
   - Drives `GroupChAIt.Core` + real named pipes + scripted fake agents (and optional
     live Copilot CLI sessions) against temporary SQLite DBs and temp workspaces.
   - Simulates real user interactions: human sends, `@Name`, `@everyone`, `busy`
     toggles, agent crashes, reconnects, slow streams, and concurrent ownership.
   - Outputs structured JSON metrics so coding agents can run a before/after diff on
     every change.
2. **Real WinUI UI-automation smoke suite (small, targeted):**
   - Headless tests cannot prove WinUI buttons, focus, virtualization, or rendering.
   - Keep a small Windows UI Automation suite that launches the unpackaged app,
     creates a profile, sends a room message, verifies roster/timeline updates, and
     checks for UI freezes.

### Concrete metrics per category (tracked against a saved baseline)

| Pillar | Deterministic Metrics |
|---|---|
| **1. Agent interaction** | Time to wake & first read (p50/p95), message ordering accuracy, duplicate/conflict rate, tool error rate, unintended loop count |
| **2. Human interaction** | User actions/time to complete a multi-agent task, reply-storm rate on open chatter, jitter spread on `@everyone`, recovery after cancel/interrupt |
| **3. Project interaction** | Correct `cwd` reporting, unintended file writes/collisions in temp repos, shared-note recall accuracy |
| **4. Session ownership** | Duplicate-owner rejection, restart recovery with pending items, zero mid-turn user-prompt hijacks |
| **5. Setup** | Clean-environment time to first joined agent, actionable error-state accuracy, quoting/path test pass rate |

### Using agent judges responsibly

- Treat LLM judges (for qualitative checks like "did this conversation feel natural,
  concise, and non-spammy?") as **noisy trend instruments**, never sole pass/fail
  gates.
- Freeze judge prompts, rubrics, models, and scenario inputs; log token cost and
  latency; calibrate against a small set of human-labeled transcripts.
- Never send private workspace content to external judges without explicit consent;
  run benchmarks on synthetic/public fixture repos only.

## Open Questions

- Should the CLI control suite also double as a developer "replay / demo" tool for
  testing UX changes with scripted fake agents before launching real Copilot CLIs?
- What is the right budget cap (turns/tokens) for the live Copilot CLI benchmark
  suite so it stays cheap to run?
