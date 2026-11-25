using GroupChAIt.Core.Profiles;
using Microsoft.UI.Xaml.Media;
using Windows.UI;

namespace GroupChAIt.App;

public sealed class AgentProfileItem
{
  public AgentProfileItem(AgentProfile profile)
  {
    Profile = profile;
    AccentBrush = ParseColor(profile.Accent);
  }

  public AgentProfile Profile { get; }

  public string DisplayName => Profile.DisplayName;

  public string Initial => DisplayName[..1].ToUpperInvariant();

  public string Accent => Profile.Accent;

  public string UpdatedLabel =>
    $"Updated {Profile.PromptUpdatedAt.LocalDateTime:MMM d, yyyy}";

  public SolidColorBrush AccentBrush { get; }

  private static SolidColorBrush ParseColor(string value)
  {
    var red = byte.Parse(value[1..3], System.Globalization.NumberStyles.HexNumber);
    var green = byte.Parse(value[3..5], System.Globalization.NumberStyles.HexNumber);
    var blue = byte.Parse(value[5..7], System.Globalization.NumberStyles.HexNumber);
    return new SolidColorBrush(Color.FromArgb(255, red, green, blue));
  }
}
