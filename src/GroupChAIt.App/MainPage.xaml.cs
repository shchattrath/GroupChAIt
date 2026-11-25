using Microsoft.UI.Xaml.Controls;

namespace GroupChAIt.App;

public sealed partial class MainPage : Page
{
    public MainPage()
    {
        InitializeComponent();
    }

    private void OnNavigationChanged(
        NavigationView sender,
        NavigationViewSelectionChangedEventArgs args)
    {
        if (args.SelectedItem is not NavigationViewItem { Tag: string section })
        {
            return;
        }

        SectionTitle.Text = section;
        RoomPanel.Visibility =
          section == "Room" ? Microsoft.UI.Xaml.Visibility.Visible :
          Microsoft.UI.Xaml.Visibility.Collapsed;
        ProfilesPanel.Visibility =
          section == "Agents" ? Microsoft.UI.Xaml.Visibility.Visible :
          Microsoft.UI.Xaml.Visibility.Collapsed;
        PlaceholderPanel.Visibility =
          section == "Health" ? Microsoft.UI.Xaml.Visibility.Visible :
          Microsoft.UI.Xaml.Visibility.Collapsed;
        SectionDescription.Text = section switch
        {
            "Agents" => "Saved agent identities, prompts, and generated connection configs will live here.",
            "Health" => "Local host, bridge, protocol, and setup status will be visible here.",
            _ => "The shared local timeline will appear here once the MCP bridge is connected."
        };
    }
}
