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

```powershell
npm install
npm run dev       # Vite dev server on http://localhost:5173
npm run build     # tsc --noEmit && vite build -> dist/
npm run preview   # serve the built dist/
```

- `dev` proxies API calls to a running app host. Set `GROUPCHAIT_API` (for example `http://127.0.0.1:5123`) to the host's URL. The proxy strips the `Origin` header.
- `build` type-checks first; a type error fails the build.
- The App project copies `dist/` into `wwwroot/` on build, so run `npm run build` before `dotnet build` / `dotnet run`.

`dist/` and `node_modules/` are generated and should not be committed.
