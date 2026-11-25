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
  private readonly CancellationTokenSource _stop = new();
  private FileStream? _singleHostLock;
  private Task? _runTask;

  public ProfileConnectionRegistry Connections { get; } = new();
  public RoomEventNotifier RoomChanged { get; } = new();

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

    var host = new GroupChAItPipeHost(
      PipeNameProvider.GetCurrentUserName(),
      new ProfileBridgeHandshakeValidator(_profiles, Connections),
      new ProfilePipeCommandHandler(Connections, _rooms, RoomChanged),
      error => Console.Error.WriteLine(error),
      Connections);
    _runTask = Task.Run(
      () => host.RunAsync(_stop.Token),
      CancellationToken.None);
  }

  public bool RevokeProfile(string profileId)
  {
    return Connections.Revoke(profileId);
  }

  public async ValueTask DisposeAsync()
  {
    _stop.Cancel();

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
