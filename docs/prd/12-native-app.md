# 12 · The native iOS app 原生 iOS App

Hugo, 2026-12-03: the iOS app is rewritten as a native SwiftUI app, kept on free signing, built
screen by screen inside today's shell (docs/ios-app.md, Section 5 "Native shell"). The rewrite
must not change how anything looks or moves: every screen drawn natively matches the page it
replaces, in colour, type, layout, motion, words and figures (his words: 現有的模組，尤其是視覺與動畫，
都不能有更動和誤差). Opus plans and judges; Sonnet and Haiku subagents build (the master plan,
docs/superpowers/plans/2026-12-03-native-app-master-plan.md). The work runs in Claude Code on
Hugo's Mac, where Xcode and the simulator are; a cloud session can still build and screenshot
through the "iOS shell build" workflow.

## Goals and limits 目標與界線

- Native feel: SwiftUI screens under the native bars the shell already has (Liquid Glass tab bar,
  navigation bar from ShellTop, sheets, haptics).
- No visible change: a screen is switched on only after it passes the fidelity gate below.
- The web app stays: the PWA on Vercel serves every other device, and the iOS app falls back to it
  for any page not yet native, switched off, or failing.
- Free signing still: nothing that needs a paid Apple account (no APNs, no App Groups); the weekly
  reinstall (ios/install.sh) and local reminders stay as they are.
- L2 only, single user, no secrets in the app or the repository, demo data in anything committed.
- No new features during the port. Hugo's open iOS requests (G05: look up a ticker's details
  online when it is typed) come after parity, as their own steps.

## Architecture 架構

### Strangler inside the shell

```
UITabBarController            native Liquid Glass tab bar (ShellViewController today)
 └─ TabHost, one per tab       native navigation bar drawn from ShellTop
     ├─ the one WKWebView      the router: every navigation still happens here; it draws every page not native
     └─ native layer           over it, edge to edge: the native screen of the path the web view is on
```

Every destination stays a site path, as today: tabs, links, pushes, reminders and
`longview://open?path=`. One decision picks the drawer for a path:

- native when the path matches a pattern this build registers (`NativeScreens`), boot lists that
  screen as switched on, and no debug override says otherwise;
- the web view otherwise.

Until Phase 5 the web view stays the router underneath: tabs, links, back and reminders still move
it, and its state messages still drive the bars, the bell, the cover, the theme and the reminders
exactly as today. When the path it is on has a native screen, the native layer lays that screen
over it as soon as the screen's model is in hand (from memory or fetched), and takes it away when
the path changes to a page not native, and on any failure, so the web page under it shows. The
bars keep being drawn from the page's state; the screen model's `shell.top` equals it (gate F4)
and takes over only once the web view no longer runs underneath.

- The native screen goes up when the page's state says the web view is on its path, the moment the
  bars change for it; the web page under it is drawn the same (F5), so the swap does not show. It
  goes down when the state says the web view is on a page not native, so that page is already drawn.
  A model not yet in memory goes up when it arrives only on a still page (at its top, untouched, no
  one-time motion playing); otherwise the web page stays for that visit.
