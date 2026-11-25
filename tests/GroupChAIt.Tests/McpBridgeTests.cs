using System.Reflection;
using System.Text.Json;
using GroupChAIt.Core.Protocol;
using GroupChAIt.Core.Transport;
using GroupChAIt.McpBridge;
using GroupChAIt.McpBridge.Adapters;
using ModelContextProtocol.Server;

namespace GroupChAIt.Tests;

public sealed class McpBridgeTests
{
  [Fact]
  public void Bridge_exposes_only_the_four_provider_neutral_room_tools()
  {
    var toolNames = typeof(GroupChAItRoomTools)
      .GetMethods(BindingFlags.Instance | BindingFlags.Public | BindingFlags.DeclaredOnly)
      .Select(method => method.GetCustomAttribute<McpServerToolAttribute>()?.Name)
      .OfType<string>()
      .Order()
      .ToArray();

    Assert.Equal(
      [
        RoomToolNames.Acknowledge,
        RoomToolNames.Join,
        RoomToolNames.Read,
        RoomToolNames.Send
      ],
      toolNames);
  }

  [Fact]
  public void Join_tool_has_no_model_visible_token_argument()
  {
    var join = typeof(GroupChAItRoomTools).GetMethod(
      nameof(GroupChAItRoomTools.Join));

    var parameters = join!.GetParameters().Select(parameter => parameter.Name);

    Assert.DoesNotContain("token", parameters);
    Assert.DoesNotContain("profileToken", parameters);
  }

  [Fact]
  public async Task Copilot_join_uses_the_environment_token_and_room_pipe()
  {
    var pipeName = $"groupchait-test-{Guid.NewGuid():N}";
    var receivedToken = "";
    var receivedClientKind = "";
    var receivedCwd = "";
    var host = new GroupChAItPipeHost(
      pipeName,
      new DelegateHandshakeValidator((handshake, _) =>
      {
        receivedToken = handshake.ProfileToken;
        receivedClientKind = handshake.ClientKind;
        return new BridgeHandshakeResult(true, "connection-1", null, null);
      }),
      new DelegateCommandHandler((_, command, _) =>
      {
        receivedCwd = command.Payload.GetProperty("cwd").GetString() ?? "";
        return new PipeCommandResult(
          command.RequestId,
          true,
          JsonSerializer.SerializeToElement(
            new
            {
              profile = new { id = "profile-1", name = "Architect" },
              headCursor = 0
            }),
          null,
          null);
      }));
    using var stop = new CancellationTokenSource();
    var hostTask = host.RunAsync(stop.Token);
    var environment = new Dictionary<string, string?>
    {
      [GroupChAItProtocol.ProfileTokenEnvironmentVariable] = "bridge-secret",
      [GroupChAItProtocol.PipeNameEnvironmentVariable] = pipeName,
      ["COPILOT_CLI_VERSION"] = "1.0.116"
    };
    var session = new BridgeSession(
      CliBridgeAdapterRegistry.CreateDefault(),
      name => environment.GetValueOrDefault(name));
    var tools = new GroupChAItRoomTools(session);

    var result = await tools.Join(
      @"C:\src\GroupChAIt",
      "building the transport",
      CancellationToken.None);

    stop.Cancel();
    await IgnoreCancellationAsync(hostTask);
    await host.StopAsync(CancellationToken.None);
    await session.DisposeAsync();

    Assert.False(result.IsError);
    Assert.Equal("bridge-secret", receivedToken);
    Assert.Equal(CopilotCliBridgeAdapter.ClientKind, receivedClientKind);
    Assert.Equal(@"C:\src\GroupChAIt", receivedCwd);
  }

  [Fact]
  public async Task Missing_token_is_reported_as_a_tool_error()
  {
    await using var session = new BridgeSession(
      CliBridgeAdapterRegistry.CreateDefault(),
      _ => null);
    var tools = new GroupChAItRoomTools(session);

    var result = await tools.Join(
      @"C:\src\GroupChAIt",
      cancellationToken: CancellationToken.None);

    Assert.True(result.IsError);
    Assert.Contains(
      RoomErrorCodes.InvalidToken,
      result.Content[0].ToString(),
      StringComparison.Ordinal);
  }

  private static async Task IgnoreCancellationAsync(Task task)
  {
    try
    {
      await task;
    }
    catch (OperationCanceledException)
    {
    }
  }

  private sealed class DelegateHandshakeValidator(
    Func<BridgeHandshake, CancellationToken, BridgeHandshakeResult> validate)
    : IBridgeHandshakeValidator
  {
    public ValueTask<BridgeHandshakeResult> ValidateAsync(
      BridgeHandshake handshake,
      CancellationToken cancellationToken)
    {
      return ValueTask.FromResult(validate(handshake, cancellationToken));
    }
  }

  private sealed class DelegateCommandHandler(
    Func<PipeConnectionInfo, PipeCommand, CancellationToken, PipeCommandResult> handle)
    : IPipeCommandHandler
  {
    public ValueTask<PipeCommandResult> HandleAsync(
      PipeConnectionInfo connection,
      PipeCommand command,
      CancellationToken cancellationToken)
    {
      return ValueTask.FromResult(handle(connection, command, cancellationToken));
    }
  }
}
