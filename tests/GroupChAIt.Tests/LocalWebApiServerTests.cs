using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using GroupChAIt.Core.Connections;
using GroupChAIt.Core.Profiles;
using GroupChAIt.Core.Rooms;
using GroupChAIt.Core.Transport;
using GroupChAIt.Core.Web;

namespace GroupChAIt.Tests;

public sealed class LocalWebApiServerTests : IAsyncLifetime
{
  private readonly string _root = Path.Combine(
    Path.GetTempPath(),
    "groupchait-web-" + Guid.NewGuid().ToString("N"));
  private readonly ProfileConnectionRegistry _connections = new();
  private readonly RoomEventNotifier _notifier = new();
  private SqliteProfileRepository _profiles = null!;
  private SqliteRoomRepository _rooms = null!;
  private RoomSignalWriter _signals = null!;
  private LocalWebApiServer _server = null!;
  private HttpClient _http = null!;
  private string _openedFolder = "";

  public async Task InitializeAsync()
  {
    Directory.CreateDirectory(Path.Combine(_root, "wwwroot", "assets"));
    File.WriteAllText(Path.Combine(_root, "wwwroot", "index.html"), "<html>spa</html>");
    File.WriteAllText(Path.Combine(_root, "wwwroot", "assets", "app.js"), "console.log(1)");
    File.WriteAllText(Path.Combine(_root, "secret.txt"), "secret");

    var db = Path.Combine(_root, "room.db");
    _profiles = new SqliteProfileRepository(db);
    _rooms = new SqliteRoomRepository(db);
    await _profiles.InitializeAsync();
    await _rooms.InitializeAsync();
    _signals = new RoomSignalWriter(Path.Combine(_root, "signals"));

    _server = new LocalWebApiServer(new LocalWebApiOptions(
      Path.Combine(_root, "wwwroot"),
      _profiles,
      _rooms,
      _connections,
      _notifier,
      _signals,
      new CopilotConnectionConfigWriter(Path.Combine(_root, "configs")),
      Path.Combine(_root, "bridge.exe"),
      "test-pipe",
      db,
      Path.Combine(_root, "extension.mjs"),
      OpenFolder: folder =>
      {
        _openedFolder = folder;
        return Task.CompletedTask;
      }));
    _server.Start();
    _http = new HttpClient { BaseAddress = new Uri(_server.BaseUrl!) };
  }

  public async Task DisposeAsync()
  {
    _http.Dispose();
    await _server.DisposeAsync();
    Microsoft.Data.Sqlite.SqliteConnection.ClearAllPools();
    try
    {
      Directory.Delete(_root, true);
    }
    catch (IOException)
    {
    }
  }

  [Fact]
  public async Task ServesStaticFilesWithSpaFallbackAndBlocksTraversal()
  {
    var index = await _http.GetAsync("/rooms/42");
    Assert.Equal("<html>spa</html>", await index.Content.ReadAsStringAsync());
    Assert.Equal("text/html", index.Content.Headers.ContentType!.MediaType);

    var js = await _http.GetAsync("/assets/app.js");
    Assert.Equal("text/javascript", js.Content.Headers.ContentType!.MediaType);
    Assert.Equal(HttpStatusCode.NotFound, (await _http.GetAsync("/assets/missing.js")).StatusCode);

    var traversal = await _http.GetAsync("/%2e%2e/secret.txt");
    Assert.NotEqual("secret", await traversal.Content.ReadAsStringAsync());
    var encodedSlash = await _http.GetAsync("/..%5Csecret.txt");
    Assert.NotEqual("secret", await encodedSlash.Content.ReadAsStringAsync());
  }

  [Fact]
  public async Task RejectsForeignHostAndOrigin()
  {
    using var request = new HttpRequestMessage(HttpMethod.Post, "/api/room/pause");
    request.Headers.Add("Origin", "http://evil.example");
    request.Content = JsonContent.Create(new { roomPaused = true });
    Assert.Equal(HttpStatusCode.Forbidden, (await _http.SendAsync(request)).StatusCode);
  }

