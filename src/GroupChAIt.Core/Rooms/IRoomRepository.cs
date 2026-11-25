namespace GroupChAIt.Core.Rooms;

public interface IRoomRepository
{
  Task InitializeAsync(CancellationToken cancellationToken = default);

  Task<long> GetHeadCursorAsync(
    CancellationToken cancellationToken = default);

  Task<RoomSendResult> SendAsync(
    RoomSendInput input,
    CancellationToken cancellationToken = default);

  Task<RoomReadResult> ReadAsync(
    string? profileId,
    long afterCursor,
    int limit,
    CancellationToken cancellationToken = default);

  Task<RoomAckResult> AcknowledgeAsync(
    string eventId,
    string profileId,
    string? note,
    CancellationToken cancellationToken = default);

  Task<IReadOnlyList<RoomEvent>> ListRecentAsync(
    int limit,
    CancellationToken cancellationToken = default);
}
