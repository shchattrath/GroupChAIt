# Repository Guidance

## Pull Requests

- Every change goes through a Pull Request from a feature branch. Never push directly to `main`, and never merge a PR without explicit user approval.
- Follow `.github/pull_request_template.md` for every PR.

### PR Title Format

```text
[CATEGORY] [Feat|Fix|Bug] <short description>
```

Use one primary category (or `[A/B]` only when a change is tightly coupled across two):

- `[SERVER]` — ASP.NET API, room/delivery/SSE, and MCP backend
- `[WEB]` — GroupChAIt React web UI
- `[ACP]` — agent/provider sessions, Copilot config sync, and turn lifecycle
- `[DATA]` — SQLite schema/migrations and local registries/persistence
- `[REPO]` — repo-wide docs, CI, or tooling

### PR Body Format

```markdown
# Description

<2-3 sentences explaining the prior gap, the solution, and how it works.>

# Proof

<Screenshots, recordings, benchmark numbers, build/curl output, or other proof it works.>

# Testing

- <TestName> — <what it verifies and why>
```

If no new tests were added, explain why under `# Testing` and list the exact checks run.

## Boundaries & Style

- **Licensing:** Never copy OpenBot code, schemas, or assets into GroupChAIt.
- **Secrets:** Keep local credentials and tokens in local storage only; redact them from all list/read API responses.
- **Keep changes minimal:** Make the smallest complete change; avoid unrequested abstractions, demo/mock code, or bloat.
