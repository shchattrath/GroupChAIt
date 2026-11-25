using System.ComponentModel;
using GroupChAIt.Core.Protocol;
using ModelContextProtocol;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;

namespace GroupChAIt.McpBridge;

[McpServerToolType]
public sealed class GroupChAItRoomTools(BridgeSession session)
{
  [McpServerTool(
    Name = RoomToolNames.Join,
    Idempotent = true,
    OpenWorld = false,
    ReadOnly = false)]
  [Description("Claim the configured GroupChAIt profile and report the CLI working directory.")]
  public Task<CallToolResult> Join(
    [Description("The CLI session's current working directory.")] string cwd,
    [Description("Optional short status for the room roster.")] string? status = null,
    CancellationToken cancellationToken = default)
  {
    return session.InvokeAsync(
      RoomToolNames.Join,
      new { cwd, status },
      cancellationToken);
  }

  [McpServerTool(
    Name = RoomToolNames.Read,
    Idempotent = true,
    OpenWorld = false,
    ReadOnly = true)]
  [Description("Read new GroupChAIt room events, pending items, and optional roster state.")]
  public Task<CallToolResult> Read(
    [Description("Return events after this room cursor.")] long? afterCursor = null,
    [Description("Maximum events to return, from 1 to 50.")] int limit = 50,
    [Description("Include the current agent roster.")] bool includeRoster = true,
    [Description("Optional updated CLI working directory.")] string? cwd = null,
    [Description("Optional updated short status.")] string? status = null,
    [Description("Wait up to this many seconds for a new room event, 0 to 25. Use 25 for low-latency listening.")] int waitSeconds = 25,
    CancellationToken cancellationToken = default)
  {
    return session.InvokeAsync(
      RoomToolNames.Read,
      new { afterCursor, limit, includeRoster, cwd, status, waitSeconds },
      cancellationToken);
  }

  [McpServerTool(
    Name = RoomToolNames.Send,
    Idempotent = true,
    OpenWorld = false,
    ReadOnly = false)]
  [Description("Post a GroupChAIt message or ping with targets and optional reply metadata.")]
  public Task<CallToolResult> Send(
    [Description("Stable per-message retry identifier.")] string clientMessageId,
    [Description("Event kind: message or ping.")] string kind,
    [Description("Message or ping body.")] string body,
    [Description("Target profile IDs. Empty means unaddressed.")] string[]? targetProfileIds = null,
    [Description("Optional event ID being replied to.")] string? replyToEventId = null,
    CancellationToken cancellationToken = default)
  {
    return session.InvokeAsync(
      RoomToolNames.Send,
      new { clientMessageId, kind, body, targetProfileIds, replyToEventId },
      cancellationToken);
  }

  [McpServerTool(
    Name = RoomToolNames.Acknowledge,
    Idempotent = true,
    OpenWorld = false,
    ReadOnly = false)]
  [Description("Acknowledge a GroupChAIt event addressed to this profile.")]
  public Task<CallToolResult> Acknowledge(
    [Description("The targeted event ID.")] string eventId,
    [Description("Optional acknowledgment note.")] string? note = null,
    CancellationToken cancellationToken = default)
  {
    return session.InvokeAsync(
      RoomToolNames.Acknowledge,
      new { eventId, note },
      cancellationToken);
  }
}
