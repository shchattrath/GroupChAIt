using GroupChAIt.Core.Profiles;
using GroupChAIt.Core.Transport;

namespace GroupChAIt.App;

internal sealed class LocalAppHost : IAsyncDisposable
{
  private readonly SqliteProfileRepository _profiles =
    new(GroupChAItPaths.DatabasePath);
  private readonly CancellationTokenSource _stop = new();
  private readonly Mutex _singleHostMutex =
    new(false, $"GroupChAIt-{PipeNameProvider.GetCurrentUserName()}");
  private Task? _runTask;
  private bool _ownsMutex;

  public ProfileConnectionRegistry Connections { get; } = new();

  public async Task StartAsync(CancellationToken cancellationToken = default)
  {
    if (!OperatingSystem.IsWindows())
    {
      throw new PlatformNotSupportedException(
        "GroupChAIt's named-pipe host requires Windows.");
    }

    await _profiles.InitializeAsync(cancellationToken);
    _ownsMutex = _singleHostMutex.WaitOne(0);

    if (!_ownsMutex)
    {
      throw new InvalidOperationException(
        "Another GroupChAIt window already owns the local room host.");
    }

    var host = new GroupChAItPipeHost(
      PipeNameProvider.GetCurrentUserName(),
      new ProfileBridgeHandshakeValidator(_profiles, Connections),
      new ProfilePipeCommandHandler(Connections),
      error => Console.Error.WriteLine(error),
      Connections);
    _runTask = host.RunAsync(_stop.Token);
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

    if (_ownsMutex)
    {
      _singleHostMutex.ReleaseMutex();
      _ownsMutex = false;
    }

    _singleHostMutex.Dispose();
  }
}
