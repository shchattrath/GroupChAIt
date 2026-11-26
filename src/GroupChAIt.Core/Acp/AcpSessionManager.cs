using System.Diagnostics;
using System.Text;
using System.Threading.Channels;
using GroupChAIt.Core.Connections;
using GroupChAIt.Core.Profiles;

namespace GroupChAIt.Core.Acp;

public enum AcpErrorKind
{
  Conflict,
  NotFound
}

public sealed class AcpSessionException(string message, AcpErrorKind kind = AcpErrorKind.Conflict)
  : Exception(message)
{
  public AcpErrorKind Kind { get; } = kind;
}

// Owns at most one `copilot --acp --stdio` child process per profile.
public sealed class AcpSessionManager(
  IProfileRepository profiles,
  CopilotConnectionConfigWriter configWriter,
  string? copilotPath = null) : IAsyncDisposable
{
  public const int MaxPromptBytes = 16 * 1024;
  public const int MaxMessages = 200;
  private const int MaxMessageChars = 100_000;
  private const int MaxQueuedPrompts = 20;
  private const int MaxStderrChars = 2000;
  private static readonly TimeSpan ChangeThrottle = TimeSpan.FromMilliseconds(100);
  private static readonly TimeSpan StartTimeout = TimeSpan.FromSeconds(60);
  private static readonly TimeSpan ExitGrace = TimeSpan.FromSeconds(2);

  private readonly object _gate = new();
  private readonly Dictionary<string, AcpSession> _sessions = new(StringComparer.Ordinal);
  private readonly object _throttleGate = new();
  private DateTime _lastChange = DateTime.MinValue;
  private bool _changePending;
  private volatile bool _disposed;

  public event EventHandler? Changed;

  public static bool IsValidCwd(string? cwd)
  {
    return !string.IsNullOrWhiteSpace(cwd) &&
      cwd.IndexOf('\0') < 0 &&
      Path.IsPathFullyQualified(cwd) &&
      !cwd.StartsWith(@"\\", StringComparison.Ordinal) &&
      Directory.Exists(cwd);
  }

  public async Task<AcpSessionSnapshot> StartAsync(
    string profileId,
    string cwd,
    bool allowGroupChaitTool,
    CancellationToken cancellationToken = default)
  {
    ObjectDisposedException.ThrowIf(_disposed, this);
    if (!IsValidCwd(cwd))
    {
      throw new ArgumentException("cwd must be an existing local directory.");
    }

    var configPath = configWriter.GetPath(profileId);
    if (!(await profiles.ListAsync(cancellationToken).ConfigureAwait(false))
      .Any(profile => profile.Id == profileId))
    {
      throw new AcpSessionException("Profile not found.", AcpErrorKind.NotFound);
    }

    if (!File.Exists(configPath))
    {
      throw new AcpSessionException(
        "The MCP config for this profile is missing. Regenerate the connection config and try again.");
    }

    var executable = copilotPath ?? ResolveCopilot() ??
      throw new AcpSessionException("The copilot CLI was not found on PATH.");
    var session = new AcpSession(profileId, Path.GetFullPath(cwd));
    lock (_gate)
    {
      if (_sessions.TryGetValue(profileId, out var existing) &&
        existing.Status is "starting" or "ready")
      {
        throw new AcpSessionException("An ACP session is already running for this profile.");
      }

      _sessions[profileId] = session;
    }

    RaiseChanged();
    try
    {
      using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
      timeout.CancelAfter(StartTimeout);
      await LaunchAsync(session, executable, configPath, allowGroupChaitTool, timeout.Token)
        .ConfigureAwait(false);
    }
    catch (Exception error) when (error is not OutOfMemoryException)
    {
      string stderr;
      lock (session)
      {
        stderr = session.StderrTail.ToString().Trim();
      }

      await TerminateAsync(session).ConfigureAwait(false);
      lock (session)
      {
        session.Status = "error";
        session.Error = $"Failed to start Copilot ACP: {error.Message}" +
          (stderr.Length > 0 ? $" ({stderr})" : "");
        session.UpdatedAt = DateTimeOffset.UtcNow;
      }

      RaiseChanged();
      throw new AcpSessionException(session.Error!);
    }

    lock (session)
    {
      session.Status = "ready";
      session.UpdatedAt = DateTimeOffset.UtcNow;
    }

    session.PromptLoop = Task.Run(() => RunPromptsAsync(session));
    session.Prompts.Writer.TryWrite(
      $"Call the groupchait MCP tool with input '/join' and cwd '{session.Cwd}', " +
      "then follow the returned personality instructions. Do not spawn subagents.");
    RaiseChanged();
    return BuildSnapshot(session);
  }

  public Task<AcpSessionSnapshot> SendPromptAsync(string profileId, string text)
  {
    if (string.IsNullOrWhiteSpace(text))
    {
      throw new ArgumentException("Prompt text is required.");
    }

    if (Encoding.UTF8.GetByteCount(text) > MaxPromptBytes)
    {
      throw new ArgumentException($"Prompt is too large (max {MaxPromptBytes} bytes).");
    }

    var session = RequireRunning(profileId);
    if (!session.Prompts.Writer.TryWrite(text))
    {
      throw new AcpSessionException("Too many prompts are queued for this session.");
    }

    AddMessage(session, "user", text);
    RaiseChanged();
    return Task.FromResult(BuildSnapshot(session));
  }

  public Task<AcpSessionSnapshot> ResolvePermissionAsync(
    string profileId,
    string requestId,
    string? optionId)
  {
    var session = Find(profileId) ??
      throw new AcpSessionException("No ACP session for this profile.", AcpErrorKind.NotFound);
    PendingPermission pending;
    lock (session)
    {
      if (!session.Permissions.TryGetValue(requestId, out pending!))
      {
        throw new AcpSessionException("Permission request not found.", AcpErrorKind.NotFound);
      }

      if (optionId is not null &&
        !pending.Info.Options.Any(option => option.OptionId == optionId))
      {
        throw new ArgumentException("optionId is not one of the offered options.");
      }

      session.Permissions.Remove(requestId);
      session.UpdatedAt = DateTimeOffset.UtcNow;
    }

    pending.Completion.TrySetResult(optionId);
    RaiseChanged();
    return Task.FromResult(BuildSnapshot(session));
  }

  public async Task<AcpSessionSnapshot> CancelTurnAsync(string profileId)
  {
    var session = RequireRunning(profileId);
    CancelPermissions(session);
    try
    {
      await session.Client!.CancelAsync(session.SessionId!).ConfigureAwait(false);
    }
    catch (Exception error) when (error is IOException or ObjectDisposedException)
    {
    }

    RaiseChanged();
    return BuildSnapshot(session);
  }

  public async Task<AcpSessionSnapshot> StopAsync(string profileId)
  {
    var session = Find(profileId);
    if (session is null)
    {
      return StoppedSnapshot(profileId);
    }

    await TerminateAsync(session).ConfigureAwait(false);
    lock (session)
    {
      session.Status = "stopped";
      session.UpdatedAt = DateTimeOffset.UtcNow;
    }

    RaiseChanged();
    return BuildSnapshot(session);
  }

  public IReadOnlyList<AcpSessionSummary> ListSummaries()
  {
    AcpSession[] all;
    lock (_gate)
    {
      all = [.. _sessions.Values];
    }

    return all
      .OrderBy(session => session.ProfileId, StringComparer.Ordinal)
      .Select(session =>
      {
        lock (session)
        {
          return new AcpSessionSummary(
            session.ProfileId,
            session.Status,
            session.Cwd,
            session.IsWorking,
            session.Permissions.Count,
            session.UpdatedAt);
        }
      })
      .ToArray();
  }

  public AcpSessionSnapshot GetSnapshot(string profileId)
  {
    var session = Find(profileId);
    return session is null ? StoppedSnapshot(profileId) : BuildSnapshot(session);
  }

  public async ValueTask DisposeAsync()
  {
    if (_disposed)
    {
      return;
    }

    _disposed = true;
    AcpSession[] all;
    lock (_gate)
    {
      all = [.. _sessions.Values];
    }

    await Task.WhenAll(all.Select(TerminateAsync)).ConfigureAwait(false);
  }

  private async Task LaunchAsync(
    AcpSession session,
    string executable,
    string configPath,
    bool allowGroupChaitTool,
    CancellationToken ct)
  {
    var info = new ProcessStartInfo(executable)
    {
      RedirectStandardInput = true,
      RedirectStandardOutput = true,
      RedirectStandardError = true,
      UseShellExecute = false,
      CreateNoWindow = true,
      WorkingDirectory = session.Cwd,
      StandardInputEncoding = new UTF8Encoding(false),
      StandardOutputEncoding = Encoding.UTF8,
      StandardErrorEncoding = Encoding.UTF8
    };
    foreach (var arg in new[] { "--acp", "--stdio", "--additional-mcp-config", "@" + configPath })
    {
      info.ArgumentList.Add(arg);
    }

    if (allowGroupChaitTool)
    {
      info.ArgumentList.Add("--allow-tool");
      info.ArgumentList.Add("groupchait");
    }

    Process process;
    try
    {
      process = Process.Start(info) ??
        throw new InvalidOperationException("The copilot process did not start.");
    }
    catch (System.ComponentModel.Win32Exception error)
    {
      throw new InvalidOperationException($"Could not launch copilot: {error.Message}", error);
    }

    session.Process = process;
    process.ErrorDataReceived += (_, args) =>
    {
      if (args.Data is null)
      {
        return;
      }

      lock (session)
      {
        session.StderrTail.AppendLine(args.Data);
        if (session.StderrTail.Length > MaxStderrChars)
        {
          session.StderrTail.Remove(0, session.StderrTail.Length - MaxStderrChars);
        }
      }
    };
    process.BeginErrorReadLine();

    var client = new AcpClient(process.StandardOutput, process.StandardInput)
    {
      MessageChunk = text => OnChunk(session, text),
      ToolCall = tool => OnTool(session, tool),
      SessionEvent = type => OnSessionEvent(session, type),
      PermissionRequested = (request, token) => OnPermissionAsync(session, request, token),
      Closed = _ => OnClosed(session)
    };
    session.Client = client;
    client.Start();
    await client.InitializeAsync(cancellationToken: ct).ConfigureAwait(false);
    session.SessionId = await client.NewSessionAsync(session.Cwd, ct).ConfigureAwait(false);
  }

  private async Task RunPromptsAsync(AcpSession session)
  {
    var ct = session.Stop.Token;
    try
    {
      await foreach (var text in session.Prompts.Reader.ReadAllAsync(ct).ConfigureAwait(false))
      {
        lock (session)
        {
          session.PromptActive = true;
          session.CurrentAssistantId = null;
        }

        RaiseChanged();
        try
        {
          await session.Client!.PromptAsync(session.SessionId!, text, ct).ConfigureAwait(false);
        }
        catch (AcpRpcException error)
        {
          AddMessage(session, "system", $"Error: {error.Message}");
        }
        finally
        {
          lock (session)
          {
            session.PromptActive = false;
            session.EventWorking = false;
            session.CurrentAssistantId = null;
            session.UpdatedAt = DateTimeOffset.UtcNow;
          }

          RaiseChanged();
        }
      }
    }
    catch (Exception error) when (
      error is OperationCanceledException or IOException or ObjectDisposedException)
    {
    }
  }

  private void OnChunk(AcpSession session, string text)
  {
    lock (session)
    {
      var index = session.CurrentAssistantId is null
        ? -1
        : session.Messages.FindIndex(message => message.Id == session.CurrentAssistantId);
      if (index >= 0)
      {
        var current = session.Messages[index];
        if (current.Text.Length < MaxMessageChars)
        {
          session.Messages[index] = current with { Text = current.Text + text };
        }
      }
      else
      {
        session.CurrentAssistantId = AppendMessage(session, "assistant", text);
      }

      session.UpdatedAt = DateTimeOffset.UtcNow;
    }

    RaiseThrottled();
  }

  private void OnTool(AcpSession session, AcpToolCallUpdate tool)
  {
    lock (session)
    {
      session.CurrentAssistantId = null;
      var previous = session.Tools.GetValueOrDefault(tool.ToolCallId);
      var title = tool.Title ?? previous.Title ?? "Tool call";
      var text = string.IsNullOrEmpty(tool.Status) ? title : $"{title} [{tool.Status}]";
      var index = previous.MessageId is null
        ? -1
        : session.Messages.FindIndex(message => message.Id == previous.MessageId);
      if (index >= 0)
      {
        session.Messages[index] = session.Messages[index] with { Text = text };
        session.Tools[tool.ToolCallId] = (previous.MessageId!, title);
      }
      else
      {
        session.Tools[tool.ToolCallId] = (AppendMessage(session, "tool", text), title);
      }

      session.UpdatedAt = DateTimeOffset.UtcNow;
    }

    RaiseThrottled();
  }

  private void OnSessionEvent(AcpSession session, string type)
  {
    lock (session)
    {
      switch (type)
      {
        case "assistant.turn_start":
          session.EventWorking = true;
          break;
        case "assistant.idle":
        case "session.idle":
          session.EventWorking = false;
          break;
        default:
          return;
      }

      session.UpdatedAt = DateTimeOffset.UtcNow;
    }

    RaiseChanged();
  }

  private async Task<string?> OnPermissionAsync(
    AcpSession session,
    AcpPermissionRequest request,
    CancellationToken ct)
  {
    var pending = new PendingPermission(
      new AcpPendingPermission(
        request.RequestId,
        request.ToolCallId,
        request.Title,
        request.Detail,
        request.Options,
        DateTimeOffset.UtcNow),
      new TaskCompletionSource<string?>(TaskCreationOptions.RunContinuationsAsynchronously));
    lock (session)
    {
      session.Permissions[request.RequestId] = pending;
      session.UpdatedAt = DateTimeOffset.UtcNow;
    }

    RaiseChanged();
    using var registration = ct.Register(() => pending.Completion.TrySetResult(null));
    try
    {
      return await pending.Completion.Task.ConfigureAwait(false);
    }
    finally
    {
      lock (session)
      {
        session.Permissions.Remove(request.RequestId);
      }

      RaiseChanged();
    }
  }

  private void OnClosed(AcpSession session)
  {
    lock (session)
    {
      if (session.Status is "stopped" or "error" or "starting")
      {
        return;
      }

      var tail = session.StderrTail.ToString().Trim();
      session.Status = "stopped";
      session.Error = tail.Length > 0
        ? $"Copilot ACP process exited. {tail}"
        : "Copilot ACP process exited.";
      session.PromptActive = false;
      session.EventWorking = false;
      session.UpdatedAt = DateTimeOffset.UtcNow;
    }

    CancelPermissions(session);
    session.Prompts.Writer.TryComplete();
    session.Stop.Cancel();
    RaiseChanged();
  }

  private static void CancelPermissions(AcpSession session)
  {
    PendingPermission[] all;
    lock (session)
    {
      all = [.. session.Permissions.Values];
      session.Permissions.Clear();
    }

    foreach (var pending in all)
    {
      pending.Completion.TrySetResult(null);
    }
  }

  private static async Task TerminateAsync(AcpSession session)
  {
    session.Prompts.Writer.TryComplete();
    try
    {
      session.Stop.Cancel();
    }
    catch (ObjectDisposedException)
    {
    }

    CancelPermissions(session);
    lock (session)
    {
      if (session.Status is "ready" or "starting")
      {
        session.Status = "stopped";
      }

      session.PromptActive = false;
      session.EventWorking = false;
    }

    var client = session.Client;
    if (client is not null)
    {
      await client.DisposeAsync().ConfigureAwait(false);
    }

    var process = session.Process;
    if (process is not null)
    {
      try
      {
        if (!process.HasExited)
        {
          using var grace = new CancellationTokenSource(ExitGrace);
          try
          {
            await process.WaitForExitAsync(grace.Token).ConfigureAwait(false);
          }
          catch (OperationCanceledException)
          {
            process.Kill(entireProcessTree: true);
            await process.WaitForExitAsync().WaitAsync(ExitGrace).ConfigureAwait(false);
          }
        }
      }
      catch (Exception error) when (
        error is InvalidOperationException or TimeoutException or System.ComponentModel.Win32Exception)
      {
      }
      finally
      {
        process.Dispose();
        session.Process = null;
      }
    }

    if (session.PromptLoop is { } loop)
    {
      try
      {
        await loop.WaitAsync(ExitGrace).ConfigureAwait(false);
      }
      catch (Exception error) when (error is TimeoutException or OperationCanceledException)
      {
      }
    }
  }

  private AcpSession RequireRunning(string profileId)
  {
    var session = Find(profileId);
    if (session is null)
    {
      throw new AcpSessionException("No ACP session is running for this profile.");
    }

    lock (session)
    {
      if (session.Status != "ready" || session.Client is null || session.SessionId is null)
      {
        throw new AcpSessionException("The ACP session for this profile is not running.");
      }
    }

    return session;
  }

  private AcpSession? Find(string profileId)
  {
    lock (_gate)
    {
      return _sessions.GetValueOrDefault(profileId);
    }
  }

  private static string AppendMessage(AcpSession session, string role, string text)
  {
    var id = Guid.NewGuid().ToString("N");
    session.Messages.Add(new AcpChatMessage(
      id,
      role,
      text.Length > MaxMessageChars ? text[..MaxMessageChars] : text,
      DateTimeOffset.UtcNow));
    if (session.Messages.Count > MaxMessages)
    {
      session.Messages.RemoveRange(0, session.Messages.Count - MaxMessages);
    }

    return id;
  }

  private static void AddMessage(AcpSession session, string role, string text)
  {
    lock (session)
    {
      session.CurrentAssistantId = null;
      AppendMessage(session, role, text);
      session.UpdatedAt = DateTimeOffset.UtcNow;
    }
  }

  private static AcpSessionSnapshot BuildSnapshot(AcpSession session)
  {
    lock (session)
    {
      return new AcpSessionSnapshot(
        session.ProfileId,
        session.Status,
        session.Cwd,
        session.SessionId,
        session.IsWorking,
        session.Error,
        [.. session.Messages],
        [.. session.Permissions.Values.Select(pending => pending.Info)],
        session.StartedAt,
        session.UpdatedAt);
    }
  }

  private static AcpSessionSnapshot StoppedSnapshot(string profileId)
  {
    return new AcpSessionSnapshot(
      profileId,
      "stopped",
      null,
      null,
      false,
      null,
      [],
      [],
      null,
      DateTimeOffset.UtcNow);
  }

  private void RaiseChanged()
  {
    if (_disposed)
    {
      return;
    }

    lock (_throttleGate)
    {
      _lastChange = DateTime.UtcNow;
    }

    Changed?.Invoke(this, EventArgs.Empty);
  }

  // Coalesces streaming bursts to one event per throttle window (trailing edge included).
  private void RaiseThrottled()
  {
    TimeSpan wait;
    lock (_throttleGate)
    {
      if (_changePending)
      {
        return;
      }

      wait = ChangeThrottle - (DateTime.UtcNow - _lastChange);
      if (wait <= TimeSpan.Zero)
      {
        _lastChange = DateTime.UtcNow;
        wait = TimeSpan.Zero;
      }
      else
      {
        _changePending = true;
      }
    }

    if (wait == TimeSpan.Zero)
    {
      if (!_disposed)
      {
        Changed?.Invoke(this, EventArgs.Empty);
      }

      return;
    }

    _ = Task.Delay(wait).ContinueWith(
      _ =>
      {
        lock (_throttleGate)
        {
          _changePending = false;
        }

        RaiseChanged();
      },
      TaskScheduler.Default);
  }

  private static string? ResolveCopilot()
  {
    var directories = (Environment.GetEnvironmentVariable("PATH") ?? "")
      .Split(Path.PathSeparator, StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
    foreach (var name in new[] { "copilot.exe", "copilot.cmd", "copilot.bat", "copilot" })
    {
      foreach (var directory in directories)
      {
        try
        {
          var candidate = Path.Combine(directory, name);
          if (File.Exists(candidate))
          {
            return candidate;
          }
        }
        catch (ArgumentException)
        {
        }
      }
    }

    return null;
  }

  private sealed record PendingPermission(
    AcpPendingPermission Info,
    TaskCompletionSource<string?> Completion);

  private sealed class AcpSession(string profileId, string cwd)
  {
    public string ProfileId { get; } = profileId;
    public string Cwd { get; } = cwd;
    public string Status { get; set; } = "starting";
    public string? Error { get; set; }
    public string? SessionId { get; set; }
    public bool PromptActive { get; set; }
    public bool EventWorking { get; set; }
    public bool IsWorking => PromptActive || EventWorking;
    public DateTimeOffset StartedAt { get; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
    public List<AcpChatMessage> Messages { get; } = [];
    public Dictionary<string, PendingPermission> Permissions { get; } = new(StringComparer.Ordinal);
    public Dictionary<string, (string MessageId, string Title)> Tools { get; } = new(StringComparer.Ordinal);
    public string? CurrentAssistantId { get; set; }
    public StringBuilder StderrTail { get; } = new();
    public Process? Process { get; set; }
    public AcpClient? Client { get; set; }
    public Task? PromptLoop { get; set; }
    public CancellationTokenSource Stop { get; } = new();

    public Channel<string> Prompts { get; } = Channel.CreateBounded<string>(
      new BoundedChannelOptions(MaxQueuedPrompts)
      {
        SingleReader = true,
        FullMode = BoundedChannelFullMode.Wait
      });
  }
}
