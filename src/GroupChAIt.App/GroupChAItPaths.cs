namespace GroupChAIt.App;

internal static class GroupChAItPaths
{
  public static string DataDirectory { get; } = Path.Combine(
    Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
    "GroupChAIt");

  public static string DatabasePath { get; } =
    Path.Combine(DataDirectory, "room.db");

  public static string AppearanceSettingsPath { get; } =
    Path.Combine(DataDirectory, "appearance.json");

  public static string ConfigDirectory { get; } =
    Path.Combine(DataDirectory, "configs");

  public static string SignalDirectory { get; } =
    Path.Combine(DataDirectory, "signals");

  public static string McpBridgePath { get; } =
    Path.Combine(AppContext.BaseDirectory, "GroupChAIt.McpBridge.exe");
}
