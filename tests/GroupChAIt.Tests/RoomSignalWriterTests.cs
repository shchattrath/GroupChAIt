using System.Text.Json;
using GroupChAIt.Core.Rooms;

namespace GroupChAIt.Tests;

public sealed class RoomSignalWriterTests
{
  [Fact]
  public void Write_atomically_persists_bodyless_signal_without_temp_files()
  {
    var directory = Path.Combine(
      Path.GetTempPath(),
      "GroupChAIt.SignalTests",
      Guid.NewGuid().ToString("N"));

    try
    {
      var writer = new RoomSignalWriter(directory);
      var timestamp = DateTimeOffset.UtcNow;

      writer.Write(new RoomSignal(
        7,
        "author-1",
        RoomEventKinds.Ping,
        ["target-a", "target-b"],
        timestamp));

      Assert.True(File.Exists(writer.SignalPath));
      Assert.Empty(Directory.GetFiles(directory, "*.tmp"));

      using var doc = JsonDocument.Parse(File.ReadAllText(writer.SignalPath));
      var root = doc.RootElement;
      Assert.Equal(7L, root.GetProperty("seq").GetInt64());
      Assert.Equal("author-1", root.GetProperty("authorProfileId").GetString());
      Assert.Equal("ping", root.GetProperty("kind").GetString());
      Assert.Equal(2, root.GetProperty("targetProfileIds").GetArrayLength());
      Assert.False(root.TryGetProperty("body", out _));
      Assert.False(root.TryGetProperty("token", out _));
    }
    finally
    {
      if (Directory.Exists(directory))
      {
        Directory.Delete(directory, true);
      }
    }
  }
}
