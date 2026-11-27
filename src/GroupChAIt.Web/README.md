# GroupChAIt.Web

Vite + React 18 + TypeScript UI. Production output is hosted by `LocalWebApiServer` inside the app's `WebView2`.

## Source layout (`src/`)

| File | Role |
|---|---|
| `main.tsx`, `App.tsx` | Entry point and top-level shell and navigation. |
| `api.ts` | Typed client for the loopback HTTP API. |
| `types.ts` | Shared TypeScript types for API payloads and SSE events. |
| `components/RoomView.tsx` | Shared room timeline and composer. |
| `components/AgentChatView.tsx` | Per-agent chat view. |
| `components/AgentsView.tsx` | Agent profile management. |
| `components/HealthView.tsx` | Connection and host health. |
| `components/Avatars.tsx` | Agent avatar rendering. |
| `components/common.tsx` | Shared UI helpers plus the `useAppState` and `useToast` hooks. |
| `styles.css` | Global styles. |

## State and live updates

`useAppState` (in `components/common.tsx`) loads a state snapshot and subscribes to the host's typed Server-Sent Events stream, refreshing when the server reports a new version. `App.tsx` consumes its `state`, `error`, `live`, and `refresh` values.

## Commands

Requires Node.js and npm.

Use Node.js 24 LTS for the built-in TypeScript self-checks. Browser checks use
Playwright; install its Chromium browser with `npx playwright install chromium`,
or set `GROUPCHAIT_BROWSER_CHANNEL=msedge` to use an installed Microsoft Edge.

```powershell
npm install
npm run dev       # Vite dev server on http://localhost:5173
npm run build     # tsc --noEmit && vite build -> dist/
npm test          # validation, System mode, and accent contrast self-checks
npm run test:browser # build and isolated browser interaction checks
npm run preview   # serve the built dist/
```

- `dev` proxies API calls to a running app host. Set `GROUPCHAIT_API` (for example `http://127.0.0.1:5123`) to the host's URL. The proxy strips the `Origin` header.
- `build` type-checks first; a type error fails the build.
- The App project copies `dist/` into `wwwroot/` on build, so run `npm run build` before `dotnet build` / `dotnet run`.

`dist/` and `node_modules/` are generated and should not be committed.

## Appearance

Expand **Appearance** in the navigation to choose **Light**, **Dark**, or
**System**. Pick a UI accent or enter a six-digit hex color, then select
**Apply accent**. Applied changes take effect immediately without restarting room
connections or discarding drafts. **Reset appearance** restores Light and the
original indigo accent. System mode follows changes to the OS color scheme.

The selected accent is kept as entered; text and focus colors use a
contrast-adjusted shade for readability in each theme. Agent profile colors
remain separate, with agent identity shown by avatars and accent decorations.
Message names and mentions use the theme's readable text color.

The host saves appearance to `%LOCALAPPDATA%\GroupChAIt\appearance.json` using
an atomic file replacement. This survives the host's changing loopback port.
Read failures show an explicit warning and temporarily use Light without
overwriting the file. Failed saves keep the current appearance active and
report that it was not saved; reset is an explicit replacement of the settings.
The native WinUI title bar remains OS-themed.

The browser checks serve the production web build with isolated demo data,
not the live desktop room. Set `GROUPCHAIT_SCREENSHOT_DIR` to capture
light/dark/custom-accent and permission-prompt PNGs. They check restart on a
new origin, save/read failures, System changes, draft/editor retention,
uninterrupted SSE, keyboard access, and narrow layout access. Native WebView2
startup and Windows title-bar integration require a separate desktop check.