- One-time motions (the poster's intro, the milestone ring) play when the page decided to play them
  (state `play`), so there is one rule and one record; the page underneath still posts the haptic.
  What the page shows for a moment, the native layer mirrors from its state: the data toast (its
  text and when it slides in and out).
- Charts the page hands to the shell (lib/native-chart.ts, components/native-charts.ts) are drawn
  by the native screen from those same specs with the same `NativeChartView`, so a chart already
  drawn natively today is drawn the same way; a chart the web draws itself (the donut) becomes a
  Swift Charts view fed by the screen model.
- When the page underneath is read again from the server (a pull, a refresh run finishing, a save),
  its state says so (`at`) and the native screen fetches its model again.

### Part 1: figures from the server (screen models)

Every figure and every word a native screen shows is computed on the server by the same code the
web page uses (lib/data, lib/models, lib/format.ts, lib/i18n.ts) and sent as one JSON "screen
model" per screen, computed on each request. Nothing is stored for it: no new tables, no copy of
any model in Swift, and a figure is fresh right after a save.

```
GET /api/native/v1/screen?path=<site path with query>
→ { "v": 1, "screen": "dashboard", "path": "/", "at": "<ISO instant>",
    "shell": { "tab": "/", "top": ShellTop, "next": ShellNext | null },
    "body": { … the screen's own fields … } }
```

- `shell.top` and `shell.next` are the same ShellTop and ShellNext (lib/shell.ts) the web page
  sends the shell today; the shell draws its bars from them unchanged.
- Strings in `body` are final display text in Chinese (zh(), lib/format.ts). Accessible names go in
  fields named `a11y` (bi()). Identifiers go in `id`, `key`, `href`, `symbol`, `tone`, `kind`,
  `line`, `color` (a name of the chart palette), `direction` (the colour convention) and `chart` (the key of a chart the page hands over); nothing else in a body is a non-display string.
- A screen's builder is `lib/native/screens/<id>.ts`. When the page and the builder need the same
  derived value, its derivation moves into one shared function both call; nothing is copied.
  A text the page prints in pieces (`{a}{b}` in JSX) stays in pieces when it moves (lib/dashboard-text.ts
  `Pieces`): the browser starts each text node on a 1/64 px step, so one joined string draws the glyphs
  after it differently from main. The builder joins them.
- A DataError inside a screen becomes the same data-problem alert tile the page shows, in the body;
  the endpoint answers 500 only for a failure the page itself would not survive.
- `cache-control: no-store`; the app keeps its own memory cache (below).

Errors: 401 `{"error":"signed-out"}` from the proxy for any `/api/native/` path without a session
(never a redirect); 404 `{"error":"not-native"}` for a path no builder serves; 500
`{"error":"failed"}`.

```
GET /api/native/v1/boot
→ { "v": 1, "version": "<site build>", "tabs": ShellTab[], "screens": [{ "id", "pattern" }],
    "available": [{ "id", "pattern" }] }
```

`screens` lists the screens switched on (config `native_app`) that this server can build;
`available` every screen it can build, for the debug override. The app draws natively only what
its own build also has.

### Part 2: what the phone computes while Hugo types

Only what the web computes in the browser today moves to Swift: the form parsers of
lib/validation.ts used while typing, the trade what-if, the live previews of plan, windfall,
look-through, sectors, timeline, frontier and volatility, the search filter, and the CSV import
preview. Each port lives in LongViewCore with fixtures the TypeScript original writes
(`npm run native:gen` → `ios/LongViewKit/Tests/LongViewCoreTests/Fixtures/`): a drift test in
`npm test` keeps the fixtures current, and `swift test` checks the port against them. The server
stays the judge: every save posts to it, and it parses again.

### Saving 儲存

A screen goes native with its forms and buttons, never half: a folded settings form or a sheet on it
is ported with it. `POST /api/native/v1/action/<name>` with JSON runs the same code as the page's server action (moved
into one shared function both call) and answers `{ "ok": true, "path"?: string }` or
`{ "ok": false, "errors": { "<field>": "<Chinese message>" } }`. One entry per fact holds as
everywhere: a buy or a sell is one trade.

### Session 登入

One cookie jar, the web view's (`WKWebsiteDataStore.default()`): the native client reads its
cookies for every request and writes every `Set-Cookie` back, since the proxy refreshes the
Supabase session on API calls too. Web and native never hold two sessions or rotate one refresh
token apart. No supabase-swift and no key in the app; the widget keeps its own key. Until Phase 5
the sign-in page stays the web page; a 401 shows it.

### Switch and rollback 開關

- config `native_app` = `{"screens": []}`: the screen ids the app may draw natively. Empty is
  today's app exactly. An id is added once its screen passes the gate; removing it rolls back at
  the next launch, with no reinstall.
