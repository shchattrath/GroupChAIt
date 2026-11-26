using GroupChAIt.Core.Connections;
using GroupChAIt.Core.Profiles;
using GroupChAIt.Core.Rooms;
using GroupChAIt.Core.Transport;

namespace GroupChAIt.App;

internal sealed class LocalAppHost : IAsyncDisposable
{
  private readonly SqliteProfileRepository _profiles =
    new(GroupChAItPaths.DatabasePath);
  private readonly SqliteRoomRepository _rooms =
    new(GroupChAItPaths.DatabasePath);
  private readonly RoomSignalWriter _signals =
    new(GroupChAItPaths.SignalDirectory);
  private readonly CancellationTokenSource _stop = new();
  private FileStream? _singleHostLock;
  private Task? _runTask;

  public ProfileConnectionRegistry Connections { get; } = new();
  public RoomEventNotifier RoomChanged { get; } = new();
  public bool IsReady { get; private set; }

  public async Task StartAsync(CancellationToken cancellationToken = default)
  {
    if (!OperatingSystem.IsWindows())
    {
      throw new PlatformNotSupportedException(
        "GroupChAIt's named-pipe host requires Windows.");
    }

    Directory.CreateDirectory(GroupChAItPaths.DataDirectory);
    var lockPath = Path.Combine(
      GroupChAItPaths.DataDirectory,
      "host.lock");

    try
    {
      _singleHostLock = new FileStream(
        lockPath,
        FileMode.OpenOrCreate,
        FileAccess.ReadWrite,
        FileShare.None);
    }
    catch (IOException)
    {
      throw new InvalidOperationException(
        "Another GroupChAIt window already owns the local room host.");
    }

    await _profiles.InitializeAsync(cancellationToken).ConfigureAwait(false);
    await _rooms.InitializeAsync(cancellationToken).ConfigureAwait(false);

    try
    {
      CopilotDoorbellExtensionInstaller.Install();
    }
    catch (Exception error) when (error is IOException or UnauthorizedAccessException)
    {
      Console.Error.WriteLine(error);
    }

    var host = new GroupChAItPipeHost(
      PipeNameProvider.GetCurrentUserName(),
      new ProfileBridgeHandshakeValidator(_profiles, Connections),
      new ProfilePipeCommandHandler(Connections, _rooms, RoomChanged, _signals),
      error => Console.Error.WriteLine(error),
      Connections);
    _runTask = Task.Run(
      () => host.RunAsync(_stop.Token),
      CancellationToken.None);
    IsReady = true;
  }

  public bool RevokeProfile(string profileId)
  {
    var revoked = Connections.Revoke(profileId);
    if (revoked)
    {
      RoomChanged.Pulse();
    }

    return revoked;
  }

  public Task<IReadOnlyList<RoomEvent>> ListRecentAsync(
    int limit = 100,
    CancellationToken cancellationToken = default)
  {
    return _rooms.ListRecentAsync(limit, cancellationToken);
  }

  public async Task<RoomSendResult> SendHumanAsync(
    string kind,
    string body,
    IReadOnlyList<string> targetProfileIds,
    string? replyToEventId = null,
    CancellationToken cancellationToken = default)
  {
    if (!IsReady)
    {
      throw new InvalidOperationException("The local room host is not ready.");
    }

    var joined = Connections.GetJoinedConnections()
      .ToDictionary(item => item.Profile.Id, StringComparer.Ordinal);
    var targets = targetProfileIds
      .Select(targetId =>
        joined.TryGetValue(targetId, out var connection)
          ? new RoomTargetInput(
            connection.Profile.Id,
            connection.Profile.DisplayName,
            connection.Profile.Accent)
          : throw new InvalidOperationException(
            $"Target profile '{targetId}' is not connected."))
      .ToArray();
    var sent = await _rooms.SendAsync(
      new RoomSendInput(
        Guid.NewGuid().ToString("N"),
        "human",
        null,
        "You",
        "#7B68EE",
        null,
        kind,
        body,
        replyToEventId,
        targets),
      cancellationToken);
    RoomChanged.Pulse();
    if (!sent.Duplicate)
    {
      _signals.Write(new RoomSignal(
        sent.Cursor,
        null,
        kind,
        targetProfileIds,
        DateTimeOffset.UtcNow));
    }

    return sent;
  }

  public async ValueTask DisposeAsync()
  {
    _stop.Cancel();
    IsReady = false;

    if (_runTask is not null)
    {
      try
      {
        await _runTask;
      }
      catch (OperationCanceledException)
      {
      }
    }

    _stop.Dispose();

    _singleHostLock?.Dispose();
  }
}
