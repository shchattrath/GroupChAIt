using GroupChAIt.Core.Profiles;
using Microsoft.UI.Xaml.Media;
using Windows.UI;

namespace GroupChAIt.App;

public sealed class RoomRosterItem
{
  public RoomRosterItem(
    ProfileConnectionRegistry.ProfileConnectionState state)
  {
    ProfileId = state.Profile.Id;
    Name = state.Profile.DisplayName;
    Initial = Name[..1].ToUpperInvariant();
    AccentBrush = ParseColor(state.Profile.Accent);
    Cwd = string.IsNullOrWhiteSpace(state.Cwd)
      ? "cwd not reported"
      : state.Cwd;
    Status = string.IsNullOrWhiteSpace(state.Status)
      ? "connected"
      : state.Status;
    ClientKind = state.Connection.ClientKind;
  }

  public string ProfileId { get; }
  public string Name { get; }
  public string Initial { get; }
  public SolidColorBrush AccentBrush { get; }
  public string Cwd { get; }
  public string Status { get; }
  public string ClientKind { get; }

  private static SolidColorBrush ParseColor(string value)
  {
    var red = byte.Parse(value[1..3], System.Globalization.NumberStyles.HexNumber);
    var green = byte.Parse(value[3..5], System.Globalization.NumberStyles.HexNumber);
    var blue = byte.Parse(value[5..7], System.Globalization.NumberStyles.HexNumber);
    return new SolidColorBrush(Color.FromArgb(255, red, green, blue));
  }
}
