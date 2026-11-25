namespace GroupChAIt.Core.Rooms;

public sealed class RoomEventNotifier
{
  private readonly object _gate = new();
  private long _version;
  private TaskCompletionSource _pulse = CreatePulse();

  public event EventHandler? Changed;

  public long Version
  {
    get
    {
      lock (_gate)
      {
        return _version;
      }
    }
  }

  public async Task<bool> WaitForChangeAsync(
    long observedVersion,
    TimeSpan timeout,
    CancellationToken cancellationToken)
  {
    Task pulse;

    lock (_gate)
    {
      if (_version != observedVersion)
      {
        return true;
      }

      pulse = _pulse.Task;
    }

    try
    {
      await pulse.WaitAsync(timeout, cancellationToken);
      return true;
    }
    catch (TimeoutException)
    {
      return false;
    }
  }

  public long Pulse()
  {
    TaskCompletionSource completed;

    lock (_gate)
    {
      _version++;
      completed = _pulse;
      _pulse = CreatePulse();
    }

    completed.TrySetResult();
    Changed?.Invoke(this, EventArgs.Empty);
    return _version;
  }

  private static TaskCompletionSource CreatePulse()
  {
    return new TaskCompletionSource(
      TaskCreationOptions.RunContinuationsAsynchronously);
  }
}
