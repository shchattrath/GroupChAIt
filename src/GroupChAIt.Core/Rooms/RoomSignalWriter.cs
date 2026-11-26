using System.Text.Json;

namespace GroupChAIt.Core.Rooms;

public sealed record RoomSignal(
  long Seq,
  string? AuthorProfileId,
  string Kind,
  IReadOnlyList<string> TargetProfileIds,
  DateTimeOffset UpdatedAt,
  bool RoomPaused = false,
  IReadOnlyList<string>? PausedProfileIds = null,
  bool IsBroadcast = false);

public sealed class RoomSignalWriter(string signalDirectory)
{
  public const string SignalFileName = "room.json";

  private readonly object _gate = new();
  private RoomSignal? _last;
  private bool _pauseKnown;
  private bool _roomPaused;
  private IReadOnlyList<string> _pausedProfileIds = [];

  public string SignalPath { get; } = Path.Combine(signalDirectory, SignalFileName);

  public void Write(RoomSignal signal)
  {
    lock (_gate)
    {
      // Once the app has set pause state it owns those fields; message signals must not reset them.
      if (_pauseKnown)
      {
        signal = signal with
        {
          RoomPaused = _roomPaused,
          PausedProfileIds = _pausedProfileIds
        };
      }

      WriteFile(signal);
    }
  }

  // Updates only the pause fields; seq is unchanged so the doorbell does not treat it as a new message.
  public void UpdatePauseState(
    bool roomPaused,
    IReadOnlyList<string>? pausedProfileIds = null)
  {
    lock (_gate)
    {
      _pauseKnown = true;
      _roomPaused = roomPaused;
      _pausedProfileIds = pausedProfileIds?.Distinct(StringComparer.Ordinal).ToArray() ?? [];
      var baseSignal = _last ?? LoadExisting() ??
        new RoomSignal(0, null, RoomEventKinds.Message, [], DateTimeOffset.UtcNow);
      WriteFile(baseSignal with
      {
        RoomPaused = _roomPaused,
        PausedProfileIds = _pausedProfileIds
      });
    }
  }

  private RoomSignal? LoadExisting()
  {
    try
    {
      return File.Exists(SignalPath)
        ? JsonSerializer.Deserialize<RoomSignal>(
          File.ReadAllText(SignalPath),
          JsonSerializerOptions.Web)
        : null;
    }
    catch (Exception error) when (error is JsonException or IOException)
    {
      return null;
    }
  }

  private void WriteFile(RoomSignal signal)
  {
    _last = signal;
    Directory.CreateDirectory(signalDirectory);
    var tempPath = $"{SignalPath}.{Guid.NewGuid():N}.tmp";
    var json = JsonSerializer.Serialize(signal, JsonSerializerOptions.Web);

    try
    {
      File.WriteAllText(tempPath, json);
      File.Move(tempPath, SignalPath, overwrite: true);
    }
    finally
    {
      if (File.Exists(tempPath))
      {
        File.Delete(tempPath);
      }
    }
  }
}
