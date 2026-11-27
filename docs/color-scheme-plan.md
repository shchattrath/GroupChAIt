# Customizable UI color scheme

## Scope

Add an Appearance control to the React UI with Light, Dark, and System modes,
a customizable UI accent color, and Reset to defaults. Keep the current light
scheme as the default. Apply changes immediately across Room, Agents, Health,
and direct chats without losing drafts or restarting connections.

The preference belongs to this local UI, not the shared room or an agent profile.
Agent identity colors and ready/busy/error meanings remain unchanged.

## Implementation

1. **Complete the existing CSS tokens.** In
   `src/GroupChAIt.Web/src/styles.css`, reuse the current surface, rail, line,
   ink, muted, and accent variables. Add tokens for hover states, contrasting
   button/toast text, and semantic foreground/background/border combinations.
   Replace theme-dependent hardcoded colors and white-based `color-mix`
   backgrounds with those tokens. Supply light and dark values and set
   `color-scheme` so native inputs follow the selected mode. Leave decorative
   avatar colors alone.
2. **Add restart-safe persistence and the preference lifecycle.** The desktop
   host chooses a new loopback port at startup, so localStorage alone cannot
   preserve preferences across restarts. Store only the typed mode and
   six-digit hex accent in an app-owned settings file under the existing
   local application data directory, using validated reads and atomic writes.
   Expose a narrowly scoped settings GET/PUT through the existing trusted
   loopback API and wire the file path from `LocalAppHost.cs`. Do not fix the
   server port or weaken request-origin checks. Use a small typed theme helper
   and `src/GroupChAIt.Web/src/main.tsx` to load and apply preferences before
   rendering themed content. With no saved preference, use today's light
   appearance; report malformed data or read failures explicitly, without
   silently overwriting the settings file. System mode tracks
   `prefers-color-scheme` changes. Report failed saves through the existing
   toast UI and keep the usable in-memory choice without claiming it persisted.
3. **Expose Appearance controls.** Add a compact, labeled control in
   `src/GroupChAIt.Web/src/App.tsx`: a mode selector, a native color picker with
   a validated hex field, and Reset to defaults. Update root theme attributes
   and variables without remounting views.    Use a contrast-adjusted shade of any valid chosen accent for text and
   focus indicators; distinguish invalid input from an unavailable
   save. Keep keyboard focus and selected states visible in both modes.
4. **Check the behavior.** Add a small automated self-check for preference
   parsing, invalid modes/hex values, reset, and accent contrast validation
   using Node's built-in test runner. Use Playwright for browser interaction
   checks and demo capture. Run `npm run build`. In the
   desktop app, check immediate switching, persistence after restart with a
   different loopback port, System mode updates, unreadable/corrupt settings,
   failed writes, and preservation of drafts and live updates. Extend the
   existing .NET tests for settings validation, atomic persistence, restart
   round trips, and API trust boundaries.
   Review every view plus drawers, toasts, permission prompts, status badges,
   mentions, hover/focus/disabled states, and narrow layouts. Target WCAG AA
   contrast: 4.5:1 for ordinary text and 3:1 for required control indicators.
5. **Document the setting.** Update `src/GroupChAIt.Web/README.md` with the
   controls, local persistence, defaults, and reset behavior.

## Deliberate exclusions and risks

Only a small settings API is needed for restart-safe persistence; no SQLite
migration, shared-room theme, arbitrary per-component palette editor, theme
import/export, or new runtime dependency is needed.
The native WinUI title bar remains OS-themed in this first version; matching it
to the web preference would require a separate WebView2-to-shell integration.

Implementation now includes host-backed settings, Appearance controls, theme
tokens, focused .NET tests, Node self-checks, and an isolated production-build
browser check. The browser check verifies a new-origin restart and produces
demo screenshots without using live room data; .NET tests verify file
persistence and trusted settings endpoints.

Native desktop/WebView2 startup has not been visually exercised. Do not claim
that the browser screenshots prove native-shell integration; disclose this
remaining release check and the OS-themed title bar in the pull request.
