# GroupChAIt.App

Unpackaged WinUI 3 desktop shell (`net10.0-windows10.0.22000.0`, x64, `WindowsPackageType=None`, self-contained Windows App SDK). It hosts the React UI in a `WebView2` and owns the local room host.

## Files

| File | Role |
|---|---|
| `App.xaml(.cs)` | Application entry; starts `LocalAppHost`. |
| `MainWindow.xaml(.cs)` | Top-level window. |
| `MainPage.xaml(.cs)` | Contains the `WebView2` that navigates to the host's `WebUiUrl`. |
| `LocalAppHost.cs` | Composes repositories, pipe host, ACP manager, wake coordinator, and `LocalWebApiServer`. |
| `GroupChAItPaths.cs` | Resolves local data locations under `%LOCALAPPDATA%`. |
| `app.manifest`, `Assets/` | Manifest and icon. |

## Startup

1. `LocalAppHost` takes an exclusive `FileStream` on `host.lock` in the app data folder. That lock enforces a single running host per user; a second instance fails to acquire it.
2. It opens the SQLite stores, starts the current-user named-pipe host (`PipeNameProvider.GetCurrentUserName()`), then starts `LocalWebApiServer` on loopback.
3. The `WebView2` loads `WebUiUrl` (`http://127.0.0.1:<port>/`).
4. `DisposeAsync` stops wake/ACP work, the web server, and releases `host.lock`.

## Build-time copying

Both targets run after `Build`:

- `CopyMcpBridge` copies `GroupChAIt.McpBridge` output (`bin\<Configuration>\net10.0`) beside the app so generated MCP configs can point at the bridge executable.
- `CopyWebUi` copies `src\GroupChAIt.Web\dist\**` into `$(OutDir)wwwroot\`. It is skipped if `dist` does not exist, so build the web UI first.

## Run

```powershell
cd src\GroupChAIt.Web; npm install; npm run build; cd ..\..
dotnet run --project src\GroupChAIt.App
```

Requires Windows 11 and the .NET 10 SDK. No installer or packaging is provided.