  [Fact]
  public async Task AppearanceSettingsAreValidatedPersistedAndOriginProtected()
  {
    Assert.Equal("light", (await GetJsonAsync("/api/settings/appearance"))
      .GetProperty("mode").GetString());
    using var saved = await _http.PutAsJsonAsync(
      "/api/settings/appearance", new { mode = "dark", accent = "#abcdef" });
    Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
    Assert.Equal("#ABCDEF", (await GetJsonAsync("/api/settings/appearance"))
      .GetProperty("accent").GetString());
    using var invalid = await _http.PutAsJsonAsync(
      "/api/settings/appearance", new { mode = "dark", accent = "red" });
    Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
    using var foreign = new HttpRequestMessage(HttpMethod.Put, "/api/settings/appearance");
    foreign.Headers.Add("Origin", "http://evil.example");
    foreign.Content = JsonContent.Create(new { mode = "light", accent = "#000000" });
    using var rejected = await _http.SendAsync(foreign);
    Assert.Equal(HttpStatusCode.Forbidden, rejected.StatusCode);
    Assert.Equal("dark", (await GetJsonAsync("/api/settings/appearance"))
      .GetProperty("mode").GetString());

    await File.WriteAllTextAsync(Path.Combine(_root, "appearance.json"), "{");
    using var corrupt = await _http.GetAsync("/api/settings/appearance");
    Assert.Equal(HttpStatusCode.InternalServerError, corrupt.StatusCode);
    Assert.Contains("Could not read appearance settings", await corrupt.Content.ReadAsStringAsync());
    Assert.Equal("{", await File.ReadAllTextAsync(Path.Combine(_root, "appearance.json")));
  }

  [Fact]
  public async Task StateReportsHostAndEmptyRoom()
  {
    var state = await GetJsonAsync("/api/state");
    Assert.True(state.GetProperty("hostReady").GetBoolean());
    Assert.Equal("test-pipe", state.GetProperty("pipeName").GetString());
    Assert.False(state.GetProperty("doorbellInstalled").GetBoolean());
    Assert.False(state.GetProperty("roomPaused").GetBoolean());
    Assert.Equal(0, state.GetProperty("profiles").GetArrayLength());
    Assert.Equal(0, state.GetProperty("events").GetArrayLength());
    Assert.Equal(0, state.GetProperty("notes").GetArrayLength());
  }

  [Fact]
  public async Task ProfileCrudNeverLeaksRawToken()
  {
    var create = await _http.PostAsJsonAsync(
      "/api/profiles",
      new { displayName = "Ada", accent = "#112233", personalityPrompt = "Be kind." });
    Assert.Equal(HttpStatusCode.Created, create.StatusCode);
    var createdText = await create.Content.ReadAsStringAsync();
    var created = JsonDocument.Parse(createdText).RootElement;
    var id = created.GetProperty("profile").GetProperty("id").GetString()!;
    Assert.True(created.GetProperty("connection").GetProperty("configExists").GetBoolean());

    var configPath = Path.Combine(_root, "configs", id + ".json");
    var token = ReadToken(configPath);
    Assert.DoesNotContain(token, createdText);

    var duplicate = await _http.PostAsJsonAsync(
      "/api/profiles",
      new { displayName = "ada", accent = "#112233", personalityPrompt = "x" });
    Assert.Equal(HttpStatusCode.Conflict, duplicate.StatusCode);
    var invalid = await _http.PostAsJsonAsync(
      "/api/profiles",
      new { displayName = "", accent = "nope", personalityPrompt = "" });
    Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);

    var configText = await _http.GetStringAsync($"/api/profiles/{id}/config");
    Assert.DoesNotContain(token, configText);
    var config = JsonDocument.Parse(configText).RootElement;
    Assert.True(config.GetProperty("exists").GetBoolean());
    Assert.Contains("<redacted>", config.GetProperty("redactedJson").GetString());
    Assert.EndsWith(
      " --allow-tool \"groupchait\"",
      config.GetProperty("allowToolCommand").GetString());

