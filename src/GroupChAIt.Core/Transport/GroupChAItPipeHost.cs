using System.Collections.Concurrent;
using System.IO.Pipes;
using System.Text.Json;
using GroupChAIt.Core.Protocol;

namespace GroupChAIt.Core.Transport;

public sealed class GroupChAItPipeHost(
  string pipeName,
  IBridgeHandshakeValidator handshakeValidator,
  IPipeCommandHandler commandHandler,
  Action<Exception>? connectionFault = null,
  IPipeConnectionObserver? connectionObserver = null)
{
  private readonly ConcurrentBag<Task> _connections = [];
  private readonly SemaphoreSlim _connectionSlots = new(16, 16);

  public async Task RunAsync(CancellationToken cancellationToken)
  {
    while (!cancellationToken.IsCancellationRequested)
    {
      await _connectionSlots.WaitAsync(cancellationToken);
      NamedPipeServerStream? server = null;

      try
      {
        server = CreateServer();
        await server.WaitForConnectionAsync(cancellationToken);
      }
      catch
      {
        server?.Dispose();
        _connectionSlots.Release();
        throw;
      }

      _connections.Add(HandleClientAsync(server!, cancellationToken));
    }
  }

  public async Task StopAsync(CancellationToken cancellationToken)
  {
    var activeConnections = _connections.ToArray();
    if (activeConnections.Length > 0)
    {
      await Task.WhenAll(activeConnections).WaitAsync(cancellationToken);
    }
  }

  private NamedPipeServerStream CreateServer()
  {
    return new NamedPipeServerStream(
      pipeName,
      PipeDirection.InOut,
      16,
      PipeTransmissionMode.Byte,
      PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
  }

  private async Task HandleClientAsync(
    NamedPipeServerStream stream,
    CancellationToken cancellationToken)
  {
    PipeConnectionInfo? connection = null;

    try
    {
      using (stream)
      {
        using var helloTimeout =
          CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
        helloTimeout.CancelAfter(TimeSpan.FromSeconds(5));

        var handshake = await PipeFrameCodec.ReadAsync<BridgeHandshake>(
          stream,
          helloTimeout.Token);
        var result = await ValidateHandshakeAsync(handshake, helloTimeout.Token);

        if (result.Accepted && !string.IsNullOrWhiteSpace(result.ConnectionId))
        {
          connection = new PipeConnectionInfo(
            result.ConnectionId,
            handshake.ClientKind,
            handshake.BridgeVersion,
            handshake.ClientVersion);
        }

        await PipeFrameCodec.WriteAsync(stream, result, helloTimeout.Token);

        if (connection is null)
        {
          return;
        }

        connectionObserver?.OnConnected(connection);

        while (!cancellationToken.IsCancellationRequested)
        {
          var command = await PipeFrameCodec.ReadAsync<PipeCommand>(
            stream,
            cancellationToken);
          var response = await commandHandler.HandleAsync(
            connection,
            command,
            cancellationToken);
          await PipeFrameCodec.WriteAsync(stream, response, cancellationToken);
        }
      }
    }
    catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
    {
    }
    catch (EndOfStreamException)
    {
    }
    catch (IOException) when (stream.IsConnected is false)
    {
    }
    catch (Exception error)
    {
      connectionFault?.Invoke(error);
    }
    finally
    {
      if (connection is not null)
      {
        connectionObserver?.OnDisconnected(connection);
      }

      _connectionSlots.Release();
    }
  }

  private async ValueTask<BridgeHandshakeResult> ValidateHandshakeAsync(
    BridgeHandshake handshake,
    CancellationToken cancellationToken)
  {
    if (handshake.ProtocolVersion != GroupChAItProtocol.Version)
    {
      return new BridgeHandshakeResult(
        false,
        null,
        RoomErrorCodes.IncompatibleVersion,
        $"Expected protocol version {GroupChAItProtocol.Version}.");
    }

    return await handshakeValidator.ValidateAsync(handshake, cancellationToken);
  }
}