- Debug builds only: the launch argument `-LVNative` overrides the list: `all` draws every screen
  this server builds natively (boot's `available`), `web` draws every page as the web page, and
  `<id,id>` only those. The fidelity comparison shoots one path with `web`, then with its id.

### Memory cache 記憶快取

A tap answers from memory, as on the web (components/preload.tsx): when the app opens it fetches
the screen models one tap away and keeps the opening cover until they arrive or `WAIT_MS` passes;
a model is kept `KEEP_MS` and fetched again in the background when the app returns after
`RESUME_MS`. The constants come from lib/preload-timing.ts through the generated
`Generated/Timing.swift`, so the two apps cannot drift.

## Fidelity 一致性（零誤差）

A screen is switched on only when all six pass:

| Gate | What must hold | How it is checked |
| --- | --- | --- |
| F1 Colour | Colours, radii and line colours only from `ios/Native/Theme/Generated/Tokens.swift`, made from app/globals.css (the shell's light and dark values, both direction conventions, the metro lines) | `npm test` drift test; no colour literal in `ios/Native/Screens` |
| F2 Type | One rem is the body text style's size (17 pt at the default size, scaling with Dynamic Type as `-apple-system-body` does); every size, weight, line height and tracking is the web page's, measured, as rem multiples; SF Rounded and tabular digits where the web uses `ui-rounded` and `tabular-nums` | spec dump of the page in the simulator's own web view; review |
| F3 Motion | Durations, delays, curves and keyframes only from `ios/Native/Theme/Generated/Motion.swift`, made from app/globals.css; the same reduced-motion behaviour; the same haptics | `npm test` drift test; side-by-side screen recording |
| F4 Words | Every visible string comes from the screen model; each appears in the web page's text in shell mode; `shell.top` equals the ShellTop the page sends | parity check (lib/native/parity.ts) in the e2e run |
| F5 Layout | Same data, same simulator (iPhone 17 Pro), default text size, light and dark: web and native screenshots match | `ios/tests/diff.swift` score under its threshold, then an Opus review of the side-by-side and blend images |
| F6 Behaviour | Taps and targets (44 pt), sheets and detents, pull to refresh, tab re-tap to top, back, segments, long-press readouts and haptics, bar minimising on scroll, VoiceOver names (`a11y`), the largest Dynamic Type size | the screen's checklist, ticked by the reviewer |

No step changes how the web app or the shell's existing parts look or move. A change the API
needs (moving a constant, sharing a derivation) leaves the web pages' text and screenshots and the
look job's screenshots identical, and its pull request says it checked.

Screenshots or spec dumps made on the Mac from Hugo's real data stay on the Mac
(`ios/tests/fidelity/out/`, git-ignored); only demo data is committed.

## Where the code lives 程式位置

| Path | What |
| --- | --- |
| `lib/native/` | contract types, the screen registry and path matching, boot, ShellNext from the banners, parity, the CSS reader and the generators of tokens, motion and timing |
| `lib/native/screens/<id>.ts` | one builder per screen |
| `app/api/native/v1/` | `boot`, `screen`, later `action/<name>` |
| `lib/data/native.ts` | config `native_app` |
| `lib/native/gen.ts` | `npm run native:gen`: writes the generated Swift and the fixtures |
| `ios/LongViewKit/` | Swift package `LongViewCore` (Foundation only, tested with `swift test` on a Mac): contract, router, API client, memory cache, timing, Part 2 ports |
| `ios/Native/` | in the app target: `Theme/` (generated tokens and motion, colours, type), `Components/`, `Screens/<Name>/`, `Host/` (hosting, the web view's cookie jar) |
| `ios/tests/diff.swift` | the screenshot comparison |

## Phases 階段

Each phase has its own plan under docs/superpowers/plans/ and a gate; none starts before the one
before it passes.

| Phase | Scope | Gate |
| --- | --- | --- |
| 0 Foundation | contract, API boot and screen route, switch, generated tokens, motion and timing, LongViewCore, theme, cookie jar, diff tool, CI | `npm test`, typecheck, iOS workflow green; the app looks exactly as before |
| 1 Dashboard (pilot) | hosting and routing in the shell, spec dump and fidelity runs in the simulator, the shared components, the dashboard with every control on it (bar buttons, the bell's 稍後再說 and 略過, refresh) | F1–F6 on the dashboard; Hugo uses it a week |
| 2 Holdings tab | holdings and its views, a holding and its chart, a security, valuation, history, red flags; the ＋ menu's forms (trade with its what-if, asset, cash flow, security, split) and the edit pages | F1–F6 each; Part 2 fixtures pass on both sides |
| 3 Performance and Allocation tabs | performance, attribution, costs; allocation, assumptions, targets, look-through, sectors, stress, frontier; their forms | F1–F6 each; fixtures |
| 4 The rest | volatility; More: plan, timeline, Monte Carlo, windfall, regression and factors, CAPM, rules and proposals, notifications, data, import; account; search | F1–F6 each; fixtures |
| 5 Sign-in and launch | native sign-in, the cover waiting on native models, reminders and the widget's hand-off | F1–F6; a week of use |
| 6 (optional) | a SwiftUI root, only if its bars are identical to UIKit's | Hugo decides after Phase 5 |
