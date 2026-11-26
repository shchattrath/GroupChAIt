using GroupChAIt.Core.Connections;

namespace GroupChAIt.Tests;

public sealed class CopilotDoorbellExtensionInstallerTests
{
  [Fact]
  public void Install_writes_eager_copilot_extension_without_manifest()
  {
    var copilotHome = Path.Combine(
      Path.GetTempPath(),
      "GroupChAIt.ExtensionTests",
      Guid.NewGuid().ToString("N"));

    try
    {
      var installedPath = CopilotDoorbellExtensionInstaller.Install(copilotHome);
      var extensionDir = Path.GetDirectoryName(installedPath)!;
      var script = File.ReadAllText(installedPath);

      Assert.True(File.Exists(installedPath));
      Assert.False(File.Exists(Path.Combine(extensionDir, "extension.json")));
      Assert.Contains("@microsoft/copilot-sdk/extension", script, StringComparison.Ordinal);
      Assert.Contains("joinSession", script, StringComparison.Ordinal);
      Assert.Contains("session.send", script, StringComparison.Ordinal);
      Assert.DoesNotContain("GROUPCHAIT_PROFILE_TOKEN", script, StringComparison.Ordinal);
    }
    finally
    {
      if (Directory.Exists(copilotHome))
      {
        Directory.Delete(copilotHome, true);
      }
    }
  }
}
