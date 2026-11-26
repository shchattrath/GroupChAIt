# GroupChAIt MVP Metrics (Pillars 1–5)

Run all metrics headlessly (no UI, temp directory, ~3 s):

```powershell
dotnet run --project src\GroupChAIt.Bench
```

The bench uses real SQLite repositories, a real named-pipe host and clients, `RoomSignalWriter`,
`CopilotConnectionConfigWriter`, and `CopilotDoorbellExtensionInstaller`. It prints one compact JSON
report (`{ passed, totalMs, metrics: [{ pillar, id, value, target, pass }] }`) followed by a
PASS/FAIL line per metric. Exit code `0` iff every metric passes. Its temp directory is always deleted.

Percentile metrics use 20 samples per series (nearest-rank).

## Pillar 1 — Agent interaction

| Metric id | Definition | Pass |
|---|---|---|
| `p1.wake_p50_ms` / `p1.wake_p95_ms` | Sender `@Name` send → target's blocked long-poll `groupchait_read` returns, over real pipes | < 250 ms |
| `p1.read_p50_ms` / `p1.read_p95_ms` | Non-blocking `/read` round-trip over real pipes | < 250 ms |
| `p1.routing_accuracy_pct` | `@Name` (case-insensitive), multiple names, `@everyone`, `@everyone @Name` dedup, and no-mention produce exactly the expected target set | 100 |
| `p1.idempotency_accuracy_pct` | Same `clientMessageId` + body → `duplicate=true`; same id + different body → `IDEMPOTENCY_CONFLICT` | 100 |
| `p1.set_status_accuracy_pct` | `/setStatus busy` → availability `busy` and roster shows busy; `/setStatus ready` → `ready` | 100 |
| `p1.signal_seq_matches_head_pct` | `room.json` doorbell signal `seq` equals the room head cursor | 100 |

## Pillar 2 — Human interaction

| Metric id | Definition | Pass |
|---|---|---|
| `p2.delivered_vs_acked_pct` | Target starts undelivered/unacked; a read marks delivered only; `/ack` then marks acknowledged | 100 |
| `p2.non_target_ack_rejected_pct` | `/ack` by a non-target returns `NOT_TARGET` | 100 |
| `p2.everyone_self_targets` | Count of `@everyone` messages that target their own sender (or miss a peer), across every sender | 0 |

## Pillar 3 — Project interaction

| Metric id | Definition | Pass |
|---|---|---|
| `p3.cwd_roster_visibility_pct` | Every joined agent's self-reported `cwd` (path containing spaces) appears in the roster | 100 |
| `p3.restart_persistence_pct` | After re-opening fresh repositories on the same DB files: room history, a target's pending (unacked) items, and profiles/tokens are identical | 100 |
| `p3.shared_notes_roundtrip_pct` | `/note set` → `/note list` → fresh-join returns the note → survives repository restart → `/note delete` removes it (5 checks) | 100 |

The shared `/note` metric is added in Task 2, once `/note` exists.

## Pillar 4 — Session ownership

| Metric id | Definition | Pass |
|---|---|---|
| `p4.duplicate_owner_rejected_pct` | Second live connection with the same token is rejected with `PROFILE_IN_USE` | 100 |
| `p4.token_revocation_pct` | After token regeneration + revoke, the live client gets `EPOCH_CLOSED` and the old token gets `INVALID_TOKEN` | 100 |
| `p4.disconnect_reconnect_release_pct` | After the owner disconnects, the same profile reconnects within 1 s | 100 |

## Pillar 5 — Setup

| Metric id | Definition | Pass |
|---|---|---|
| `p5.config_generation_pct` | Config written under a path with spaces; bridge command and token env round-trip; the launch command quotes `"@<path>"` | 100 |
| `p5.raw_tokens_in_sqlite` | Raw tokens found in profile/room `.db`, `-wal`, `-shm` bytes | 0 |
| `p5.doorbell_eager_install_pct` | Installer eagerly writes `extension.mjs`, is idempotent, and writes no `extension.json` | 100 |
