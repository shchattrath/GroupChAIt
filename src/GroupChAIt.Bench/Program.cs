using System.Diagnostics;
using System.Text;
using System.Text.Json;
using GroupChAIt.Core.Connections;
using GroupChAIt.Core.Profiles;
using GroupChAIt.Core.Protocol;
using GroupChAIt.Core.Rooms;
using GroupChAIt.Core.Transport;

// Headless Pillar 1-5 benchmark. Exit code 0 iff every metric passes.
var root = Path.Combine(Path.GetTempPath(), "groupchait-bench-" + Guid.NewGuid().ToString("N"));
var metrics = new List<Metric>();
var total = Stopwatch.StartNew();
var failed = false;
using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(60));

try
{
  Directory.CreateDirectory(root);
  await Bench.RunAsync(root, metrics, cts.Token);
}
catch (Exception error)
{
  failed = true;
  Console.Error.WriteLine($"Bench aborted: {error}");
}
finally
{
  try
  {
    Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
    Directory.Delete(root, recursive: true);
  }
  catch (Exception error) { Console.Error.WriteLine($"Cleanup failed: {error.Message}"); }
}

var allPass = !failed && metrics.Count > 0 && metrics.All(m => m.Pass);
Console.WriteLine(JsonSerializer.Serialize(
  new { passed = allPass, totalMs = Math.Round(total.Elapsed.TotalMilliseconds), metrics },
  new JsonSerializerOptions(JsonSerializerDefaults.Web)
  {
    Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping
  }));
foreach (var m in metrics)
{
  Console.WriteLine($"{(m.Pass ? "PASS" : "FAIL")}  P{m.Pillar}  {m.Id} = {m.Value} (target {m.Target})");
}

Console.WriteLine(allPass ? "ALL METRICS PASS" : "METRICS FAILED");
return allPass ? 0 : 1;

internal sealed record Metric(int Pillar, string Id, double Value, string Target, bool Pass);

internal sealed record Agent(AgentProfile Profile, string Token, GroupChAItPipeClient Client, string Cwd);

internal static class Bench
{
  private const int Samples = 20;

  public static async Task RunAsync(string root, List<Metric> metrics, CancellationToken ct)
  {
    var profileDb = Path.Combine(root, "profiles.db");
    var roomDb = Path.Combine(root, "room.db");
    var profiles = new SqliteProfileRepository(profileDb);
    var rooms = new SqliteRoomRepository(roomDb);
    await profiles.InitializeAsync(ct);
    await rooms.InitializeAsync(ct);

    var registry = new ProfileConnectionRegistry();
    var signal = new RoomSignalWriter(Path.Combine(root, "signal"));
    var handler = new ProfilePipeCommandHandler(registry, rooms, new RoomEventNotifier(), signal);
    var pipe = "groupchait-bench-" + Guid.NewGuid().ToString("N");
    var host = new GroupChAItPipeHost(
      pipe, new ProfileBridgeHandshakeValidator(profiles, registry), handler, null, registry);
    using var hostCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
    var hostTask = Task.Run(() => host.RunAsync(hostCts.Token), CancellationToken.None);
    var clients = new List<GroupChAItPipeClient>();

    async Task<Agent> ConnectAsync(string name, bool join)
    {
      var created = await profiles.CreateAsync(new ProfileInput(name, "#3366CC", $"You are {name}."), ct);
      var client = await Connect(pipe, created.RawToken, ct);
      clients.Add(client);
      var cwd = Path.Combine(root, "Project " + name);
      if (join)
      {
        Ensure((await Cmd(client, "/join", cwd, ct)).Succeeded, "join failed");
      }

      return new Agent(created.Profile, created.RawToken, client, cwd);
    }

    try
    {
      var ada = await ConnectAsync("Ada", true);
      var bo = await ConnectAsync("Bo", true);
      var cy = await ConnectAsync("Cy", true);
      var di = await ConnectAsync("Di", true);
      var all = new[] { ada, bo, cy, di };

      await Pillar1(metrics, rooms, signal, ada, bo, di, ct);
      await Pillar2(metrics, rooms, ada, bo, cy, di, ct);
      await Pillar3(metrics, profiles, rooms, profileDb, roomDb, all, ct);
      await Pillar4(metrics, profiles, registry, ConnectAsync, pipe, clients, ct);
      await Pillar5(metrics, root, profileDb, roomDb, all, ct);
    }
    finally
    {
      foreach (var client in clients)
      {
        await client.DisposeAsync();
      }

      hostCts.Cancel();
      try { await hostTask; } catch (OperationCanceledException) { }
    }
  }

