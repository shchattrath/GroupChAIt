using GroupChAIt.Core.Rooms;

namespace GroupChAIt.Tests;

public sealed class SqliteRoomRepositoryTests
{
  [Fact]
  public async Task Send_persists_event_and_targets_atomically()
  {
    await using var scope = await RoomTestScope.CreateAsync();

    var sent = await scope.Repository.SendAsync(
      Message(
        clientMessageId: "message-1",
        targets: [Target("profile-a"), Target("profile-b")]));

    var read = await scope.Repository.ReadAsync(
      null,
      0,
      50);

    var roomEvent = Assert.Single(read.Events);
    Assert.Equal(sent.EventId, roomEvent.EventId);
    Assert.Equal(sent.Cursor, roomEvent.Cursor);
    Assert.Equal(2, roomEvent.Targets.Count);
    Assert.All(
      roomEvent.Targets,
      target => Assert.Null(target.AcknowledgedAt));
  }

  [Fact]
  public async Task Retrying_same_send_returns_original_event()
  {
    await using var scope = await RoomTestScope.CreateAsync();
    var input = Message(
      clientMessageId: "message-1",
      targets: [Target("profile-a")]);

    var first = await scope.Repository.SendAsync(input);
    var second = await scope.Repository.SendAsync(input);

    Assert.True(second.Duplicate);
    Assert.Equal(first.EventId, second.EventId);
    Assert.Equal(first.Cursor, second.Cursor);
    Assert.Single(
      (await scope.Repository.ReadAsync(null, 0, 50)).Events);
  }

  [Fact]
  public async Task Retrying_same_key_with_different_content_fails()
  {
    await using var scope = await RoomTestScope.CreateAsync();
    var input = Message(
      clientMessageId: "message-1",
      targets: [Target("profile-a")]);
    await scope.Repository.SendAsync(input);

    await Assert.ThrowsAsync<RoomIdempotencyConflictException>(() =>
      scope.Repository.SendAsync(input with { Body = "different" }));
  }

  [Fact]
  public async Task Read_separates_new_events_and_pending_targets()
  {
    await using var scope = await RoomTestScope.CreateAsync();
    var first = await scope.Repository.SendAsync(
      Message(
        clientMessageId: "message-1",
        targets: [Target("profile-a")]));
    var second = await scope.Repository.SendAsync(
      Message(
        clientMessageId: "message-2",
        targets: [Target("profile-b")]));

    var read = await scope.Repository.ReadAsync(
      "profile-a",
      first.Cursor,
      50);

    Assert.Equal(second.EventId, Assert.Single(read.Events).EventId);
    var pending = Assert.Single(read.Pending);
    Assert.Equal(first.EventId, pending.EventId);
    Assert.NotNull(
      pending.Targets.Single(target => target.ProfileId == "profile-a")
        .DeliveredAt);
  }

  [Fact]
  public async Task Cursor_is_stable_and_never_resets_on_empty_read()
  {
    await using var scope = await RoomTestScope.CreateAsync();
    var sent = await scope.Repository.SendAsync(
      Message(
        clientMessageId: "message-1",
        targets: []));

    var read = await scope.Repository.ReadAsync(
      null,
      sent.Cursor,
      50);

    Assert.Empty(read.Events);
    Assert.Equal(sent.Cursor, read.NextCursor);
  }

  [Fact]
  public async Task Only_a_target_can_acknowledge_and_duplicate_ack_is_stable()
  {
    await using var scope = await RoomTestScope.CreateAsync();
    var sent = await scope.Repository.SendAsync(
      Message(
        clientMessageId: "message-1",
        targets: [Target("profile-a")]));

    await Assert.ThrowsAsync<RoomNotTargetException>(() =>
      scope.Repository.AcknowledgeAsync(
        sent.EventId,
        "profile-b",
        null));

    var first = await scope.Repository.AcknowledgeAsync(
      sent.EventId,
      "profile-a",
      "handled");
    var second = await scope.Repository.AcknowledgeAsync(
      sent.EventId,
      "profile-a",
      "ignored");

    Assert.False(first.Duplicate);
    Assert.True(second.Duplicate);
    Assert.Equal(first.AcknowledgedAt, second.AcknowledgedAt);
    Assert.Empty(
      (await scope.Repository.ReadAsync("profile-a", 0, 50)).Pending);
  }

  [Fact]
  public async Task Unknown_event_ack_has_an_explicit_error()
  {
    await using var scope = await RoomTestScope.CreateAsync();

    await Assert.ThrowsAsync<RoomUnknownEventException>(() =>
      scope.Repository.AcknowledgeAsync(
        "missing-event",
        "profile-a",
        null));
  }

  [Fact]
  public async Task Ping_requires_at_least_one_target()
  {
    await using var scope = await RoomTestScope.CreateAsync();

    await Assert.ThrowsAsync<ArgumentException>(() =>
      scope.Repository.SendAsync(
        Message(
          clientMessageId: "ping-1",
          targets: [],
          kind: RoomEventKinds.Ping)));
  }

  [Fact]
  public async Task Notifier_releases_waiters_immediately_after_send()
  {
    await using var scope = await RoomTestScope.CreateAsync();
    var observed = scope.Notifier.Version;
    var waiting = scope.Notifier.WaitForChangeAsync(
      observed,
      TimeSpan.FromSeconds(2),
      CancellationToken.None);

    var startedAt = DateTimeOffset.UtcNow;
    await scope.Repository.SendAsync(
      Message(
        clientMessageId: "message-1",
        targets: [Target("profile-a")]));
    scope.Notifier.Pulse();

    Assert.True(await waiting);
    Assert.True(
      DateTimeOffset.UtcNow - startedAt < TimeSpan.FromSeconds(1));
  }

  private static RoomSendInput Message(
    string clientMessageId,
    IReadOnlyList<RoomTargetInput> targets,
    string kind = RoomEventKinds.Message)
  {
    return new RoomSendInput(
      clientMessageId,
      "agent",
      "author-profile",
      "Architect",
      "#29C7D8",
      @"C:\src\example",
      kind,
      "Room message",
      null,
      targets);
  }

  private static RoomTargetInput Target(string profileId)
  {
    return new RoomTargetInput(profileId, profileId, "#8A72FF");
  }

  private sealed class RoomTestScope : IAsyncDisposable
  {
    private RoomTestScope(
      string directory,
      SqliteRoomRepository repository)
    {
      Directory = directory;
      Repository = repository;
    }

    public string Directory { get; }
    public SqliteRoomRepository Repository { get; }
    public RoomEventNotifier Notifier { get; } = new();

    public static async Task<RoomTestScope> CreateAsync()
    {
      var directory = Path.Combine(
        Path.GetTempPath(),
        "GroupChAIt.RoomTests",
        Guid.NewGuid().ToString("N"));
      var repository = new SqliteRoomRepository(
        Path.Combine(directory, "room.db"));
      await repository.InitializeAsync();
      return new RoomTestScope(directory, repository);
    }

    public ValueTask DisposeAsync()
    {
      System.IO.Directory.Delete(Directory, true);
      return ValueTask.CompletedTask;
    }
  }
}
