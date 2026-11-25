using Windows.ApplicationModel;
using Windows.ApplicationModel.Activation;
using Windows.Foundation;
using Windows.Foundation.Collections;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Microsoft.UI.Xaml.Controls.Primitives;
using Microsoft.UI.Xaml.Data;
using Microsoft.UI.Xaml.Input;
using Microsoft.UI.Xaml.Media;
using Microsoft.UI.Xaml.Navigation;
using Microsoft.UI.Xaml.Shapes;

// To learn more about WinUI, the WinUI project structure,
// and more about our project templates, see: http://aka.ms/winui-project-info.

namespace GroupChAIt.App;

/// <summary>
/// Provides application-specific behavior to supplement the default Application class.
/// </summary>
public partial class App : Application
{
    private Window? _window;
    private LocalAppHost? _localHost;

    internal LocalAppHost? LocalHost => _localHost;

    /// <summary>
    /// Initializes the singleton application object.  This is the first line of authored code
    /// executed, and as such is the logical equivalent of main() or WinMain().
    /// </summary>
    public App()
    {
        InitializeComponent();
    }

    /// <summary>
    /// Invoked when the application is launched.
    /// </summary>
    /// <param name="args">Details about the launch request and process.</param>
    protected override async void OnLaunched(
        Microsoft.UI.Xaml.LaunchActivatedEventArgs args)
    {
        _window = new MainWindow();
        _window.Closed += OnWindowClosed;
        _window.Activate();

        try
        {
            _localHost = new LocalAppHost();
            await _localHost.StartAsync();
        }
        catch (Exception error)
          when (error is InvalidOperationException or IOException or
                UnauthorizedAccessException or
                Microsoft.Data.Sqlite.SqliteException)
        {
            var dialog = new ContentDialog
            {
                XamlRoot = _window.Content.XamlRoot,
                Title = "GroupChAIt host could not start",
                Content = error.Message,
                CloseButtonText = "Close"
            };
            await dialog.ShowAsync();
        }
    }

    private async void OnWindowClosed(object sender, WindowEventArgs args)
    {
        if (_localHost is not null)
        {
            await _localHost.DisposeAsync();
        }
    }
}