  private static async Task Pillar1(
    List<Metric> metrics, IRoomRepository rooms, RoomSignalWriter signal,
    Agent ada, Agent bo, Agent di, CancellationToken ct)
  {
    // Wake latency: Bo is blocked in a long-poll read when Ada sends; stops when Bo's read returns.
    var wake = new List<double>();
    var cursor = (await Read(bo.Client, 0, 0, ct)).GetProperty("nextCursor").GetInt64();
    for (var i = 0; i < Samples; i++)
    {
      var waiting = Read(bo.Client, cursor, 5, ct);
      await Task.Delay(15, ct);
      var sw = Stopwatch.StartNew();
      Ensure((await Cmd(ada.Client, $"@Bo wake {i}", null, ct)).Succeeded, "send failed");
      var read = await waiting;
      sw.Stop();
      wake.Add(sw.Elapsed.TotalMilliseconds);
      var first = read.GetProperty("events").EnumerateArray().First();
      await Cmd(bo.Client, "/ack " + first.GetProperty("eventId").GetString(), null, ct);
      cursor = read.GetProperty("nextCursor").GetInt64();
    }

    var readMs = new List<double>();
    for (var i = 0; i < Samples; i++)
    {
      var sw = Stopwatch.StartNew();
      await Read(bo.Client, cursor, 0, ct);
      readMs.Add(sw.Elapsed.TotalMilliseconds);
    }

    Latency(metrics, "p1.wake", wake);
    Latency(metrics, "p1.read", readMs);

    var cases = new (string Input, string[] Expected)[]
    {
      ("@Bo hi", ["Bo"]),
      ("@cy @DI hi", ["Cy", "Di"]),
      ("@everyone hi", ["Bo", "Cy", "Di"]),
      ("@everyone @Bo hi", ["Bo", "Cy", "Di"]),
      ("no mention", [])
    };
    var correct = 0;
    foreach (var (input, expected) in cases)
    {
      var sent = await Cmd(ada.Client, input, null, ct);
      var names = (await FindEvent(rooms, sent, ct)).Targets.Select(t => t.Name).Order().ToArray();
      correct += names.SequenceEqual(expected.Order()) ? 1 : 0;
    }

    Ratio(metrics, 1, "p1.routing_accuracy_pct", correct, cases.Length);

    // Replay returns duplicate; same id with a different body conflicts.
    var original = await Tool(ada.Client, RoomToolNames.Send, SendPayload("idem-1", "same"), ct);
    var replay = await Tool(ada.Client, RoomToolNames.Send, SendPayload("idem-1", "same"), ct);
    var conflict = await Tool(ada.Client, RoomToolNames.Send, SendPayload("idem-1", "different"), ct);
    var checks = (original.Succeeded && !original.Payload!.Value.GetProperty("duplicate").GetBoolean() ? 1 : 0) +
      (replay.Succeeded && replay.Payload!.Value.GetProperty("duplicate").GetBoolean() ? 1 : 0) +
      (conflict.ErrorCode == RoomErrorCodes.IdempotencyConflict ? 1 : 0);
    Ratio(metrics, 1, "p1.idempotency_accuracy_pct", checks, 3);

    var busy = await Cmd(di.Client, "/setStatus busy deploying", null, ct);
    var busyRoster = RosterStatus(await Read(ada.Client, 0, 0, ct), "Di");
    var ready = await Cmd(di.Client, "/setStatus ready", null, ct);
    var readyRoster = RosterStatus(await Read(ada.Client, 0, 0, ct), "Di");
    checks = (busy.Payload?.GetProperty("availability").GetString() == "busy" ? 1 : 0) +
      (busyRoster.StartsWith("busy", StringComparison.OrdinalIgnoreCase) ? 1 : 0) +
      (ready.Payload?.GetProperty("availability").GetString() == "ready" ? 1 : 0) +
      (readyRoster.StartsWith("ready", StringComparison.OrdinalIgnoreCase) ? 1 : 0);
    Ratio(metrics, 1, "p1.set_status_accuracy_pct", checks, 4);

    var head = await rooms.GetHeadCursorAsync(ct);
    var seq = JsonDocument.Parse(File.ReadAllText(signal.SignalPath)).RootElement.GetProperty("seq").GetInt64();
    Ratio(metrics, 1, "p1.signal_seq_matches_head_pct", seq == head ? 1 : 0, 1);
  }

