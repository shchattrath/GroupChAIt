using System.Text.Json;
using GroupChAIt.Core.Connections;

namespace GroupChAIt.Tests;

public sealed class CopilotConnectionConfigWriterTests
{
  [Fact]
  public async Task Config_contains_only_the_copilot_room_bridge_settings()
  {
    var directory = CreateTempDirectory();
    try
    {
      var writer = new CopilotConnectionConfigWriter(directory);
      var profileId = Guid.NewGuid().ToString("N");

      var result = await writer.WriteAsync(
        profileId,
        @"C:\GroupChAIt\GroupChAIt.McpBridge.exe",
        "runtime-secret");
      using var document = JsonDocument.Parse(
        await File.ReadAllTextAsync(result.ConfigPath));
      var server = document.RootElement
        .GetProperty("mcpServers")
        .GetProperty("groupchait");

      Assert.Equal(
        @"C:\GroupChAIt\GroupChAIt.McpBridge.exe",
        server.GetProperty("command").GetString());
      Assert.Equal(
        "copilot-cli",
        server.GetProperty("env").GetProperty("GROUPCHAIT_CLI_KIND").GetString());
      Assert.Equal(
        "runtime-secret",
        server.GetProperty("env").GetProperty("GROUPCHAIT_PROFILE_TOKEN").GetString());
      Assert.Contains(
        $"@{result.ConfigPath}",
        result.Command,
        StringComparison.Ordinal);
    }
    finally
    {
      Directory.Delete(directory, true);
    }
  }

  [Fact]
  public async Task Rotating_a_config_replaces_the_previous_token_atomically()
  {
    var directory = CreateTempDirectory();
    try
    {
      var writer = new CopilotConnectionConfigWriter(directory);
      var profileId = Guid.NewGuid().ToString("N");
      await writer.WriteAsync(profileId, "bridge.exe", "first-token");

      var result = await writer.WriteAsync(
        profileId,
        "bridge.exe",
        "second-token");
      var json = await File.ReadAllTextAsync(result.ConfigPath);

      Assert.DoesNotContain("first-token", json, StringComparison.Ordinal);
      Assert.Contains("second-token", json, StringComparison.Ordinal);
      Assert.Empty(Directory.GetFiles(directory, "*.tmp"));
    }
    finally
    {
      Directory.Delete(directory, true);
    }
  }

  [Fact]
  public async Task Deleting_a_profile_config_removes_the_local_secret()
  {
    var directory = CreateTempDirectory();
    try
    {
      var writer = new CopilotConnectionConfigWriter(directory);
      var profileId = Guid.NewGuid().ToString("N");
      var result = await writer.WriteAsync(profileId, "bridge.exe", "secret");

      writer.Delete(profileId);

      Assert.False(File.Exists(result.ConfigPath));
    }
    finally
    {
      Directory.Delete(directory, true);
    }
  }

  [Fact]
  public async Task Arbitrary_profile_ids_are_rejected()
  {
    var directory = CreateTempDirectory();
    try
    {
      var writer = new CopilotConnectionConfigWriter(directory);

      await Assert.ThrowsAsync<ArgumentException>(() =>
        writer.WriteAsync("../other", "bridge.exe", "secret"));
    }
    finally
    {
      Directory.Delete(directory, true);
    }
  }

  private static string CreateTempDirectory()
  {
    var directory = Path.Combine(
      Path.GetTempPath(),
      "GroupChAIt.ConfigTests",
      Guid.NewGuid().ToString("N"));
    Directory.CreateDirectory(directory);
    return directory;
  }
}
