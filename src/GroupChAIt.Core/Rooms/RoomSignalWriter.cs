using System.Text.Json;

namespace GroupChAIt.Core.Rooms;

public sealed record RoomSignal(
  long Seq,
  string? AuthorProfileId,
  string Kind,
  IReadOnlyList<string> TargetProfileIds,
  DateTimeOffset UpdatedAt);

public sealed class RoomSignalWriter(string signalDirectory)
{
  public const string SignalFileName = "room.json";

  public string SignalPath { get; } = Path.Combine(signalDirectory, SignalFileName);

  public void Write(RoomSignal signal)
  {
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