    var stateText = await _http.GetStringAsync("/api/state");
    Assert.DoesNotContain(token, stateText);
    Assert.Equal(1, JsonDocument.Parse(stateText).RootElement.GetProperty("profiles").GetArrayLength());

    var put = await _http.PutAsJsonAsync(
      $"/api/profiles/{id}",
      new { displayName = "AdaL", accent = "#445566", personalityPrompt = "Be brief." });
    Assert.Equal(HttpStatusCode.OK, put.StatusCode);
    Assert.Equal(
      "AdaL",
      (await put.Content.ReadFromJsonAsync<JsonElement>())
        .GetProperty("profile").GetProperty("displayName").GetString());

    var regenerate = await _http.PostAsync($"/api/profiles/{id}/regenerate", null);
    var regenerateText = await regenerate.Content.ReadAsStringAsync();
    var newToken = ReadToken(configPath);
    Assert.NotEqual(token, newToken);
    Assert.DoesNotContain(newToken, regenerateText);

    Assert.Equal(HttpStatusCode.OK, (await _http.DeleteAsync($"/api/profiles/{id}")).StatusCode);
    Assert.False(File.Exists(configPath));
    Assert.Equal(HttpStatusCode.NotFound, (await _http.DeleteAsync($"/api/profiles/{id}")).StatusCode);
    Assert.Equal(
      HttpStatusCode.NotFound,
      (await _http.PutAsJsonAsync(
        $"/api/profiles/{id}",
        new { displayName = "Xavier", accent = "#445566", personalityPrompt = "p" })).StatusCode);
  }

  [Fact]
  public async Task SendParsesMentionsAndFlagsBroadcast()
  {
    var ada = await JoinAsync("Ada");
    var bo = await JoinAsync("Bo");

    var direct = await PostJsonAsync("/api/room/send", new { body = "hi @ada" });
    Assert.Equal([ada], direct.GetProperty("targetProfileIds").EnumerateArray().Select(e => e.GetString()));
    Assert.False(direct.GetProperty("isBroadcast").GetBoolean());
    Assert.False(ReadSignal().GetProperty("isBroadcast").GetBoolean());

    var everyone = await PostJsonAsync("/api/room/send", new { body = "hey @everyone" });
    Assert.Equal(2, everyone.GetProperty("targetProfileIds").GetArrayLength());
    Assert.True(everyone.GetProperty("isBroadcast").GetBoolean());
    Assert.True(ReadSignal().GetProperty("isBroadcast").GetBoolean());

    var explicitTarget = await PostJsonAsync(
      "/api/room/send",
      new { body = "just you", targetProfileIds = new[] { bo } });
    Assert.Equal([bo], explicitTarget.GetProperty("targetProfileIds").EnumerateArray().Select(e => e.GetString()));

    var room = await PostJsonAsync("/api/room/send", new { body = "anyone?" });
    Assert.True(room.GetProperty("isBroadcast").GetBoolean());

    var bad = await _http.PostAsJsonAsync(
      "/api/room/send",
      new { body = "x", targetProfileIds = new[] { "nope" } });
    Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);

    var state = await GetJsonAsync("/api/state");
    Assert.Equal(4, state.GetProperty("events").GetArrayLength());
    Assert.Equal(2, state.GetProperty("roster").GetArrayLength());
  }

  [Fact]
  public async Task ReactTogglesHumanReactionWithoutWakingAgents()
  {
    await JoinAsync("Ada");
    var sent = await PostJsonAsync("/api/room/send", new { body = "hi @ada" });
    var eventId = sent.GetProperty("eventId").GetString();
    var signalBefore = File.ReadAllText(_signals.SignalPath);

    var added = await PostJsonAsync("/api/room/react", new { eventId, emoji = "👍" });
    Assert.True(added.GetProperty("added").GetBoolean());
    var state = await GetJsonAsync("/api/state");
    Assert.Equal(
      "👍",
      state.GetProperty("events")[0].GetProperty("reactions")[0].GetProperty("emoji").GetString());

    var removed = await PostJsonAsync("/api/room/react", new { eventId, emoji = "👍" });
    Assert.False(removed.GetProperty("added").GetBoolean());
    Assert.Equal(signalBefore, File.ReadAllText(_signals.SignalPath));

    Assert.Equal(
      HttpStatusCode.NotFound,
      (await _http.PostAsJsonAsync("/api/room/react", new { eventId = "nope", emoji = "👍" })).StatusCode);
    Assert.Equal(
      HttpStatusCode.BadRequest,
      (await _http.PostAsJsonAsync("/api/room/react", new { eventId, emoji = "a b" })).StatusCode);
  }

  [Fact]
  public async Task NotesCanBeSetAndDeleted()
  {
    await PostJsonAsync("/api/room/notes", new { key = "plan", content = "ship it" });
    var state = await GetJsonAsync("/api/state");
    Assert.Equal("ship it", state.GetProperty("notes")[0].GetProperty("content").GetString());
    Assert.Equal("You", state.GetProperty("notes")[0].GetProperty("authorName").GetString());

    Assert.Equal(
      HttpStatusCode.BadRequest,
      (await _http.PostAsJsonAsync("/api/room/notes", new { key = "bad key", content = "x" })).StatusCode);
    Assert.Equal(HttpStatusCode.OK, (await _http.DeleteAsync("/api/room/notes/plan")).StatusCode);
    Assert.Equal(HttpStatusCode.NotFound, (await _http.DeleteAsync("/api/room/notes/plan")).StatusCode);
  }

  [Fact]
  public async Task PauseUpdatesSignalFile()
  {
    await PostJsonAsync("/api/room/pause", new { roomPaused = true, pausedProfileIds = new[] { "abc" } });
    var signal = ReadSignal();
    Assert.True(signal.GetProperty("roomPaused").GetBoolean());
    Assert.Equal("abc", signal.GetProperty("pausedProfileIds")[0].GetString());
    Assert.True((await GetJsonAsync("/api/state")).GetProperty("roomPaused").GetBoolean());

    Assert.Equal(
      HttpStatusCode.BadRequest,
      (await _http.PostAsJsonAsync("/api/room/pause", new { })).StatusCode);
  }

  [Fact]
  public async Task WorkspaceEndpointsValidateDirectory()
  {
    var missing = Path.Combine(_root, "nope");
    Assert.Equal(
      HttpStatusCode.BadRequest,
      (await _http.GetAsync($"/api/workspace/git-summary?cwd={Uri.EscapeDataString(missing)}")).StatusCode);
    Assert.Equal(
      HttpStatusCode.BadRequest,
      (await _http.PostAsJsonAsync("/api/workspace/open", new { cwd = missing })).StatusCode);

    var summary = await GetJsonAsync($"/api/workspace/git-summary?cwd={Uri.EscapeDataString(_root)}");
    Assert.False(summary.GetProperty("isGitRepo").GetBoolean());
    Assert.False(summary.GetProperty("timedOut").GetBoolean());

    await PostJsonAsync("/api/workspace/open", new { cwd = _root });
    Assert.Equal(Path.GetFullPath(_root), _openedFolder);
  }

  [Fact]
  public async Task GitSummaryShowsNonAsciiFileNamesUnescaped()
  {
    var repo = Path.Combine(_root, "repo");
    Directory.CreateDirectory(repo);
    File.WriteAllText(Path.Combine(repo, "café.txt"), "x");
    using (var init = System.Diagnostics.Process.Start(
      new System.Diagnostics.ProcessStartInfo("git", ["-C", repo, "init", "-q"]) { CreateNoWindow = true })!)
    {
      await init.WaitForExitAsync();
      Assert.Equal(0, init.ExitCode);
    }

    var summary = await GetJsonAsync($"/api/workspace/git-summary?cwd={Uri.EscapeDataString(repo)}");
    Assert.True(summary.GetProperty("isGitRepo").GetBoolean());
    Assert.False(summary.GetProperty("timedOut").GetBoolean());
    Assert.Contains("café.txt", summary.GetProperty("status").GetString());
  }

  [Fact]
  public async Task StreamEmitsTypedRoomEventWhenRoomChanges()
  {
    using var response = await _http.GetAsync("/api/stream", HttpCompletionOption.ResponseHeadersRead);
    Assert.Equal("text/event-stream", response.Content.Headers.ContentType!.MediaType);
    using var reader = new StreamReader(await response.Content.ReadAsStreamAsync());
    using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));

    await reader.ReadLineAsync(timeout.Token);
    _notifier.Pulse();
    string? line;
    do
    {
      line = await reader.ReadLineAsync(timeout.Token);
    }
    while (line is not null && !line.StartsWith("data:", StringComparison.Ordinal));
    Assert.Equal("data: {\"type\":\"room\"}", line);
  }

  [Fact]
  public async Task StreamEmitsTypedRosterEvent()
  {
    using var response = await _http.GetAsync("/api/stream", HttpCompletionOption.ResponseHeadersRead);
    using var reader = new StreamReader(await response.Content.ReadAsStreamAsync());
    using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));

    await reader.ReadLineAsync(timeout.Token);
    await JoinAsync("Ada");
    string? line;
    do
    {
      line = await reader.ReadLineAsync(timeout.Token);
    }
    while (line is not null && !line.StartsWith("data:", StringComparison.Ordinal));
    Assert.Equal("data: {\"type\":\"roster\"}", line);
  }

  [Fact]
  public async Task AssetsAreImmutableButSpaRoutesAreNot()
  {
    var asset = await _http.GetAsync("/assets/app.js");
    var cache = asset.Headers.CacheControl!;
    Assert.True(cache.Public);
    Assert.Equal(TimeSpan.FromDays(365), cache.MaxAge);
    Assert.Contains("immutable", asset.Headers.GetValues("Cache-Control").Single());

    Assert.False((await _http.GetAsync("/rooms/42")).Headers.Contains("Cache-Control"));
    Assert.False((await _http.GetAsync("/assets/missing")).Headers.Contains("Cache-Control"));
  }

  [Fact]
  public async Task UnknownHandleDoesNotBroadcast()
  {
    await JoinAsync("Ada");

    var unknown = await PostJsonAsync("/api/room/send", new { body = "hi @Nobody" });
    Assert.Equal(0, unknown.GetProperty("targetProfileIds").GetArrayLength());
    Assert.False(unknown.GetProperty("isBroadcast").GetBoolean());
    Assert.False(ReadSignal().GetProperty("isBroadcast").GetBoolean());
  }

  private async Task<string> JoinAsync(string name)
  {
    var created = await _profiles.CreateAsync(new ProfileInput(name, "#123456", "p"));
    var info = new PipeConnectionInfo(Guid.NewGuid().ToString("N"), "copilot-cli", "1", null);
    Assert.True(_connections.TryReserve(created.Profile, info));
    Assert.True(_connections.TryJoin(info, @"C:\work", "ready", 0));
    return created.Profile.Id;
  }

  private async Task<JsonElement> GetJsonAsync(string url)
  {
    return await _http.GetFromJsonAsync<JsonElement>(url);
  }

  private async Task<JsonElement> PostJsonAsync(string url, object body)
  {
    var response = await _http.PostAsJsonAsync(url, body);
    Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    return await response.Content.ReadFromJsonAsync<JsonElement>();
  }

  private JsonElement ReadSignal()
  {
    return JsonDocument.Parse(File.ReadAllText(_signals.SignalPath)).RootElement;
  }

  private static string ReadToken(string configPath)
  {
    return JsonDocument.Parse(File.ReadAllText(configPath)).RootElement
      .GetProperty("mcpServers").GetProperty("groupchait")
      .GetProperty("env").GetProperty("GROUPCHAIT_PROFILE_TOKEN").GetString()!;
  }
}