  private static async Task Pillar2(
    List<Metric> metrics, IRoomRepository rooms,
    Agent ada, Agent bo, Agent cy, Agent di, CancellationToken ct)
  {
    var sent = await Cmd(ada.Client, "@Bo receipt check", null, ct);
    var eventId = sent.Payload!.Value.GetProperty("eventId").GetString()!;

    var target = (await FindEvent(rooms, sent, ct)).Targets.Single();
    var checks = target.DeliveredAt is null && target.AcknowledgedAt is null ? 1 : 0;

    await Read(bo.Client, 0, 0, ct);
    target = (await FindEvent(rooms, sent, ct)).Targets.Single();
    checks += target.DeliveredAt is not null && target.AcknowledgedAt is null ? 1 : 0;

    await Cmd(bo.Client, "/ack " + eventId, null, ct);
    target = (await FindEvent(rooms, sent, ct)).Targets.Single();
    checks += target.DeliveredAt is not null && target.AcknowledgedAt is not null ? 1 : 0;
    Ratio(metrics, 2, "p2.delivered_vs_acked_pct", checks, 3);

    var other = await Cmd(cy.Client, "/ack " + eventId, null, ct);
    Ratio(metrics, 2, "p2.non_target_ack_rejected_pct", other.ErrorCode == RoomErrorCodes.NotTarget ? 1 : 0, 1);

    var selfTargets = 0;
    foreach (var sender in new[] { ada, bo, cy, di })
    {
      var everyone = await Cmd(sender.Client, "@everyone self check", null, ct);
      var targets = (await FindEvent(rooms, everyone, ct)).Targets;
      selfTargets += targets.Count(t => t.ProfileId == sender.Profile.Id) + (targets.Count == 3 ? 0 : 1);
    }

    Add(metrics, 2, "p2.everyone_self_targets", selfTargets, "== 0", selfTargets == 0);
  }

  private static async Task Pillar3(
    List<Metric> metrics, IProfileRepository profiles, IRoomRepository rooms,
    string profileDb, string roomDb, Agent[] all, CancellationToken ct)
  {
    var roster = (await Read(all[0].Client, 0, 0, ct)).GetProperty("roster").EnumerateArray().ToArray();
    var visible = all.Count(a => roster.Any(r =>
      r.GetProperty("name").GetString() == a.Profile.DisplayName &&
      r.GetProperty("cwd").GetString() == a.Cwd));
    Ratio(metrics, 3, "p3.cwd_roster_visibility_pct", visible, all.Length);

    var bo = all[1];
    var historyBefore = (await rooms.ListRecentAsync(250, ct)).Select(e => e.EventId).ToArray();
    var pendingBefore = (await rooms.ReadAsync(bo.Profile.Id, await rooms.GetHeadCursorAsync(ct), 50, ct))
      .Pending.Select(e => e.EventId).Order().ToArray();

    // "Restart": fresh repository instances over the same database files.
    var rooms2 = new SqliteRoomRepository(roomDb);
    var profiles2 = new SqliteProfileRepository(profileDb);
    await rooms2.InitializeAsync(ct);
    await profiles2.InitializeAsync(ct);
    var historyAfter = (await rooms2.ListRecentAsync(250, ct)).Select(e => e.EventId).ToArray();
    var pendingAfter = (await rooms2.ReadAsync(bo.Profile.Id, await rooms2.GetHeadCursorAsync(ct), 50, ct))
      .Pending.Select(e => e.EventId).Order().ToArray();
    var profilesKept = (await profiles2.ListAsync(ct)).Count == (await profiles.ListAsync(ct)).Count &&
      (await profiles2.FindByTokenAsync(bo.Token, ct))?.Id == bo.Profile.Id;

    var checks = (historyBefore.Length > 0 && historyBefore.SequenceEqual(historyAfter) ? 1 : 0) +
      (pendingBefore.Length > 0 && pendingBefore.SequenceEqual(pendingAfter) ? 1 : 0) +
      (profilesKept ? 1 : 0);
    Ratio(metrics, 3, "p3.restart_persistence_pct", checks, 3);

    var ada = all[0];
    var cy = all[2];
    var setNote = await Cmd(ada.Client, "/note set arch-decision Use SQLite WAL for room state", null, ct);
    var listed = await Cmd(ada.Client, "/note list", null, ct);
    var rejoined = await Cmd(cy.Client, "/join", cy.Cwd, ct);
    var persisted = (await rooms2.ListNotesAsync(ct)).Any(n => n.Key == "arch-decision");
    var deleted = await Cmd(ada.Client, "/note delete ARCH-decision", null, ct);
    bool HasNote(PipeCommandResult result) => result.Succeeded &&
      result.Payload!.Value.GetProperty("notes").EnumerateArray()
        .Any(n => n.GetProperty("key").GetString() == "arch-decision");
    checks = (setNote.Succeeded && HasNote(setNote) ? 1 : 0) +
      (HasNote(listed) ? 1 : 0) +
      (HasNote(rejoined) ? 1 : 0) +
      (persisted ? 1 : 0) +
      (deleted.Succeeded && !HasNote(deleted) && (await rooms2.ListNotesAsync(ct)).Count == 0 ? 1 : 0);
    Ratio(metrics, 3, "p3.shared_notes_roundtrip_pct", checks, 5);
  }

