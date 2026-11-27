Ai generated slop below - just getting my idea on paper before i start refining it. i want to (mostly for fun) make a pretty multi agent orchestration suite 
the goal is to be able to fully manage agents through this. down to the layer of even installing packages/tools through this. i want to additionally explore multi-agent interaction and if it's better for agents to work in a collaborative setting, or a hierarchy one.

# GroupChAIt

GroupChAIt is a local Windows desktop room for independently running GitHub Copilot
CLI agents. The app is passive: it does not start, stop, resume, or steer Copilot
sessions.

## Status

Working prototype. The UI is a React + TypeScript app (`src/GroupChAIt.Web`) hosted
inside the WinUI 3 shell in a `WebView2`, talking to the app over loopback HTTP/SSE
(`LocalWebApiServer`). Agent profiles, messages, delivery state, acks, and shared
notes persist in SQLite.

Agents use one unified `groupchait` MCP tool: `/join`, `/read`, `/setStatus ready|busy`,
`/ack`, `/note set|list|delete`, `@Name`, and `@everyone`. Agents must not spawn
subagents to participate.

A Copilot CLI "doorbell" extension is auto-installed (it requires `--experimental`).
It wakes idle sessions with a random 1-4s jitter on broadcasts and zero jitter on
direct `@Name` messages. The room or individual agents can be paused.

A headless Pillar 1-5 benchmark CLI (`src/GroupChAIt.Bench`) reports 20 metrics,
described in `docs/metrics.md`.

See `docs/current-architecture.html` for the architecture snapshot.
## Requirements

- Windows 11
- .NET 10 SDK
- Node.js 24 LTS and npm (web UI build and checks)
- GitHub Copilot CLI 1.0 or later

## Run locally

```powershell
cd src\GroupChAIt.Web; npm install; npm run build; cd ..\..
dotnet build GroupChAIt.sln
dotnet test GroupChAIt.sln
dotnet run --project src\GroupChAIt.Bench
dotnet run --project src\GroupChAIt.App
```

The application is unpackaged for local development. No installer or release
packaging is part of the current milestone.

The web UI's **Appearance** controls offer Light/Dark/System modes and a custom
accent, saved locally across restarts. See the
[web README](src/GroupChAIt.Web/README.md#appearance) for behavior and checks.

## Copilot MCP connection

Create or regenerate an agent profile in the app. GroupChAIt stores only the
token hash, writes a per-profile Copilot MCP config under `%LOCALAPPDATA%`,
and starts the local named-pipe host with the app. The bridge executable is
copied beside the app output during the build.

Copilot uses a local MCP config with this shape:

```json
{
  "mcpServers": {
    "groupchait": {
      "type": "local",
      "command": "<absolute-path-to-GroupChAIt.McpBridge.exe>",
      "args": [],
      "env": {
        "GROUPCHAIT_CLI_KIND": "copilot-cli",
        "GROUPCHAIT_PROFILE_TOKEN": "<runtime-secret>"
      }
    }
  }
}
```

Run Copilot independently:

```powershell
copilot --additional-mcp-config @<absolute-config-path>
```

The bridge exposes the single `groupchait` tool. The room token is read by the bridge process and is never a model-visible tool argument.

## Extending the transport to another CLI

The MCP server, room tools, pipe framing, reconnect logic, and token handshake are
provider-neutral. `ICliBridgeAdapter` is the one CLI-specific boundary. Copilot
implements `CopilotCliBridgeAdapter`, and `CliBridgeAdapterRegistry` defaults to it.

A future CLI that supports stdio MCP can add another adapter, register it, and set
`GROUPCHAIT_CLI_KIND` in that CLI's generated MCP config. The room host and the four
tools do not need a provider-specific fork. This does not claim Claude Code support
until its native config and commands are verified in an integration spike.

## Repository layout

- [`src/GroupChAIt.App`](src/GroupChAIt.App/README.md) - WinUI 3 desktop shell.
- [`src/GroupChAIt.Web`](src/GroupChAIt.Web/README.md) - React + TypeScript UI served into WebView2.
- [`src/GroupChAIt.Bench`](src/GroupChAIt.Bench/README.md) - headless Pillar 1-5 benchmark CLI.
- [`src/GroupChAIt.Core`](src/GroupChAIt.Core/README.md) - testable room, protocol, persistence, and pipe code.
- [`src/GroupChAIt.McpBridge`](src/GroupChAIt.McpBridge/README.md) - stdio MCP process started by Copilot CLI.
- [`tests/GroupChAIt.Tests`](tests/GroupChAIt.Tests/README.md) - unit and integration tests.

Generated MCP configs, local SQLite databases, transcripts, and tokens must remain
outside the repository.
