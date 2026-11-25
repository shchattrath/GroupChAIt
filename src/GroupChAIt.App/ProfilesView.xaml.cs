using System.Collections.ObjectModel;
using GroupChAIt.Core.Connections;
using GroupChAIt.Core.Profiles;
using Microsoft.Data.Sqlite;
using Microsoft.UI.Xaml;
using Microsoft.UI.Xaml.Controls;
using Windows.ApplicationModel.DataTransfer;

namespace GroupChAIt.App;

public sealed partial class ProfilesView : UserControl
{
  private readonly ObservableCollection<AgentProfileItem> _profiles = [];
  private readonly SqliteProfileRepository _repository =
    new(GroupChAItPaths.DatabasePath);
  private readonly CopilotConnectionConfigWriter _configWriter =
    new(GroupChAItPaths.ConfigDirectory);
  private AgentProfileItem? _editingProfile;
  private bool _initialized;
  private bool _busy;

  public ProfilesView()
  {
    InitializeComponent();
    ProfileList.ItemsSource = _profiles;
    ResetEditor();
  }

  private async void OnLoaded(object sender, RoutedEventArgs args)
  {
    if (_initialized)
    {
      return;
    }

    _initialized = true;
    await RunBusyAsync(InitializeAsync);
  }

  private async void OnSaveClicked(object sender, RoutedEventArgs args)
  {
    await RunBusyAsync(async () =>
    {
      var input = new ProfileInput(
        NameBox.Text,
        AccentBox.Text,
        PromptBox.Text);

      if (_editingProfile is null)
      {
        var created = await _repository.CreateAsync(input);
        var connection = await WriteConfigAsync(
          created.Profile.Id,
          created.RawToken);
        await ReloadProfilesAsync(created.Profile.Id);
        ShowConnection(connection);
        ShowSuccess(
          "Profile created",
          "The token and local Copilot MCP config were generated.");
      }
      else
      {
        var updated = await _repository.UpdateAsync(
          _editingProfile.Profile.Id,
          input);

        if (updated is null)
        {
          throw new InvalidOperationException(
            "That profile no longer exists. Create a new profile instead.");
        }

        await ReloadProfilesAsync(updated.Id);
        ShowSuccess("Profile saved", "The current prompt is now stored locally.");
      }
    });
  }

  private async void OnDeleteClicked(object sender, RoutedEventArgs args)
  {
    if (_editingProfile is null)
    {
      return;
    }

    var dialog = new ContentDialog
    {
      XamlRoot = XamlRoot,
      Title = $"Delete {_editingProfile.DisplayName}?",
      Content = "Its connection token and config will stop working. Room history is unchanged.",
      PrimaryButtonText = "Delete",
      CloseButtonText = "Cancel",
      DefaultButton = ContentDialogButton.Close
    };

    if (await dialog.ShowAsync() != ContentDialogResult.Primary)
    {
      return;
    }

    await RunBusyAsync(async () =>
    {
      var profileId = _editingProfile!.Profile.Id;
      await _repository.DeleteAsync(profileId);
      RevokeLiveConnection(profileId);
      _configWriter.Delete(profileId);
      await ReloadProfilesAsync();
      ResetEditor();
      ShowSuccess(
        "Profile deleted",
        "Its token was revoked and its local config was removed.");
    });
  }

  private async void OnRegenerateClicked(object sender, RoutedEventArgs args)
  {
    if (_editingProfile is null)
    {
      return;
    }

    await RunBusyAsync(async () =>
    {
      var profileId = _editingProfile!.Profile.Id;
      var token = await _repository.RegenerateTokenAsync(profileId);
      if (token is null)
      {
        throw new InvalidOperationException(
          "That profile no longer exists. Select another profile.");
      }

      RevokeLiveConnection(profileId);
      var connection = await WriteConfigAsync(profileId, token);
      ShowConnection(connection);
      ShowSuccess(
        "Connection regenerated",
        "Any Copilot session using the old config must be restarted.");
    });
  }

  private void OnNewProfileClicked(object sender, RoutedEventArgs args)
  {
    ProfileList.SelectedItem = null;
    ResetEditor();
    NameBox.Focus(FocusState.Programmatic);
  }

  private void OnProfileSelected(
    object sender,
    SelectionChangedEventArgs args)
  {
    if (ProfileList.SelectedItem is not AgentProfileItem profile)
    {
      return;
    }

    _editingProfile = profile;
    NameBox.Text = profile.DisplayName;
    AccentBox.Text = profile.Accent;
    PromptBox.Text = profile.Profile.PersonalityPrompt;
    SaveButton.Content = "Save profile";
    DeleteButton.IsEnabled = true;
    RegenerateButton.IsEnabled = true;
    ShowConnection(_configWriter.Describe(profile.Profile.Id));
  }

