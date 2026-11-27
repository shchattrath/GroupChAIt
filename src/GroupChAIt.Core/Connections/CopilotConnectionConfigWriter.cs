using System.Text.Json;

namespace GroupChAIt.Core.Connections;

/// <summary>
/// Platform-agnostic permission level for an agent session; each CLI adapter translates
/// these into its own native CLI flags.
/// </summary>
public enum AgentPermissionMode
{
  Manual,
  AllowRoomTool,
  AllowAllActions
}

public sealed class CopilotConnectionConfigWriter(string configDirectory)
{
  public const string ClientKind = "copilot-cli";

  public async Task<ProfileConnectionConfig> WriteAsync(
    string profileId,
    string bridgePath,
    string rawToken,
    CancellationToken cancellationToken = default)
  {
    ValidateProfileId(profileId);
    ArgumentException.ThrowIfNullOrWhiteSpace(bridgePath);
    ArgumentException.ThrowIfNullOrWhiteSpace(rawToken);

    Directory.CreateDirectory(configDirectory);
    var configPath = GetPath(profileId);
    var temporaryPath = $"{configPath}.{Guid.NewGuid():N}.tmp";
    var config = new
    {
      mcpServers = new Dictionary<string, object>
      {
        ["groupchait"] = new
        {
          type = "local",
          command = Path.GetFullPath(bridgePath),
          args = Array.Empty<string>(),
          env = new Dictionary<string, string>
          {
            ["GROUPCHAIT_CLI_KIND"] = ClientKind,
            ["GROUPCHAIT_PROFILE_TOKEN"] = rawToken
          }
        }
      }
    };

    try
    {
      await File.WriteAllTextAsync(
        temporaryPath,
        JsonSerializer.Serialize(
          config,
          new JsonSerializerOptions { WriteIndented = true }),
        cancellationToken);
      File.Move(temporaryPath, configPath, true);
    }
    finally
    {
      File.Delete(temporaryPath);
    }

    return new ProfileConnectionConfig(
      configPath,
      $"copilot --experimental --additional-mcp-config \"@{configPath}\"",
      ClientKind);
  }

  public string GetPath(string profileId)
  {
    ValidateProfileId(profileId);
    return Path.Combine(configDirectory, $"{profileId}.json");
  }

  public ProfileConnectionConfig Describe(string profileId)
  {
    var path = GetPath(profileId);
    return new ProfileConnectionConfig(
      path,
      $"copilot --experimental --additional-mcp-config \"@{path}\"",
      ClientKind);
  }

  public IReadOnlyList<string> GetPermissionArgs(AgentPermissionMode mode)
  {
    return mode switch
    {
      AgentPermissionMode.AllowAllActions => ["--allow-all"],
      AgentPermissionMode.AllowRoomTool => ["--allow-tool", "groupchait"],
      _ => []
    };
  }

  public string FormatCommand(string profileId, AgentPermissionMode mode)
  {
    var baseCommand = Describe(profileId).Command;
    return mode switch
    {
      AgentPermissionMode.AllowAllActions => $"{baseCommand} --allow-all",
      AgentPermissionMode.AllowRoomTool => $"{baseCommand} --allow-tool \"groupchait\"",
      _ => baseCommand
    };
  }

  public void Delete(string profileId)
  {
    File.Delete(GetPath(profileId));
  }

  private static void ValidateProfileId(string profileId)
  {
    if (!Guid.TryParseExact(profileId, "N", out _))
    {
      throw new ArgumentException(
        "Profile ID must be a 32-character hexadecimal identifier.",
        nameof(profileId));
    }
  }
}
