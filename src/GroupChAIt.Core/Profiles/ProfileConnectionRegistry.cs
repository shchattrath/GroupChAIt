using GroupChAIt.Core.Transport;

namespace GroupChAIt.Core.Profiles;

public sealed class ProfileConnectionRegistry : IPipeConnectionObserver
{
  private readonly object _gate = new();
  private readonly Dictionary<string, ProfileConnectionState> _connections =
    new(StringComparer.Ordinal);
  private readonly Dictionary<string, string> _profileConnections =
    new(StringComparer.Ordinal);

  public bool TryReserve(
    AgentProfile profile,
    PipeConnectionInfo connection)
  {
    lock (_gate)
    {
      if (_profileConnections.ContainsKey(profile.Id))
      {
        return false;
      }

      _profileConnections.Add(profile.Id, connection.ConnectionId);
      _connections.Add(
        connection.ConnectionId,
        new ProfileConnectionState(
          profile,
          connection,
          false,
          null,
          null,
          null,
          null));
      return true;
    }
  }

  public bool TryJoin(
    PipeConnectionInfo connection,
    string cwd,
    string? status,
    long initialCursor)
  {
    lock (_gate)
    {
      if (!_connections.TryGetValue(connection.ConnectionId, out var state))
      {
        return false;
      }

      _connections[connection.ConnectionId] =
        state with
        {
          Joined = true,
          Cwd = cwd,
          Status = status,
          JoinedAt = DateTimeOffset.UtcNow,
          InitialCursor = initialCursor
        };
      return true;
    }
  }

  public bool TryUpdate(
    PipeConnectionInfo connection,
    string? cwd,
    string? status)
  {
    lock (_gate)
    {
      if (!_connections.TryGetValue(connection.ConnectionId, out var state) ||
          !state.Joined)
      {
        return false;
      }

      _connections[connection.ConnectionId] =
        state with
        {
          Cwd = cwd ?? state.Cwd,
          Status = status ?? state.Status
        };
      return true;
    }
  }

  public AgentProfile? GetProfile(PipeConnectionInfo connection)
  {
    lock (_gate)
    {
      return _connections.TryGetValue(connection.ConnectionId, out var state)
        ? state.Profile
        : null;
    }
  }

  public bool IsJoined(PipeConnectionInfo connection)
  {
    lock (_gate)
    {
      return _connections.TryGetValue(connection.ConnectionId, out var state) &&
        state.Joined;
    }
  }

  public ProfileConnectionState? GetState(PipeConnectionInfo connection)
  {
    lock (_gate)
    {
      return _connections.GetValueOrDefault(connection.ConnectionId);
    }
  }

  public IReadOnlyList<ProfileConnectionState> GetJoinedConnections()
  {
    lock (_gate)
    {
      return _connections.Values
        .Where(connection => connection.Joined)
        .OrderBy(connection => connection.Profile.DisplayName)
        .ToArray();
    }
  }

  public bool Revoke(string profileId)
  {
    lock (_gate)
    {
      if (!_profileConnections.Remove(profileId, out var connectionId))
      {
        return false;
      }

      _connections.Remove(connectionId);
      return true;
    }
  }

  public void OnConnected(PipeConnectionInfo connection)
  {
  }

  public void OnDisconnected(PipeConnectionInfo connection)
  {
    lock (_gate)
    {
      if (!_connections.Remove(connection.ConnectionId, out var state))
      {
        return;
      }

      _profileConnections.Remove(state.Profile.Id);
    }
  }

  public sealed record ProfileConnectionState(
    AgentProfile Profile,
    PipeConnectionInfo Connection,
    bool Joined,
    string? Cwd,
    string? Status,
    DateTimeOffset? JoinedAt,
    long? InitialCursor);
}