  private void OnCopyPathClicked(object sender, RoutedEventArgs args)
  {
    CopyText(ConfigPathBox.Text, "Config path copied.");
  }

  private void OnCopyCommandClicked(object sender, RoutedEventArgs args)
  {
    CopyText(ConfigCommandBox.Text, "Copilot start command copied.");
  }

  private async Task InitializeAsync()
  {
    await _repository.InitializeAsync();
    await ReloadProfilesAsync();
  }

  private async Task ReloadProfilesAsync(string? selectProfileId = null)
  {
    var profiles = await _repository.ListAsync();
    _profiles.Clear();

    foreach (var profile in profiles)
    {
      _profiles.Add(new AgentProfileItem(profile));
    }

    if (selectProfileId is null)
    {
      return;
    }

    ProfileList.SelectedItem =
      _profiles.FirstOrDefault(item => item.Profile.Id == selectProfileId);
  }

  private Task<ProfileConnectionConfig> WriteConfigAsync(
    string profileId,
    string rawToken)
  {
    if (!File.Exists(GroupChAItPaths.McpBridgePath))
    {
      throw new FileNotFoundException(
        "The MCP bridge executable is missing from the app output.",
        GroupChAItPaths.McpBridgePath);
    }

    return _configWriter.WriteAsync(
      profileId,
      GroupChAItPaths.McpBridgePath,
      rawToken);
  }

  private void ResetEditor()
  {
    _editingProfile = null;
    NameBox.Text = string.Empty;
    AccentBox.Text = "#29C7D8";
    PromptBox.Text = string.Empty;
    SaveButton.Content = "Create profile";
    DeleteButton.IsEnabled = false;
    RegenerateButton.IsEnabled = false;
    CopyPathButton.IsEnabled = false;
    CopyCommandButton.IsEnabled = false;
    ConfigPathBox.Text = string.Empty;
    ConfigCommandBox.Text = string.Empty;
  }

  private void ShowConnection(ProfileConnectionConfig connection)
  {
    ConfigPathBox.Text = connection.ConfigPath;
    ConfigCommandBox.Text = connection.Command;
    var configExists = File.Exists(connection.ConfigPath);
    CopyPathButton.IsEnabled = configExists;
    CopyCommandButton.IsEnabled = configExists;
  }

  private static void RevokeLiveConnection(string profileId)
  {
    if (Application.Current is App app)
    {
      app.LocalHost?.RevokeProfile(profileId);
    }
  }

  private void CopyText(string text, string successMessage)
  {
    if (string.IsNullOrWhiteSpace(text))
    {
      return;
    }

    var data = new DataPackage();
    data.SetText(text);
    Clipboard.SetContent(data);
    ShowSuccess("Copied", successMessage);
  }

  private async Task RunBusyAsync(Func<Task> action)
  {
    if (_busy)
    {
      return;
    }

    SetBusy(true);

    try
    {
      await action();
    }
    catch (ProfileValidationException error)
    {
      ShowError("Check profile values", error.Message);
    }
    catch (ProfileConflictException error)
    {
      ShowError("Name already used", error.Message);
    }
    catch (SqliteException error)
    {
      ShowError("Local database error", error.Message);
    }
    catch (IOException error)
    {
      ShowError("Local file error", error.Message);
    }
    catch (UnauthorizedAccessException error)
    {
      ShowError("Local access denied", error.Message);
    }
    catch (InvalidOperationException error)
    {
      ShowError("Profile unavailable", error.Message);
    }
    finally
    {
      SetBusy(false);
    }
  }

  private void SetBusy(bool busy)
  {
    _busy = busy;
    BusyRing.IsActive = busy;
    BusyRing.Visibility = busy ? Visibility.Visible : Visibility.Collapsed;
    SaveButton.IsEnabled = !busy;
    NewProfileButton.IsEnabled = !busy;
    DeleteButton.IsEnabled = !busy && _editingProfile is not null;
    RegenerateButton.IsEnabled = !busy && _editingProfile is not null;
  }

  private void ShowSuccess(string title, string message)
  {
    MessageBar.Title = title;
    MessageBar.Message = message;
    MessageBar.Severity = InfoBarSeverity.Success;
    MessageBar.IsOpen = true;
  }

  private void ShowError(string title, string message)
  {
    MessageBar.Title = title;
    MessageBar.Message = message;
    MessageBar.Severity = InfoBarSeverity.Error;
    MessageBar.IsOpen = true;
  }
}
