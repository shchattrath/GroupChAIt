using System.Collections.ObjectModel;
using GroupChAIt.Core.Rooms;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;

namespace GroupChAIt.App;

public sealed partial class RoomView : UserControl
{
  private readonly ObservableCollection<RoomRosterItem> _roster = [];
  private readonly ObservableCollection<RoomEventItem> _events = [];
  private readonly ObservableCollection<RoomTargetChoice> _targets = [];
  private readonly SemaphoreSlim _refreshGate = new(1, 1);
  private LocalAppHost? _host;
  private bool _loaded;

  public RoomView()
  {
    InitializeComponent();
    RosterList.ItemsSource = _roster;
    TimelineList.ItemsSource = _events;
    TargetBox.ItemsSource = _targets;
  }

  private void OnLoaded(object sender, RoutedEventArgs args)
  {
    if (_loaded)
    {
      return;
    }

    _loaded = true;
    _host = (Application.Current as App)?.LocalHost;
    if (_host is null || !_host.IsReady)
    {
      ShowError(
        "Room host unavailable",
        "The local MCP host did not start. Close and reopen GroupChAIt.");
      return;
    }

    _host.Connections.Changed += OnRoomChanged;
    _host.RoomChanged.Changed += OnRoomChanged;
    _ = RefreshAsync();
  }

  private void OnUnloaded(object sender, RoutedEventArgs args)
  {
    if (_host is null)
    {
      return;
    }

    _host.Connections.Changed -= OnRoomChanged;
    _host.RoomChanged.Changed -= OnRoomChanged;
    _loaded = false;
  }

  private void OnRoomChanged(object? sender, EventArgs args)
  {
    DispatcherQueue.TryEnqueue(() => _ = RefreshAsync());
  }

  private async void OnSendClicked(object sender, RoutedEventArgs args)
  {
    if (_host is null || !_host.IsReady)
    {
      ShowError(
        "Room host unavailable",
        "Start GroupChAIt's local host before sending.");
      return;
    }

    var body = MessageBox.Text.Trim();
    if (body.Length == 0)
    {
      ShowError("Empty message", "Write a message before sending.");
      return;
    }

    var kind = (KindBox.SelectedItem as ComboBoxItem)?.Tag as string ??
      RoomEventKinds.Message;
    if (TargetBox.SelectedItem is not RoomTargetChoice target)
    {
      target = _targets.First();
    }

    var connectedIds = _roster.Select(item => item.ProfileId).ToArray();
    var targets = target.Id switch
    {
      "__all__" => connectedIds,
      "__room__" => [],
      _ => [target.Id]
    };

    if (kind == RoomEventKinds.Ping && targets.Length == 0)
    {
      ShowError(
        "Ping needs a target",
        "Choose an agent or Everyone before sending a ping.");
      return;
    }

    SendButton.IsEnabled = false;
    try
    {
      await _host.SendHumanAsync(kind, body, targets);
      MessageBox.Text = string.Empty;
      await RefreshAsync();
    }
    catch (Exception error)
      when (error is InvalidOperationException or ArgumentException or IOException)
    {
      ShowError("Message not sent", error.Message);
    }
    finally
    {
      SendButton.IsEnabled = true;
    }
  }

  private async Task RefreshAsync()
  {
    if (_host is null || !_host.IsReady ||
        !await _refreshGate.WaitAsync(0))
    {
      return;
    }

    try
    {
      var roomEvents = await _host.ListRecentAsync();
      var joined = _host.Connections.GetJoinedConnections();
      var selectedTarget =
        (TargetBox.SelectedItem as RoomTargetChoice)?.Id;

      _roster.Clear();
      foreach (var state in joined)
      {
        _roster.Add(new RoomRosterItem(state));
      }

      _targets.Clear();
      _targets.Add(new RoomTargetChoice("__all__", "Everyone"));
      _targets.Add(new RoomTargetChoice("__room__", "Room - no target"));
      foreach (var state in joined)
      {
        _targets.Add(new RoomTargetChoice(
          state.Profile.Id,
          state.Profile.DisplayName));
      }
      TargetBox.SelectedItem =
        _targets.FirstOrDefault(choice => choice.Id == selectedTarget) ??
        _targets.First();

      _events.Clear();
      foreach (var roomEvent in roomEvents)
      {
        _events.Add(new RoomEventItem(roomEvent));
      }

      ConnectedSummaryText.Text = $"{_roster.Count} connected";
      if (_events.Count > 0)
      {
        TimelineList.ScrollIntoView(_events[^1]);
      }
    }
    catch (Exception error)
      when (error is IOException or
            Microsoft.Data.Sqlite.SqliteException)
    {
      ShowError("Room could not refresh", error.Message);
    }
    finally
    {
      _refreshGate.Release();
    }
  }

  private void ShowError(string title, string message)
  {
    RoomMessageBar.Title = title;
    RoomMessageBar.Message = message;
    RoomMessageBar.Severity = InfoBarSeverity.Error;
    RoomMessageBar.IsOpen = true;
  }
}
