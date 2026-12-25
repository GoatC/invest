# Native Phase 1: Dashboard Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Every implementer prompt includes the ponytail skill (full).

**Goal:** The dashboard (`/`) drawn natively in the iOS app, indistinguishable from today's page in colour, type, layout, motion, words and figures, and switched on in config `native_app` only after the fidelity gate and a week on Hugo's phone.

**Architecture:** The native layer (spec, "Strangler inside the shell") lays a SwiftUI screen over the web view, which stays the router: when the page's state says the web view is on `/` and the dashboard's screen model is in hand, the shell raises the native dashboard over it; any other path, any failure, and it lowers it. The model comes from `GET /api/native/v1/screen?path=/`, built by `lib/native/screens/dashboard.ts` from the same view loader the page renders from (`lib/views/dashboard.ts`). Charts the page hands to the shell are drawn from those same specs with the same `NativeChartView`; one-time motions (the intro, the milestone ring) follow the page's own decision; the data toast is mirrored from the page's state. Sizes are measured from the page in the simulator (`ios/tests/fidelity.sh measure`).

**Tech Stack:** as the master plan (Next.js route handlers and `tsx --test`; SwiftUI, Swift Charts, UIKit shell on iOS 26; `swift test`; the "iOS shell build" workflow; the simulator on Hugo's Mac).

**Spec:** [docs/prd/12-native-app.md](../../prd/12-native-app.md); [master plan](2026-12-03-native-app-master-plan.md); [phase 0](2026-12-03-native-phase-0-foundation.md) (what exists).

## Global Constraints

- The master plan's Global Constraints apply in full.
- With config `native_app.screens` empty, or boot failing, the app is today's app exactly: the look job's screenshots must not change in any task of this phase.
- Web changes in this phase add attributes and bridge fields only: no visible change on any page, in a browser or in the shell.
- The e2e suite runs only in a cloud session (tests/e2e/run.sh needs Linux as root). On the Mac the web side is checked with `npm test`, `npm run typecheck` and the fidelity dumps; Task 13 runs the e2e in a cloud session before the pull request is merged.
- Real figures stay on the Mac: `ios/tests/fidelity/out/` is git-ignored; fixtures and tests use demo values.
- Every new Swift file: `ruby ios/project.rb`, and the whole regenerated project committed.

## Review Focus

- A save, a pull, or a refresh run finishing while the native dashboard shows: the page's `at` advances and the native model is fetched again; never a stale figure over a fresh page.
- The model fetch is slow or fails at launch: the cover waits no longer than today (its 12 s failsafe), then the web dashboard shows; never a blank screen.
- The model is not in memory when the page arrives on `/`: the web dashboard shows; the native screen goes up when its model arrives only if the page is still at its top, untouched, with no one-time motion playing.
- 帳號's appearance changed while the native dashboard shows: colours follow at once (trait), with no refetch.
- `/#value-at-risk` (where `/risk` redirects): the native screen opens scrolled to the VaR card, as the page does.

---

### Task 1: Bridge fields the native layer reads [Sonnet]

**Files:**
- Modify: `lib/shell.ts` (types and `shellState`), `lib/shell.test.ts`, `components/shell-bridge.tsx`, `app/layout.tsx`, the dashboard's chart elements (`components/native-poster-line.tsx`, `components/risk-card.tsx` or `components/risk-charts.tsx`, `components/plan-charts.tsx`: whichever renders the element `showNative` reads)
- Modify: `ios/Shell/ShellState.swift` (parse the new fields)

**Interfaces:**
- Produces (TypeScript, lib/shell.ts): `interface ShellToast { text: string; leaving: boolean }`; `ShellState` v1 gains optional `at?: string` (the instant the server rendered the page, ISO), `toast?: ShellToast | null` (the data toast while it shows), `play?: string[]` (the one-time motions the page decided to play: `'intro'` when `.hero` has `data-intro`, `'milestone'` when it has `data-milestone`). `shellState(...)` takes them in one trailing options object `{ at?, toast?, play? }`; absent fields stay absent.
- Produces (bridge): the state is posted again when any of the three changes (compared as `sameTop` compares); `window.longview.closeToast()` presses `.data-toast .toast-close`.
- Produces (layout): `<main className="page" data-at={renderedAt}>`, renderedAt the server's render instant (await `connection()` first if the build complains about `new Date()` in a server component). It must change after `router.refresh()`; if the layout is not rendered again on refresh, put it on the page's root element instead and say so in the commit.
- Produces (charts): stable `data-native-chart` keys on the dashboard's handed-over charts: `poster`, `var`, `against-plan`.
- Produces (Swift, ShellState.swift): `struct ShellToast: Equatable { let text: String; let leaving: Bool }`; `ShellState.at: String?`, `.toast: ShellToast?`, `.play: [String]` (empty when absent).

- [x] **Step 1: Write the failing tests** in `lib/shell.test.ts`: `shellState('/', false, true, top, null, true, 'light', undefined, { at: '2026-12-03T01:00:00.000Z', toast: { text: '資料已更新', leaving: false }, play: ['intro'] })` includes the three fields as given; `shellState('/', false, true)` has none of `at`, `toast`, `play` (`assert.equal('at' in state, false)`); the existing tests unchanged.
- [x] **Step 2: Run** `npm test` → the new tests FAIL.
- [x] **Step 3: Implement** the types, `shellState`, the bridge reads (`document.querySelector('main')?.dataset.at`, the `.data-toast` text without its ✕ and whether it has `.leaving`, `.hero`'s `data-intro` / `data-milestone`), `closeToast()`, the layout attribute, the chart keys, and the Swift parse.
- [x] **Step 4: Verify** `npm test`, `npm run typecheck` pass; push and check the "iOS shell build" workflow: build green, look screenshots unchanged (the stand-in sends none of the fields).
- [x] **Step 5: Commit** `Bridge: tell the shell when the page was read, its toast, and its one-time motions`.

### Task 2: The native layer in the shell [Sonnet]

**Files:**
- Create: `ios/LongViewKit/Sources/LongViewCore/NativeLayerRule.swift`, `ios/LongViewKit/Tests/LongViewCoreTests/NativeLayerRuleTests.swift`
- Create: `ios/Native/Host/NativeLayer.swift`, `ios/Native/Host/NativeContext.swift`, `ios/Native/Host/NativeScreens.swift`, `ios/Native/Host/NativeToast.swift`
- Modify: `ios/Shell/ShellViewController.swift` (the hooks below), `ios/Shell/NativeCharts.swift` (an `onSet` observer), `ios/tests/look/serve.py` (answer `/api/native/v1/boot` with `{"v":1,"version":"look","tabs":[],"screens":[],"available":[]}`)
- Run: `ruby ios/project.rb`

**Interfaces:**
- Consumes: `NativeRouter`, `APIClient`, `ScreenCache`, `Timing`, `pathname(of:)` (LongViewCore); `WebCookieJar`, `LVColor`, `Motion` (app); `ShellState.at/toast/play` (Task 1).
- Produces (LongViewCore, pure, tested):
  ```swift
  public enum NativeLayerRule {
      public enum Model: Equatable, Sendable { case none, loading, ready(at: String), failed }
      public enum Decision: Equatable, Sendable { case web, wait(id: String), show(id: String, params: [String: String]) }
      /// `showing`: the native screen is already up for this path (a refetch keeps it up).
      public static func decide(path: String, router: NativeRouter?, model: Model, showing: Bool) -> Decision
      /// A model that arrives after the page: raise it only on a still page.
      public static func canRaiseLate(atTop: Bool, touching: Bool, playing: Bool) -> Bool
      /// The page was read from the server after the model was built.
      public static func refetch(model: Model, pageAt: String?) -> Bool
  }
  ```
- Produces (app target):
  - `@MainActor final class NativeLayer` with `init(root: URL, override: NativeRouter.Override)`; `func boot() async` (router from `/boot`; nil on any failure: everything web; called at launch and again when the page says signed in after signed out); `func follow(state: ShellState, in host: TabHost, over web: WKWebView)` (raise, wait or lower, by `NativeLayerRule`; idempotent for the same path); `func ready(for path: String) -> Bool` (for the cover: true when the path is not native, the screen is up, or its model failed); `var onReady: (() -> Void)?`; `func chart(_ id: String, _ spec: Any?)`; `func resumed(away: TimeInterval)`; `var scrollView: UIScrollView? { get }`.
  - `@MainActor final class NativeContext: ObservableObject`, handed to every screen: `func open(_ path: String)` (the shell's `open(path:)`), `func info(_ text: String)` (the shell's ⓘ sheet), `func refresh() async` (the page's `window.longview.refresh()`, then the model again), `func press(_ key: String)` (presses the page's own control, as the bar's buttons do), `@Published var charts: [String: NativeChartSpec]`, `@Published var play: [String]`, `@Published var introAllowed: Bool` (false while the opening cover shows), `@Published var anchor: String?` (the web view's URL fragment when the screen went up).
  - `enum NativeScreens { static let built: Set<String>; @MainActor static func view(for id: String, data: Data, context: NativeContext) throws -> AnyView }` (`built` is empty until Task 9 adds `dashboard`).
  - `struct NativeToast: View` (the data toast over the native screen: the page's text, `Motion.dataToast` in, `Motion.dataToastLeaving` out, its ✕ calls `window.longview.closeToast()`).
- Shell hooks (ShellViewController), each one line or close to it:
  1. `native` built when `Site.root` is set; the override from `UserDefaults.standard.string(forKey: "LVNative")` in DEBUG builds (a launch argument `-LVNative all` lands there), `.config` otherwise; `boot()` at launch.
  2. `heard(_:)`: `native.follow(state:in:over:)` after `drawTop`; boot again when `signedIn` turns true; the cover lifts when `opened != false && native.ready(for: path)`; `native.onReady` checks the same again; the 12 s failsafe unchanged.
  3. `attach(to:)`: the native screen moves with the web view; the bars follow `native.scrollView ?? web.scrollView` (`setContentScrollView`).
  4. `charts.onSet = { id, spec in native.chart(id, spec) }` (the page's hand-overs still go to `NativeCharts` as today).
  5. Foreground after background: `native.resumed(away:)` (refetch every kept model when away ≥ `Timing.resume`).
  6. Unchanged: the bar's buttons, the bell, 稍後再說, segments, sheets and the theme, which keep talking to the page underneath (it is on the same path).

- [x] **Step 1: Write the failing tests** (`NativeLayerRuleTests`), with `let dashboardOnly = NativeRouter(built: ["dashboard"], screens: [NativeScreenRef(id: "dashboard", pattern: "/")], available: [NativeScreenRef(id: "dashboard", pattern: "/")])`:
  - `decide(path: "/holdings", router: dashboardOnly, model: .ready(at: "2026-12-03T01:00:00.000Z"), showing: false) == .web`
  - `decide(path: "/", router: nil, model: .none, showing: false) == .web`
  - `decide(path: "/", router: dashboardOnly, model: .ready(at: "2026-12-03T01:00:00.000Z"), showing: false) == .show(id: "dashboard", params: [:])`
  - `decide(path: "/#value-at-risk", router: dashboardOnly, model: .ready(at: "x"), showing: false) == .show(id: "dashboard", params: [:])`
  - `decide(path: "/", router: dashboardOnly, model: .loading, showing: false) == .wait(id: "dashboard")`
  - `decide(path: "/", router: dashboardOnly, model: .loading, showing: true) == .show(id: "dashboard", params: [:])`
  - `decide(path: "/", router: dashboardOnly, model: .failed, showing: true) == .web`
  - `canRaiseLate(atTop: true, touching: false, playing: false) == true`; each of the three the other way → `false`
  - `refetch(model: .ready(at: "2026-12-03T01:00:00.000Z"), pageAt: "2026-12-03T01:00:05.000Z") == true`; an equal or older `pageAt` → `false`; `pageAt: nil` → `false`; `model: .loading` → `false`
- [x] **Step 2: Run** `swift test --package-path ios/LongViewKit` → FAIL (no `NativeLayerRule`).
- [x] **Step 3: Implement** `NativeLayerRule` (compare instants as `Date`s parsed with `ISO8601DateFormatter` with fractional seconds), then the app-target files and the hooks. The native screen is a `UIHostingController` added as a child of the place's `TabHost`, its view over the web view, edge to edge, its background clear; lowering removes it. The data toast shows over the native screen only while one is up (the page's own toast shows on web pages as today).
- [x] **Step 4: Verify** `swift test` passes; `ruby ios/project.rb`; push; the workflow's build is green and the look screenshots are unchanged; in the simulator with `next dev`, a debug build launched with `-LVNative all` still shows the web dashboard (nothing is built yet) and logs `native: boot ok, built []`.
- [x] **Step 5: Commit** `Shell: the native layer over the web view, switched off until a screen is built`.

### Task 3: Fidelity tooling [Sonnet]

**Files:**
- Create: `ios/Shell/SpecDump.swift` (DEBUG only: the dump script as a Swift string), `ios/tests/fidelity.sh`, `ios/tests/frames.swift`
- Modify: `ios/Shell/ShellViewController.swift` (`runLookScript` gains steps), `.gitignore` (`ios/tests/fidelity/out/`)

**Interfaces:**
- Produces (look-script steps, DEBUG): `dump` (runs the dump script in the page and writes its JSON to `look/dump-N.json`; with a native screen up, writes `look/model-N.json`, the screen model it shows, instead), `scroll <y>` (the native screen's scroll view when one is up, else the page), `open <path>` (the shell's `open(path:)`), `wait <seconds>`.
- Produces (dump JSON): `{ "path", "viewport": { "w", "h" }, "rootFontPx", "boxes": [{ "sel", "text", "x", "y", "w", "h", "font": { "family", "size", "weight", "lineHeight", "letterSpacing", "numeric" }, "color", "background", "radius": [tl, tr, br, bl], "padding": [t, r, b, l], "border", "shadow", "opacity", "transform" }], "animations": [{ "sel", "name", "duration", "delay", "easing", "fill", "iterations", "playState" }] }`: every element under `main` with a non-zero box, in document coordinates (CSS px = pt), its own text only; `sel` a readable path of tag and first class (`section.card > h2.card-title`); animations from `document.getAnimations()`.
- Produces (script, bash 3.2):
  - `ios/tests/fidelity.sh measure <path> <id>`: the web page (`-LVNative web`) in light and dark at the default text size and light at AX5, one screenshot per screen height down the page plus a dump at the top, into `ios/tests/fidelity/out/<id>/web/<theme>-<size>-<n>.png` and `dump-<theme>-<size>.json`.
  - `ios/tests/fidelity.sh compare <path> <id>`: the same with `-LVNative <id>` into `…/native/`, then `swift ios/tests/diff.swift` per pair into `…/diff/<theme>-<size>-<n>/`, and `…/report.md` (each pair's score and pass, its worst blocks, the model's display strings missing from the web dump's texts: F4).
  - `ios/tests/fidelity.sh record <path> <id>`: a cold launch with the web page, then with the native screen, recorded with `xcrun simctl io <udid> recordVideo` into `…/motion/{web,native}.mp4`, then `swift ios/tests/frames.swift` on each into `…/motion/frames/<web|native>-<ms>.png` and side-by-side pairs `…/motion/pairs/<ms>.png` (F3: the judge reads images, not video).
  - `swift ios/tests/frames.swift <video> <out-dir> [--every 0.1] [--from <seconds>] [--until <seconds>]`: AVFoundation's `AVAssetImageGenerator` with zero tolerance, one PNG per step named by its millisecond; `--from` defaults to the first frame that differs from the cover (the launch cover's ink), so web and native line up from the cover lifting; `--self-test` writes a short generated video and checks the frame count and times.
  - Every screenshot and dump waits for a still page, the same wait for both drawers: the cover lifted, the data toast gone, no running animation (`document.getAnimations()` on the web, the screen's own motion finished natively), the streamed parts arrived; so two measures of an unchanged page match.
  - It builds the Debug app with `SITE_HOST="${SITE_HOST:-localhost:3000}"` (the Mac's `next dev`), keeps one iPhone 17 Pro simulator named `fidelity` between runs (so the sign-in made once by hand in it lasts), sets `xcrun simctl ui <udid> appearance light|dark` and `content_size large|accessibility-extra-extra-extra-large`, and follows look.sh's ready/shot handshake.

- [x] **Step 1: Implement** the steps, the dump script, fidelity.sh and frames.swift (with its `--self-test`, added to the workflow's core job; fidelity.sh's own check is Step 2).
- [x] **Step 2: Verify** on the Mac: `npm run dev` in one terminal; sign in once inside the `fidelity` simulator; `ios/tests/fidelity.sh measure / dashboard` writes the screenshots and a dump whose boxes include `總市值` with its font size; `bash ios/tests/scripts.sh` still passes; push: build green, look screenshots unchanged.
- [x] **Step 3: Commit** `Fidelity: measure a page in the simulator, compare its native screen, record both`.

### Task 4: R1 Measure the dashboard [Haiku]

- [x] Run `ios/tests/fidelity.sh measure / dashboard` (with `npm run dev` running and the simulator signed in); check `ios/tests/fidelity/out/dashboard/web/` holds light, dark and AX5 shots and dumps; run `ios/tests/fidelity.sh record / dashboard` once (the web video only exists yet).
- [x] Report the number of boxes and animations in each dump, the poster's measured sizes (`總市值` label, the value, the decimals, the week capsule: font size, weight, line height, letter spacing, colour) and the card's padding and radius. Nothing is committed (the folder is git-ignored).

### Task 5: R2 One view loader for the page and the screen [Sonnet]

**Files:**
- Create: `lib/views/dashboard.ts`
- Modify: `app/page.tsx`

**Interfaces:**
- Produces: `loadDashboardView(supabase: SupabaseClient, today: string): Promise<DashboardView | DataError>`, where `DashboardView` holds every value `app/page.tsx` now computes before its JSX (the allocation data and portfolio, the total, the value line and glow, the milestone, the rule board items and tone, the risk report or its DataError, the workbench and flags, the coming week, the donut split, the windfall plan, the plan rows, the last simulation and attribution). Each section keeps its own DataError as the page does now.
- The page becomes: `requireSession`, `loadDashboardView`, then the same JSX reading from the view. Nothing it renders changes.

- [x] **Step 1:** `ios/tests/fidelity.sh measure / dashboard` before the change (Task 4's run counts if nothing changed since).
- [x] **Step 2: Move** the loads and derivations into `lib/views/dashboard.ts`; the page reads the view.
- [x] **Step 3: Verify** `npm test`, `npm run typecheck`; measure again: every `dump-*.json` equal to Step 1's apart from `at` (`diff` prints nothing else) and the screenshots equal (`swift ios/tests/diff.swift` score 0 on each pair; for a pair over 0, check out Step 1's commit and measure it a second time: a block that also differs between those two runs is the glass's highlight, not a change).
- [x] **Step 4: Commit** `Dashboard: one view loader for the page and its screen model`.

### Task 6: R3 The dashboard's screen model [Sonnet]

**Files:**
- Create: `lib/native/screens/dashboard.ts`, `lib/native/screens/dashboard.test.ts`, `lib/native/screens/demo.ts` (demo `DashboardView` values, from the e2e demo seed's figures or invented, never Hugo's)
- Modify: `lib/native/registry.ts` (`NATIVE_SCREENS` gains the dashboard), `lib/native/outputs.ts` (fixture `screen-dashboard.json`), then `npm run native:gen`

**Interfaces:**
- Consumes: `loadDashboardView`, `DashboardView` (Task 5); `ScreenContext`, `ScreenParts`, `displayStrings` (phase 0); `posterLine` is not needed: charts are by key.
- Produces: `buildDashboard(view: DashboardView): DashboardBody` (pure); `dashboardTop(): ShellTop`; the registry entry `{ id: 'dashboard', pattern: '/', build }` whose `build` loads the view and returns `{ top: dashboardTop(), body }`, the body `{ problem: { table, detail } }` when the view is a DataError (the page's DataProblem tile).
- `DashboardBody`, decided here and mirrored field for field in Task 7:
  - one field per section, in page order: `poster`, `rules`, `risk`, `watchlist`, `week`, `donut`, `windfall`, `plan`, `updates` (`monteCarlo`, `attribution`, each optional); a section the page shows as Unavailable is `{ unavailable: { text, a11y } }`;
  - every string as the page prints it (zh, through the page's own lib/format and lib/i18n calls); `a11y` for its aria-label (bi()); a link as `{ label, href }`;
  - colours by name, never hex: `tone` (`up`, `down`, `flat`, `alert`, `watch`, `info`, `ok`), a class's line as `line: '<class key>'`, `direction: 'redUp' | 'greenUp'`;
  - the poster: `label`, `value: { whole, decimals, a11y }` as PosterValue splits it, `week: { text, tone, a11y } | null` as WeekCapsule shows it, `glow: { tone, k }` as Hero sets its CSS variables, `ring` (the milestone's label, or null), `chart: 'poster'`;
  - a chart the page hands to the shell: `{ chart: '<data-native-chart key>', a11y }`; the donut, which the web draws itself: `{ slices: [{ key, label, share, line, target }], a11y }` as AllocationDonut receives them;
  - the alert tiles as components/alert-tiles.tsx receives them (`items`, `tone`), with zh strings; facts as components/facts.tsx receives them (`label`, `value`, `note`, `tone`), with zh strings.
- The in-page banners are not in the body: inside the shell the page hides them (`html[data-shell-next] .guide`) and the bell carries them.

- [x] **Step 1: Write the failing tests** with the demo view:
  - `buildDashboard(DEMO_DASHBOARD_VIEW).poster.label === '總市值'`, and its `value.whole` and `value.decimals` are what `PosterValue` prints for the demo total;
  - `dashboardTop()` deep-equals `{ title: null, statusBar: 'light', back: false, actions: [account, search, notifications, refresh], segments: null }`, each action as the bridge reads it off the hero (`key`, `symbol`, `label` = the aria-label, `sheet` for account and search, `placement: 'leading'` for account);
  - every string in `displayStrings(body)` has no Latin letters except tickers and units the page shows (the 'Chinese only' rule);
  - a view whose risk is a DataError gives `risk: { unavailable: { text: '風險值…' } }` with the page's wording;
  - the fixture: `nativeOutputs()['ios/LongViewKit/Tests/LongViewCoreTests/Fixtures/screen-dashboard.json']` is the envelope of the demo body with `at: '2026-01-01T00:00:00.000Z'` and `shell.top` equal to `dashboardTop()`.
- [x] **Step 2: Run** `npm test` → FAIL.
- [x] **Step 3: Implement** the builder and the registry entry; `npm run native:gen`.
- [x] **Step 4: Verify** `npm test` (the drift test included), `npm run typecheck`; with `next dev` and the simulator signed in, a debug build launched with `-LVNative all` logs `native: model dashboard ok` (the screen is not built yet, so the web page still shows).
- [x] **Step 5: Commit** `Native: the dashboard's screen model`.

### Task 7: R4 The dashboard's Swift model [Sonnet]

**Files:**
- Create: `ios/LongViewKit/Sources/LongViewCore/Screens/DashboardBody.swift`, `ios/LongViewKit/Tests/LongViewCoreTests/DashboardBodyTests.swift`

**Interfaces:**
- Consumes: `DashboardBody` (Task 6), the fixture `screen-dashboard.json`.
- Produces: `public struct DashboardBody: Decodable, Equatable, Sendable` and its nested types, field for field with the TypeScript type (optional where it has `| null` or `?`; a section as an enum `Section<T> { case shown(T), unavailable(Unavailable) }` decoded by the presence of `unavailable`); `public struct Problem` for the DataError body.

- [x] **Step 1: Write the failing test:** `ScreenEnvelope<DashboardBody>` decodes `screen-dashboard.json`; `body.poster.label == "總市值"`; `shell.top.statusBar == "light"`; `body.poster.chart == "poster"`.
- [x] **Step 2: Run** `swift test --package-path ios/LongViewKit` → FAIL.
- [x] **Step 3: Implement** the types.
- [x] **Step 4: Verify** `swift test` passes; push: the core job is green.
- [x] **Step 5: Commit** `LongViewCore: the dashboard's model in Swift`.

### Task 8: Shared native components [Sonnet]

**Files:**
- Create: `ios/Native/Components/Card.swift` (a section's card and its head: title, the link at its right), `AlertTilesView.swift` (icon, code, name, figure, a gauge against the limit, chips; components/alert-tiles.tsx), `FactsView.swift` (components/facts.tsx), `InfoButton.swift` (ⓘ: `context.info(text)`), `KeyframePlayer.swift` (plays an `LVAnimation`'s `frames` on a view: opacity, translate in pt / em / percent, scale, clip from the right, inset; the delay and the curve; Reduce Motion), `ProblemTile.swift` (the data-problem alert tile), `UnavailableLine.swift`
- Run: `ruby ios/project.rb`

**Interfaces:**
- Consumes: `Tokens`, `Direction`, `Motion`, `.lv(...)`, `LVAnimation` (phase 0); the R1 dump (Task 4) for every size.
- Produces: `Card(title: String, link: Link?, content:)`, `AlertTilesView(items: [AlertItem], tone: String)`, `FactsView(facts: [Fact])`, `InfoButton(text: String, a11y: String)`, `.keyframes(_ animation: LVAnimation, playing: Bool)` (a view modifier), `ProblemTile(problem: Problem)`, `UnavailableLine(unavailable: Unavailable)`; the item types are the ones Task 7 decodes.
- Rules: every size is a rem multiple read from the dump (`rem * 0.875`), every colour a token, every tap target at least 44 pt, every string from the model, VoiceOver reads `a11y`.

- [x] **Step 1:** For each component, find its boxes in `dump-light-large.json` and write the sizes down in the component's doc comment (selector → rem).
- [x] **Step 2: Implement** the components; a `#Preview` for each with values from the fixture.
- [x] **Step 3: Verify** the app builds (Xcode, then push: build green, look unchanged: nothing uses them yet).
- [x] **Step 4: Commit** `Native: the shared components, measured from the page`.

### Task 9: R5 The dashboard screen [Sonnet]

**Files:**
- Create: `ios/Native/Screens/Dashboard/DashboardScreen.swift`, `PosterView.swift`, `RuleBoardSection.swift`, `RiskSection.swift`, `WatchlistSection.swift`, `ComingWeekSection.swift`, `DonutSection.swift`, `WindfallSection.swift`, `AgainstPlanSection.swift`, `UpdatesSection.swift`
- Modify: `ios/Native/Host/NativeScreens.swift` (`built` gains `"dashboard"`, `view(for:)` builds `DashboardScreen`)
- Run: `ruby ios/project.rb`

**Interfaces:**
- Consumes: `DashboardBody` (Task 7), the components (Task 8), `NativeContext` (Task 2), `NativeChartView` and `NativeChartSpec` (ios/Shell/NativeCharts.swift), `Motion`.
- Produces: `DashboardScreen(body: DashboardBody, context: NativeContext)`.
- Decisions:
  - The poster runs under the status bar and the navigation bar (`ignoresSafeArea` at the top), its glow and colours from `glow` and `direction`; the value, its decimals, the week capsule and the label sized from the dump.
  - One-time motions follow the page: the intro (`Motion.heroGlow`, `heroValue`, `heroDecimals`, `heroChartSvg`, `heroDot`, `heroDotAfter`) plays when `context.play` holds `intro`, starting when `context.introAllowed` turns true; the ring (`Motion.heroRing`) when it holds `milestone`. The haptic is the page's (its ring posts it), never a second one.
  - Charts the page hands over: `NativeChartView(spec:)` from `context.charts[key]`, its frame from the dump; until the page has handed the spec, the chart's place is empty, as on the page. The poster's spec is the page's, `reveal` included (the page decided the intro); its view goes in when `context.introAllowed` turns true, so its own reveal (already `Motion.heroChartSvg`'s curve, 0.9 s after 0.26 s) starts with the rest of the intro.
  - The VaR card's choice (the toggle between its series) is pressed on the page too (`context.press`), and its chart follows the page's next hand-over; its details fold opens as `<details>` does, with `Motion.ruleFoldSummaryAfterTransform` on the chevron.
  - The donut: Swift Charts `SectorMark` from `donut.slices`, inner radius, angular gap and target ring measured from the dump.
  - Taps: links call `context.open(href)`; ⓘ calls `context.info`.
  - `context.anchor == "value-at-risk"` scrolls to the VaR card when the screen goes up (`ScrollViewReader`).
  - Pull to refresh: `.refreshable { await context.refresh() }`, its spinner white over the poster as the page's.

- [x] **Step 1: Implement** the screen section by section, comparing each with its web screenshot in the simulator (`-LVNative dashboard` against `-LVNative web`) as it is built.
- [x] **Step 2: Verify** the app builds; `ios/tests/fidelity.sh compare / dashboard`: every pair under `--max 0.02`, or each failing block listed with its cause in the commit message for Task 12 to judge; push: build green, look unchanged (config `native_app` is empty in the stand-in).
- [x] **Step 3: Commit** `Native: the dashboard screen`.

### Task 10: R6 Behaviours around the screen [Sonnet]

**Files:**
- Modify: `ios/Native/Host/NativeLayer.swift`, `ios/Shell/ShellViewController.swift`, `ios/Native/Screens/Dashboard/*` as needed

Each item is checked in the simulator against the web page doing the same, and recorded in the F6 checklist below:
- [x] The cover: on a cold launch the opening cover lifts when the page has opened and the dashboard's model is in hand (or failed), never later than today's failsafe; the intro starts as it lifts, as on the page.
- [x] The data toast: on a cold launch it slides in and out over the native dashboard exactly when the page's does (mirrored from the state), with its text and its ✕.
- [x] A refresh run (the bar's ↻): the page runs it as today; when it finishes the page is read again, its `at` advances, and the native model is fetched again.
- [x] Pull to refresh: the page is read again (`window.longview.refresh()`), then the model; the spinner as the page's.
- [x] A link out (a tile, a section's link, a ticker): the page opens it; the native screen lowers when the page's state says it is there, never before.
- [x] Back to the dashboard from a page opened from it: the native screen goes up when the page's state arrives; the swap does not show.
- [x] A swipe from the left edge where the page could go back: the same as on the page (go back), or Hugo's decision recorded if it cannot be matched (ask before Task 12).
- [x] The app back after `Timing.resume` away: the model fetched again with the pages.
- [x] Signed out in the meantime (a 401): the native screen lowers; the page shows sign-in on its next step, as today.

- [x] **Commit** `Native: the dashboard's behaviours match the page's`.

### Task 11: F4 parity on the Mac [Haiku]

- [x] Run `ios/tests/fidelity.sh compare / dashboard` and read `report.md`'s F4 lines: every display string of the model appears in the web dump's texts, and the debug log has no `F4: top differs` (NativeLayer compares the model's `shell.top` with the page's state for the same path and logs a difference in DEBUG builds; add that line to NativeLayer if Task 2 did not).
- [x] Report the lists; a missing string goes back to Task 6's implementer.

### Task 12: R7 The fidelity gate [Opus, the fidelity-judge agent]

- [x] F1 colours: no colour literal in `ios/Native/Screens/Dashboard` or `ios/Native/Components` (`grep -nE "Color\(red|#[0-9A-Fa-f]{6}|UIColor\(red" ` prints nothing); every colour a `Tokens`/`Direction` member.
- [x] F2 type: each text's size, weight, line height and letter spacing equal to the dump's, as rem multiples; at AX5 the tiles reflow as the page's.
- [x] F3 motion: the `motion/pairs/` images, frame by frame through the intro, the ring, the toast and the fold: the same state at the same millisecond, within one 100 ms step; with Reduce Motion, both instant.
- [x] F4 words: Task 11 clean.
- [x] F5 layout: every pair of `compare` under `--max`, and the side-by-side and blend images looked at: no visible difference outside the allow list (antialiasing at glyph edges).
- [x] F6 behaviour: every item of Task 10 checked.
- [x] Verdict: pass, or a fix list (file, what differs, the dump or frame that shows it) back to the implementer of Task 8, 9 or 10, then judged again.
  - Done in four judgings. The fourth (2026-12-24) left five visible defects; four were fixed in round 4 and measured against the page. The fifth (AX5 VT `0A,`) and every gap under 1 pt are known differences, by Hugo's ruling of 2026-12-17. The list is in the pull request.

### Task 13: R8 Record, the cloud e2e, the pull request [Haiku, then Opus]

- [x] [Haiku] `docs/CODEMAP.md` rows for `lib/views/`, `lib/native/screens/`, `ios/Native/Host/`, `ios/Native/Components/`, `ios/Native/Screens/`, `ios/tests/fidelity.sh`; the boxes of this plan ticked.
- [x] [Opus] Push the branch; ask Hugo to open a cloud session and paste the e2e prompt from docs/native-handoff.md (it runs `npm run test:e2e` on this branch: TEXT_REPORT and screenshots of every page unchanged, 'Chinese only' green), and the shell bench (`E2E_DRIVER=bench.mjs npm run test:e2e`, the branch against main: CLAUDE.md asks it of a change to the shell's bridge); fix what it finds.
- [x] [Opus] Open the pull request to main (whole-branch review first, superpowers:requesting-code-review); in it, what only Hugo's phone can show.
- [ ] Hugo installs the build (ios/install.sh), uses it a week with `native_app.screens = ["dashboard"]` (Supabase → config row `native_app`, or the SQL in docs/native-handoff.md), and keeps or rolls back (set it to `[]`).

## F6 checklist: the dashboard 儀表板行為清單

| # | Behaviour | Web page | Native | Checked |
| --- | --- | --- | --- | --- |
| 1 | Cold launch: cover, then the poster's intro once per new data date | Intro starts when the splash gets `.leaving` (stamped in the page by a DEBUG user script) | Starts on the bridge's `leavingAt` (the page's own epoch ms of `.leaving`): the native timeline's origin was 36, 30, 22, 0 and 5 ms from the page's `.leaving` stamp in five cold launches, though the message arrived 62 ms to 19 s after it (stamps.log: `page splash leaving`, `native intro message arrived`, `native intro origin`) | [x] |
| 2 | Data toast on a cold launch: in, three seconds, out; ✕ closes it | Injected `.data-toast`: in, `.leaving` (250 ms, then unmounted), ✕ removes it at once | `toast`, `toastleave`, `toastclose` steps, recorded (act-toast): slide in within 2 samples (0.1 s), the leaving slide within 3, ✕ gone in one sample; the page's likewise (leaving within 2). Offsets between the launches are not comparable | [x] |
| 3 | Milestone ring once per NT$100,000 step, with one success haptic | `ring` step: ring span and `data-milestone` staged; the ring plays | Staged with a DEBUG override (`context.debugRing`) beside the page's `data-milestone` (play from the bridge): the ring plays (act-ring: seen 3.4-3.8 s on native, 2.8-3.0 s on the page at 0.2 s sampling; separate launches); haptic not checked (no listener in the staged page) | [x] |
| 4 | ↻ refresh run, then the new figures | ↻ presses the page's control; `at` advances | Page `at` advanced, `load /` fired, model newer than the page's `at` (look trace) | [x] |
| 5 | Pull to refresh, white spinner over the poster | `longview.refresh()` reads the page again | `pullrefresh` step (the screen's `.refreshable` body): page read again, then the model fetched again; spinner not checked (Task 12) | phone only |
| 6 | Bars: transparent over the poster, the tab bar draws in on scrolling down | | | [x] |
| 7 | 帳號 and 搜尋 open their sheets; 🔔 shows what waits, 稍後再說 | Bar buttons are the shell's: `bar account`, `bar search` open their sheets over the page; `bar bell` opens the page the bell's first line leads to | Same over the native screen (act-row7: sheets open, `bar closesheet` closes them; act-bell: `bar bell` lowered the native screen and the Holdings page, which the rule warning leads to, showed; nothing pressed there). 稍後再說 not pressed: it writes a dismissal (the dividend banner's row, written once by a mistaken step, was deleted with Hugo's agreement); `bar` and `tapax` now press only allow-listed read-only controls | [x] |
| 8 | Each link and tile opens its page; back returns to the dashboard | Link opens its page; back returns | `open /holdings`: screen lowered on the page's state, never before; `open /`: raised 90 ms after the state, kept model not older than the page's `at`, built in 0.35 s (page's dashboard shows meanwhile) | [x] |
| 9 | VaR card: the toggle, its line, the details fold | `tapax 1 個月` switches the VaR lens; `tapax 分布圖與組成` opens its details | Same on the native pills and fold (act-row9-10): both show 1 個月 and the fold open; ax dumps before and after | [x] |
| 10 | Rule board: the tiles, the fold and its chevron | `tapax 規則` opens the rule fold, its tiles show | Same on the native fold (act-row9-10, act-folds): the chevron turns, tiles show; the native gauge bars look thicker than the page's in `act-folds/pairs/3.png` (Task 8/9) | [x] |
| 11 | `/#value-at-risk` opens at the VaR card | | | [x] |
| 12 | Dark mode, and green-up (Sectors' setting), switched while on screen | System appearance switched while on screen (`sim ui appearance dark`, back to light), page theme set to 自動 | Native colours followed at once (act-row12 pair 6); the page's own CSS stayed light for the 3 s after (its 自動 resolves at `theme()` time). Green-up not tried: it would change the real Sectors setting | [x] |
| 13 | Dynamic Type at AX5: the tiles reflow as the page's | | | [x] |
| 14 | Reduce Motion: every animation instant | `sim spawn defaults write ... ReduceMotionEnabled` on, off again after; `prefers-reduced-motion` true | Both sides: `ax-N.json` `reduceMotion` true; toast in and out within one 0.2 s sample on both (act-reduce); ring recorded, not analysed | [x] |
| 15 | VoiceOver reads each tile's accessible name, in the page's order | 58 names in DOM order (includes the bar's own controls and three ⓘ 'How it works' buttons) | 61 elements from the accessibility tree (`axdump`): the 29 shared names in the page's order (one repeated 規則); native-only are plain text lines and table cells; the page's three ⓘ buttons are NOT in the native tree (see the fix report) | [x] |
| 16 | The left-edge swipe where the page can go back | WKWebView's back swipe (canGoBack true on return) | No back swipe, by Hugo's decision D13 (2026-12-05): like the first screen of an iPhone tab, tabs move with the tab bar; a known difference from the page | [x] |
| 17 | Offline or a server error: the web dashboard shows | Cold launch with the model fetch failing (`FAIL=401|500|offline`) | All three: the native screen never came up, the dump after is the web page's (act-fail401, act-fail500, act-failoffline). Mid-run 401: `fake 401` as before | [x] |
