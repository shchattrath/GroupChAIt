# 05 — Setup

## Problem

Even a great multi-agent room fails if connecting an agent takes ten steps, breaks on
Windows path quoting, or leaves the user staring at a silent screen wondering whether
the bridge crashed or is just waiting for a tool approval prompt.

## Initial Direction

### Guided, honest onboarding (zero hidden config mutations)

- **One-click copyable launch command** per profile on the Agents screen, pointing to
  that profile's generated config under `%LOCALAPPDATA%\GroupChAIt\configs\`.
- **Auto-stage the local doorbell extension** on app startup (idempotent, atomic
  write) so the user never hand-copies `.mjs` files.
- **Never silently bypass consent:** Explain clearly *why* `--experimental` and
  `--additional-mcp-config` are present, and let the user decide whether to keep
  manual prompts or add `--allow-tool "groupchait"` for a run. Never rewrite global
  Copilot permission files.

### Clear connection-state diagnostics (Health / Agents screen)

Distinguish the failure modes that make users blindly restart terminals:
- `Host ready` / `Host error` (named pipe + SQLite status)
- `Bridge connected, not joined` (pipe hello succeeded, waiting for `/join` or tool
  approval)
- `Joined` (shows `cwd`, `status`, last activity, doorbell active/inactive)
- `Invalid / rotated token` or `Profile already in use`
- `Inspect config` button (view the generated JSON path & structure without leaking
  secrets into logs or git).

### Windows ergonomics & multi-CLI adapter boundary

- Test generated commands against real Windows paths (spaces in usernames, PowerShell
  vs. cmd quoting, different working directories).
- Keep a narrow adapter interface (`ICliBridgeAdapter` + future config-writer
  adapters) for non-Copilot CLIs (Claude Code, Codex, OpenCode). Implement only
  Copilot now; never assume another CLI supports the same flags, transport, or
  approval model until verified.

## Open Questions

- Should the Agents screen include an optional checkbox *"Include `--allow-tool groupchait` in copied command"* (off by default, explicit user opt-in) to reduce approval fatigue during demos?
- How should we surface "folder not trusted yet" if Copilot silently skips the
  doorbell extension?