  private static async Task Pillar4(
    List<Metric> metrics, IProfileRepository profiles, ProfileConnectionRegistry registry,
    Func<string, bool, Task<Agent>> connect, string pipe, List<GroupChAItPipeClient> clients,
    CancellationToken ct)
  {
    var eve = await connect("Eve", true);
    var dup = await ConnectError(pipe, eve.Token, ct);
    Ratio(metrics, 4, "p4.duplicate_owner_rejected_pct", dup == RoomErrorCodes.ProfileInUse ? 1 : 0, 1);

    // Revocation: regenerate the token and close the live epoch.
    await profiles.RegenerateTokenAsync(eve.Profile.Id, ct);
    registry.Revoke(eve.Profile.Id);
    var stale = await Cmd(eve.Client, "/read", null, ct);
    var oldToken = await ConnectError(pipe, eve.Token, ct);
    var revoked = stale.ErrorCode == RoomErrorCodes.EpochClosed && oldToken == RoomErrorCodes.InvalidToken;
    Ratio(metrics, 4, "p4.token_revocation_pct", revoked ? 1 : 0, 1);

    // Disconnect releases the profile so the owner can reconnect.
    var fay = await connect("Fay", false);
    await fay.Client.DisposeAsync();
    clients.Remove(fay.Client);
    var released = false;
    for (var i = 0; i < 50 && !released; i++)
    {
      await Task.Delay(20, ct);
      try
      {
        clients.Add(await Connect(pipe, fay.Token, ct));
        released = true;
      }
      catch (PipeProtocolException) { }
    }

    Ratio(metrics, 4, "p4.disconnect_reconnect_release_pct", released ? 1 : 0, 1);
  }

  private static async Task Pillar5(
    List<Metric> metrics, string root, string profileDb, string roomDb, Agent[] all, CancellationToken ct)
  {
    var bridge = Path.Combine(root, "Bridge Dir", "McpBridge.exe");
    var writer = new CopilotConnectionConfigWriter(Path.Combine(root, "Config Dir", "with spaces"));
    var agent = all[0];
    var written = await writer.WriteAsync(agent.Profile.Id, bridge, agent.Token, ct);

    var server = JsonDocument.Parse(File.ReadAllText(written.ConfigPath))
      .RootElement.GetProperty("mcpServers").GetProperty("groupchait");
    var checks =
      (server.GetProperty("command").GetString() == Path.GetFullPath(bridge) ? 1 : 0) +
      (server.GetProperty("env").GetProperty("GROUPCHAIT_PROFILE_TOKEN").GetString() == agent.Token ? 1 : 0) +
      (written.ConfigPath.Contains(' ') &&
        written.Command.Contains($"\"@{written.ConfigPath}\"", StringComparison.Ordinal) ? 1 : 0);
    Ratio(metrics, 5, "p5.config_generation_pct", checks, 3);

    var files = new[] { profileDb, roomDb }
      .SelectMany(db => new[] { db, db + "-wal", db + "-shm" })
      .Where(File.Exists)
      .Select(ReadShared)
      .ToArray();
    var leaks = all.Count(a => files.Any(bytes =>
      bytes.AsSpan().IndexOf(Encoding.UTF8.GetBytes(a.Token)) >= 0));
    Add(metrics, 5, "p5.raw_tokens_in_sqlite", leaks, "== 0", leaks == 0 && files.Length > 0);

    var home = Path.Combine(root, "copilot home");
    var installed = CopilotDoorbellExtensionInstaller.Install(home);
    var again = CopilotDoorbellExtensionInstaller.Install(home);
    var eager = installed == again && new FileInfo(installed).Length > 0 &&
      !File.Exists(Path.Combine(Path.GetDirectoryName(installed)!, "extension.json"));
    Ratio(metrics, 5, "p5.doorbell_eager_install_pct", eager ? 1 : 0, 1);
  }

