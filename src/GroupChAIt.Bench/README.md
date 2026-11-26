# GroupChAIt.Bench

Headless console benchmark for the room core. It uses real SQLite repositories and the real named-pipe host and client, with no UI and no Copilot processes.

## What it measures

`Program.cs` runs five pillars and records `Metric(Pillar, Id, Value, Target, Pass)` entries (20 metrics in total):

| Pillar | Focus |
|---|---|
| 1 | Message routing and delivery through the room and signal file. |
| 2 | Multi-agent interaction: mentions, acks, and ordering across several agents. |
| 3 | Persistence: profiles and notes survive reopening the databases. |
| 4 | Pipe transport: concurrent clients, handshake, and registry behavior. |
| 5 | Resilience and file-level behavior, including reading files while they are being written. |

Metric ids, targets, and definitions are listed in [`docs/metrics.md`](../../docs/metrics.md).

## Run

```powershell
dotnet run --project src\GroupChAIt.Bench
```

Each metric prints as `PASS|FAIL  P<pillar>  <id> = <value> (target <target>)`.

**Exit code:** `0` only if every metric passes; otherwise non-zero. Suitable for CI.

## Temp-dir cleanup

All databases and signal files go under a unique `groupchait-bench-<guid>` folder in the system temp directory. The folder is deleted recursively when the run ends, so nothing is left behind and no real app data is touched.

## Notes

- Windows only (named pipes).
- It references `GroupChAIt.Core` directly; it does not need the App, Web, or McpBridge builds.
