using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;

namespace GroupChAIt.App;

public sealed partial class MainPage : Page
{
    private bool _started;

    public MainPage()
    {
        InitializeComponent();
    }

    private async void OnLoaded(object sender, RoutedEventArgs args)
    {
        if (_started)
        {
            return;
        }

        _started = true;
        var app = Application.Current as App;
        var url = app?.LocalHost?.WebUiUrl;
        if (url is null)
        {
            ShowError(
                "GroupChAIt could not start",
                app?.HostStartupError ??
                "The local room host did not start. Close and reopen GroupChAIt.");
            return;
        }

        try
        {
            await WebUi.EnsureCoreWebView2Async();
            WebUi.CoreWebView2.Settings.AreDefaultContextMenusEnabled = false;
            WebUi.CoreWebView2.Navigate(url);
        }
        catch (Exception error) when (error is InvalidOperationException or
                                      System.Runtime.InteropServices.COMException)
        {
            ShowError("The web view could not start", error.Message);
        }
    }

    private void ShowError(string title, string message)
    {
        StartupBar.Title = title;
        StartupBar.Message = message;
        StartupBar.IsOpen = true;
    }
}
