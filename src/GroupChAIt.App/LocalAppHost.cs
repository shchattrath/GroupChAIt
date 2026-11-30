using GroupChAIt.Core.Acp;
using GroupChAIt.Core.Connections;
using GroupChAIt.Core.Media;
using GroupChAIt.Core.Profiles;
using GroupChAIt.Core.Rooms;
using GroupChAIt.Core.Transport;
using GroupChAIt.Core.Web;

namespace GroupChAIt.App;

/// <summary>
/// Composition root for the desktop app: owns store, pipe host, ACP and web server lifetimes.
/// A <c>host.lock</c> file held open enforces a single host instance per data directory.
/// </summary>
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
  private LocalWebApiServer? _webServer;
  private AcpSessionManager? _acp;
  private RoomWakeCoordinator? _wake;

  public ProfileConnectionRegistry Connections { get; } = new();
  public RoomEventNotifier RoomChanged { get; } = new();
  public bool IsReady { get; private set; }
  public string? WebUiUrl { get; private set; }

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

    try
    {
      await StartCoreAsync(cancellationToken).ConfigureAwait(false);
    }
    catch
    {
      _singleHostLock.Dispose();
      _singleHostLock = null;
      throw;
    }
  }

  private async Task StartCoreAsync(CancellationToken cancellationToken)
  {
    await _profiles.InitializeAsync(cancellationToken).ConfigureAwait(false);
    var seededLead = await _profiles.EnsureLeadProfileAsync(cancellationToken).ConfigureAwait(false);
    await _rooms.InitializeAsync(cancellationToken).ConfigureAwait(false);
    _signals.ReconcileWithHead(await _rooms.GetHeadCursorAsync(cancellationToken).ConfigureAwait(false));

    try
    {
      CopilotDoorbellExtensionInstaller.Install();
    }
    catch (Exception error) when (error is IOException or UnauthorizedAccessException)
    {
      Console.Error.WriteLine(error);
    }

    var mediaSearch = MediaSearchRegistry.CreateDefault();
    var pipeName = PipeNameProvider.GetCurrentUserName();
    var host = new GroupChAItPipeHost(
      pipeName,
      new ProfileBridgeHandshakeValidator(_profiles, Connections),
      new ProfilePipeCommandHandler(Connections, _rooms, RoomChanged, _signals, mediaSearch, _profiles),
      error => Console.Error.WriteLine(error),
      Connections);
    _signals.UpdatePauseState(false);
    _runTask = Task.Run(
      () => host.RunAsync(_stop.Token),
      CancellationToken.None);

    var configWriter = new CopilotConnectionConfigWriter(GroupChAItPaths.ConfigDirectory);
    var mcpServers = new McpServerManager(
      Path.Combine(GroupChAItPaths.DataDirectory, "mcp-servers.json"),
      configWriter);
    if (seededLead is not null)
    {
      await configWriter.WriteAsync(
        seededLead.Profile.Id,
        GroupChAItPaths.McpBridgePath,
        seededLead.RawToken,
        cancellationToken).ConfigureAwait(false);
    }
    foreach (var profile in await _profiles.ListAsync(cancellationToken).ConfigureAwait(false))
    {
      await mcpServers.SyncProfileAsync(profile.Id, cancellationToken).ConfigureAwait(false);
    }
    _acp = new AcpSessionManager(_profiles, configWriter);
    _wake = new RoomWakeCoordinator(_signals, Connections, _acp);
    _webServer = new LocalWebApiServer(new LocalWebApiOptions(
      Path.Combine(AppContext.BaseDirectory, "wwwroot"),
      _profiles,
      _rooms,
      Connections,
      RoomChanged,
      _signals,
      configWriter,
      GroupChAItPaths.McpBridgePath,
      pipeName,
      GroupChAItPaths.DatabasePath,
      CopilotDoorbellExtensionInstaller.GetExtensionPath(),
      Acp: _acp,
      MediaSearch: mediaSearch,
      McpServers: mcpServers));
    _webServer.Start();
    WebUiUrl = _webServer.BaseUrl;
    IsReady = true;
  }

  public async ValueTask DisposeAsync()
  {
    _stop.Cancel();
    IsReady = false;
    _wake?.Dispose();

    if (_acp is not null)
    {
      await _acp.DisposeAsync();
    }

    if (_webServer is not null)
    {
      await _webServer.DisposeAsync();
    }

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