  private static Task<GroupChAItPipeClient> Connect(string pipe, string token, CancellationToken ct)
  {
    return GroupChAItPipeClient.ConnectAsync(
      pipe, new BridgeHandshake(GroupChAItProtocol.Version, "copilot-cli", "bench", null, token), ct);
  }

  private static async Task<string?> ConnectError(string pipe, string token, CancellationToken ct)
  {
    try
    {
      await using var client = await Connect(pipe, token, ct);
      return null;
    }
    catch (PipeProtocolException error)
    {
      return error.ErrorCode;
    }
  }

  private static Task<PipeCommandResult> Cmd(
    GroupChAItPipeClient client, string input, string? cwd, CancellationToken ct)
  {
    return client.SendAsync(RoomToolNames.Command, new { input, cwd }, ct);
  }

  private static Task<PipeCommandResult> Tool(
    GroupChAItPipeClient client, string tool, object payload, CancellationToken ct)
  {
    return client.SendAsync(tool, payload, ct);
  }

  private static async Task<JsonElement> Read(
    GroupChAItPipeClient client, long after, int waitSeconds, CancellationToken ct)
  {
    var result = await Tool(client, RoomToolNames.Read, new { afterCursor = after, limit = 50, waitSeconds }, ct);
    Ensure(result.Succeeded, $"read failed: {result.ErrorCode}");
    return result.Payload!.Value;
  }

  private static object SendPayload(string id, string body)
  {
    return new { clientMessageId = id, kind = "message", body, targetProfileIds = Array.Empty<string>() };
  }

  private static async Task<RoomEvent> FindEvent(
    IRoomRepository rooms, PipeCommandResult sent, CancellationToken ct)
  {
    Ensure(sent.Succeeded, $"send failed: {sent.ErrorCode}");
    var id = sent.Payload!.Value.GetProperty("eventId").GetString();
    return (await rooms.ListRecentAsync(250, ct)).Single(e => e.EventId == id);
  }

  private static string RosterStatus(JsonElement read, string name)
  {
    return read.GetProperty("roster").EnumerateArray()
      .First(r => r.GetProperty("name").GetString() == name)
      .GetProperty("status").GetString() ?? "";
  }

  private static byte[] ReadShared(string path)
  {
    using var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
    using var buffer = new MemoryStream();
    stream.CopyTo(buffer);
    return buffer.ToArray();
  }

  private static void Latency(List<Metric> metrics, string id, List<double> samples)
  {
    samples.Sort();
    double P(double q) => Math.Round(samples[(int)Math.Ceiling(q * samples.Count) - 1], 2);
    Add(metrics, 1, id + "_p50_ms", P(0.50), "< 250", P(0.50) < 250);
    Add(metrics, 1, id + "_p95_ms", P(0.95), "< 250", P(0.95) < 250);
  }

  private static void Ratio(List<Metric> metrics, int pillar, string id, int ok, int total)
  {
    Add(metrics, pillar, id, Math.Round(100.0 * ok / total, 1), "== 100", ok == total);
  }

  private static void Add(List<Metric> metrics, int pillar, string id, double value, string target, bool pass)
  {
    metrics.Add(new Metric(pillar, id, value, target, pass));
  }

  private static void Ensure(bool condition, string message)
  {
    if (!condition)
    {
      throw new InvalidOperationException(message);
    }
  }
}
