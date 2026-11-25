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
using GroupChAIt.App.TransportSpike;

// To learn more about WinUI, the WinUI project structure,
// and more about our project templates, see: http://aka.ms/winui-project-info.

namespace GroupChAIt.App;

/// <summary>
/// Provides application-specific behavior to supplement the default Application class.
/// </summary>
public partial class App : Application
{
    private Window? _window;
    private CancellationTokenSource? _transportSpikeCancellation;
    private TransportSpikeHost? _transportSpikeHost;
    private Task? _transportSpikeTask;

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
    protected override void OnLaunched(Microsoft.UI.Xaml.LaunchActivatedEventArgs args)
    {
        _window = new MainWindow();
        _window.Closed += OnWindowClosed;

        _transportSpikeHost = TransportSpikeHost.TryCreate();
        if (_transportSpikeHost is not null)
        {
            _transportSpikeCancellation = new CancellationTokenSource();
            _transportSpikeTask = _transportSpikeHost.RunAsync(
                _transportSpikeCancellation.Token);
        }

        _window.Activate();
    }

    private async void OnWindowClosed(object sender, WindowEventArgs args)
    {
        _transportSpikeCancellation?.Cancel();

        if (_transportSpikeTask is not null)
        {
            try
            {
                await _transportSpikeTask;
            }
            catch (OperationCanceledException)
            {
            }
        }

        if (_transportSpikeHost is not null)
        {
            await _transportSpikeHost.DisposeAsync();
        }

        _transportSpikeCancellation?.Dispose();
    }
}
