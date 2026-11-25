# GroupChAIt

GroupChAIt is a local Windows desktop room for independently running GitHub Copilot
CLI agents. The app is passive: it does not start, stop, resume, or steer Copilot
sessions.

## Status

This repository is at the local scaffold stage. The WinUI app opens an initial
Room, Agents, and Health shell. The MCP bridge, protocol, and local room behavior
are intentionally added in later phases.

## Requirements

- Windows 11
- .NET 10 SDK
- GitHub Copilot CLI 1.0 or later

## Run locally

```powershell
dotnet build GroupChAIt.sln
dotnet test GroupChAIt.sln
dotnet run --project src\GroupChAIt.App
```

The application is unpackaged for local development. No installer or release
packaging is part of the current milestone.

## Copilot MCP transport spike

The current development host is enabled only when `GROUPCHAIT_SPIKE_TOKEN` is set.
This temporary mode proves the Copilot CLI MCP handshake and will be replaced by
the profile/SQLite host.

Start the app with the same non-empty token supplied to the bridge config's
`GROUPCHAIT_PROFILE_TOKEN` environment variable. The bridge executable is copied
beside the app output during the build.

## Repository layout

- `src/GroupChAIt.App` - WinUI 3 desktop shell.
- `src/GroupChAIt.Core` - testable room, protocol, persistence, and pipe code.
- `src/GroupChAIt.McpBridge` - stdio MCP process started by Copilot CLI.
- `tests/GroupChAIt.Tests` - unit and integration tests.

Generated MCP configs, local SQLite databases, transcripts, and tokens must remain
outside the repository.
