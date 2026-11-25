using GroupChAIt.Core.Rooms;
using Microsoft.UI.Xaml.Media;
using Windows.UI;

namespace GroupChAIt.App;

public sealed class RoomEventItem
{
  public RoomEventItem(RoomEvent roomEvent)
  {
    EventId = roomEvent.EventId;
    Author = roomEvent.AuthorName;
    Body = roomEvent.Body;
    Cwd = roomEvent.AuthorCwd;
    Kind = roomEvent.Kind == RoomEventKinds.Ping ? "PING" : "MESSAGE";
    Time = roomEvent.CreatedAt.LocalDateTime.ToString("HH:mm:ss");
    AccentBrush = ParseColor(roomEvent.AuthorAccent);
    TargetSummary = roomEvent.Targets.Count == 0
      ? "Room message"
      : string.Join(
        " · ",
        roomEvent.Targets.Select(target =>
          $"{target.Name} ({GetState(target)})"));
  }

  public string EventId { get; }
  public string Author { get; }
  public string Body { get; }
  public string? Cwd { get; }
  public string Kind { get; }
  public string Time { get; }
  public string TargetSummary { get; }
  public SolidColorBrush AccentBrush { get; }

  private static string GetState(RoomTarget target)
  {
    if (target.AcknowledgedAt is not null)
    {
      return "acknowledged";
    }

    return target.DeliveredAt is not null
      ? "delivered"
      : "pending";
  }

  private static SolidColorBrush ParseColor(string value)
  {
    var red = byte.Parse(value[1..3], System.Globalization.NumberStyles.HexNumber);
    var green = byte.Parse(value[3..5], System.Globalization.NumberStyles.HexNumber);
    var blue = byte.Parse(value[5..7], System.Globalization.NumberStyles.HexNumber);
    return new SolidColorBrush(Color.FromArgb(255, red, green, blue));
  }
}
