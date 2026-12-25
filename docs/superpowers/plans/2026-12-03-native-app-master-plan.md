# Native iOS App: Master Plan and Work Allocation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement each phase plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace every web-drawn screen of the iOS app with a native SwiftUI screen that looks, moves and reads exactly like today's page, one screen at a time, with the web view as the fallback throughout.

**Architecture:** A strangler inside the existing UIKit shell: each tab's host shows either a `UIHostingController` (a native screen built and switched on in config `native_app`) or the one `WKWebView`. Figures and words come from per-screen JSON screen models the server builds with the page's own code; only what the browser computes while Hugo types is ported to Swift, against fixtures the TypeScript writes. Colours and motion are generated from app/globals.css; type and layout are measured from the page in the simulator.

**Tech Stack:** Next.js 16 route handlers (TypeScript, `tsx --test`), Supabase; Swift 6 toolchain in Swift 5 mode, SwiftUI and Swift Charts on iOS 26, UIKit shell; Swift package `ios/LongViewKit` (`swift test`); GitHub Actions "iOS shell build" (simulator build and look screenshots).

**Spec:** [docs/prd/12-native-app.md](../../prd/12-native-app.md). Phase plans: [phase 0](2026-12-03-native-phase-0-foundation.md) (built), [phase 1](2026-12-03-native-phase-1-dashboard.md) (next). Phases 2–6 are planned by Opus at the start of each phase, from the recipe below, with superpowers:writing-plans.

## Global Constraints

- CLAUDE.md applies in full; these lines repeat the ones a native task meets most.
- iOS 26.0 deployment target; Swift language mode 5; no third-party Swift packages; free signing, no capability a paid account needs.
- A native screen's colours and radii only from `ios/Native/Theme/Generated/Tokens.swift`; durations, delays, curves and keyframes only from `ios/Native/Theme/Generated/Motion.swift`; both written by `npm run native:gen` and never edited by hand.
- Type: `rem` = the body text style's point size (`UIFont.preferredFont(forTextStyle: .body).pointSize`, 17 pt at the default text size, 53 at AX5, as the page's `rootFontPx`; `@Rem` in `Typography.swift`; Hugo's decision D11, 2026-12-05); every size is a measured rem multiple; figures SF Rounded with monospaced digits where the web uses `ui-rounded` / `tabular-nums`.
- Every visible word and figure comes from the screen model (`/api/native/v1/screen`); Swift formats nothing a user reads (no `NumberFormatter`, no `Date.formatted` on screen).
- UI text in 繁體中文 only; English only in `a11y` (VoiceOver) strings, code and docs.
- Taps at least 44 pt; phone first; warnings as alert tiles; few words.
- A figure is computed in TypeScript (lib/models) or not at all; Swift holds only the Part 2 ports, each with fixture tests.
- No step changes how the web app or the shell's existing parts look or move; a refactor the API needs leaves e2e text and screenshots and the look job's screenshots identical, apart from what two runs of main already differ by (clock times, the moment the data toast or the streamed banner is caught, the glass's highlights): compare against a second run of main, never against nothing.
- Screenshots and spec dumps from Hugo's real data stay in `ios/tests/fidelity/out/` (git-ignored); commits carry demo data only.
- After a change under `ios/`, the "iOS shell build" workflow must pass before the pull request; `ruby ios/project.rb` when a Swift file is added or removed (it rewrites the project's ids: commit the whole regenerated project).
- Bash scripts run on the Mac's bash 3.2 (`${name}` next to Chinese text, no bash 4 features).
- One pull request per phase task group, to main, opened without asking once tested and pushed; Hugo merges.
- Until Phase 5 the web view stays the router under the native layer (spec, "Strangler inside the shell"): a native screen goes up and down on the page's state, borrows the charts the page hands over, and leaves the bars, the bell, sheets and the theme to the page underneath.
- The e2e suite (tests/e2e/run.sh) runs only in a cloud session (Linux, as root): on the Mac the web side is checked with `npm test`, `npm run typecheck` and the fidelity dumps (a refactor leaves the page's dump identical); each phase ends with an e2e run in a cloud session (the prompt is in docs/native-handoff.md).

## Review Focus

- A web page and its native screen disagree on a figure after a save: the native cache must drop the screen model of every path an action touches (the action's answer names them), never show a stale figure.
- The session expires while the app is in the background: the next native request gets 401 and the app shows the web sign-in, then returns to the same path; it must never loop or show an empty screen.
- Dynamic Type at the largest sizes: rem scaling must reflow tiles exactly as the web page does (two to a row until the web drops to one), checked at AX5 in the fidelity run.
- Dark mode and the green-up convention (Sectors page setting): colours must switch with the trait and with `direction` in the screen model, without a relaunch.
- Offline or a 500: the screen falls back to the web view for that path (which shows its own error page), never a blank native screen.

---

## Who does what 分工

| Role | Model | Agent (`.claude/agents/`) | Does | Never does |
| --- | --- | --- | --- | --- |
| Orchestrator | Opus (main session, Max thinking) | — | reads the phase plan, dispatches each task to its agent, runs the gates, writes the next phase's plan, talks to Hugo | writes screen code itself beyond a one-line fix |
| Implementer | Sonnet | `native-implementer` | a plan task end to end with TDD: screen model builders, view loaders, SwiftUI screens and components, Part 2 ports, endpoints, shell wiring | changes a token, a motion value or a word by hand; adds a dependency |
| Chore | Haiku | `native-chore` | `npm run native:gen`, fixtures, spec dumps and screenshots, project regeneration, CODEMAP/docs rows, string and checklist tables | decides a design question; edits Swift logic |
| Reviewer | Sonnet | `native-reviewer` | after every task: spec compliance, then code quality, against the plan and CLAUDE.md | approves its own implementer's shortcut (it reports, the implementer fixes) |
| Fidelity judge | Opus | `fidelity-judge` | each screen's gates F1–F6: reads the diff report, the side-by-side and blend images, the motion recordings, ticks the behaviour checklist; verdict pass / fix list | passes a screen with any visible difference not in the allow list |

Rules of the loop (superpowers:subagent-driven-development, unchanged):

1. One task at a time per file area; independent tasks in different areas may run in parallel (superpowers:dispatching-parallel-agents), never two tasks on the same file.
2. Every task: implementer (model from the task's tag) → reviewer → fixes by the same implementer → reviewer again until clean → commit.
3. Every screen: after its tasks, the fidelity judge; a fix list goes back to an implementer; the judge looks again.
4. Every phase: Opus reviews the whole branch (superpowers:requesting-code-review), opens the pull request, and asks Hugo to try the build on his phone before the screen ids go into config `native_app`.
5. The ponytail skill (full) is in every implementer's prompt: the smallest change that fully solves the task.
6. Tags in the phase plans: **[Haiku]**, **[Sonnet]**, **[Opus]** name the model for the implementer of that task; untagged tasks are Sonnet.

## Phases 階段

| Phase | Plan | Screens | Gate |
| --- | --- | --- | --- |
| 0 Foundation | [phase 0](2026-12-03-native-phase-0-foundation.md) | none (nothing visible changes) | `npm test`, typecheck, "iOS shell build" green, look screenshots unchanged |
| 1 Dashboard | [phase 1](2026-12-03-native-phase-1-dashboard.md) | `/` | F1–F6; a week on Hugo's phone with `native_app.screens = ["dashboard"]` |
| 2 Holdings tab | written at its start | see inventory | F1–F6 per screen; fixtures both sides |
| 3 Performance and Allocation | written at its start | see inventory | same |
| 4 The rest | written at its start | see inventory | same |
| 5 Sign-in and launch | written at its start | `/login`, the cover, reminders, widget | F1–F6; a week of use |
| 6 SwiftUI root (optional) | only if Hugo asks | — | bars identical to UIKit's, or not done |

## The screen port recipe 每一頁的移植步驟

Every screen in Phases 1–4 is these tasks, in order. `<id>` is the screen id (`dashboard`, `holdings`, …), `<Name>` its Swift name.

**R1 [Haiku] Measure.** With `next dev` on the Mac and the shell in the simulator (`-LVNative web`), run `ios/tests/fidelity.sh measure <path> <id>`: the spec dump (every visible box, its text, font, colours, radius, padding, and every running animation's keyframes and timing, from the real WKWebView), and screenshots light, dark, and at AX5, into `ios/tests/fidelity/out/<id>/web/`. Also the e2e stand-in's demo-data dump in the cloud when the screen model's fixture needs it.

**R2 [Sonnet] Share the derivation.** Move the page's reads and derived values into `lib/views/<id>.ts` (`load<Name>View(supabase, today) → <Name>View`), used by both the page and the builder. The page's output must not change: its fidelity dumps equal and its screenshots identical before and after (on the Mac), then the phase's cloud e2e shows the same text and screenshots as main (docs/native-handoff.md). Skip when the page already reads one loader.

**R3 [Sonnet] Screen model.** `lib/native/screens/<id>.ts` exports `build<Name>(view, ctx) → <Name>Body` (pure) and registers `{ id, pattern, load }` in `lib/native/registry.ts`. Tests with demo values: every string equals what the page shows (`displayStrings` ⊂ page text in `lib/native/parity.ts` terms), `shell.top` equals the page's ShellTop. The test writes `ios/LongViewKit/Tests/LongViewCoreTests/Fixtures/screen-<id>.json` through `npm run native:gen`.

**R4 [Sonnet] Swift model.** `ios/LongViewKit/Sources/LongViewCore/Screens/<Name>Body.swift`: `Decodable` structs mirroring `<Name>Body`; a test decodes the fixture.

**R5 [Sonnet] Native screen.** `ios/Native/Screens/<Name>/<Name>Screen.swift` (+ subviews): SwiftUI from the shared components only, sizes from R1's dump as rem multiples, motion from `Motion`, every string from the model; register it in `NativeScreens`.

**R6 [Sonnet] Part 2 and actions** (only when the screen has a form or a button that saves): port each browser computation to LongViewCore with fixtures from the TypeScript original; add `action/<name>` endpoints that call the same shared function as the page's server action; the cache drops the paths the answer names.

**R7 [Opus] Fidelity gate.** `ios/tests/fidelity.sh compare <path> <id>` (native vs web, light, dark, AX5) → diff report and images; F4 parity in the e2e run; the F6 checklist (in the phase plan, per screen). Verdict pass, or a fix list back to R5/R6.

**R8 [Haiku] Record.** CODEMAP row, the screen's checklist ticked in the phase plan, the screen id ready for `native_app` (Hugo switches it on after trying it).

## Inventory 全部頁面

Lines = page.tsx today. Forms move with their screen (R6). "Browser computes" = Part 2 ports (fixtures).

| Phase | Route | Lines | Forms and sheets | Browser computes |
| --- | --- | --- | --- | --- |
| 1 | `/` | 631 | bar: account (sheet), search (sheet), notifications, refresh; the bell's 稍後再說 / 略過 | — (VaR toggles: both series in the model) |
| 2 | `/holdings` | 766 | ＋ menu (trade, asset, cash flow, security); views (segments) | — |
| 2 | `/holdings/new` | 14 | trade-form.tsx | fx, portfolio, valuation, validation (trade what-if) |
| 2 | `/holdings/[id]` | 70 | trade edit | as above |
| 2 | `/holdings/chart/[ticker]` | 152 | — | price-history (chart ranges: all in the model) |
| 2 | `/assets/new`, `/assets/[id]` | 35, 61 | asset-form.tsx | valuation, validation |
| 2 | `/cash-flows/new`, `/cash-flows/[id]` | 76, 54 | cash-flow-form.tsx | fx, positions, splits, valuation, validation |
| 2 | `/securities/new`, `/securities/[ticker]` | 75, 95 | security-form.tsx, split-form.tsx | validation |
| 2 | `/valuation` | 492 | forms.tsx | validation |
| 2 | `/history` | 47 | — | — |
| 2 | `/red-flags` | 382 | forms.tsx | red-flags |
| 3 | `/performance` | 627 | — | performance (chart periods: all in the model) |
| 3 | `/attribution` | 344 | — | — |
| 3 | `/costs` | 1053 | forms.tsx | validation |
| 3 | `/allocation` | 462 | targets-form, assumptions-form, auto-cma-form | cma, auto-cma, validation |
| 3 | `/allocation/assumptions`, `/allocation/targets` | 274, 39 | as above | as above |
| 3 | `/look-through` | 289 | forms.tsx | look-through |
| 3 | `/sectors` | 313 | forms.tsx | sectors |
| 3 | `/stress` | 424 | — | — |
| 3 | `/frontier` | 308 | forms.tsx | frontier |
| 4 | `/volatility` | 344 | forms.tsx | events, news, volatility |
| 4 | `/plan` | 289 | plan-form.tsx | projection, validation |
| 4 | `/timeline` | 321 | forms.tsx | timeline |
| 4 | `/monte-carlo` | 501 | forms.tsx | monte-carlo |
| 4 | `/windfall` | 424 | forms.tsx | windfall, validation |
| 4 | `/regression`, `/regression/factors` | 463, 281 | forms.tsx | validation |
| 4 | `/capm` | 246 | forms.tsx | validation |
| 4 | `/rules`, `/proposals` | 168, 40 | forms.tsx | validation |
| 4 | `/notifications` | 235 | schedule-form.tsx; the shell's reminder choices | validation |
| 4 | `/data` | 585 | — | — |
| 4 | `/import` | 32 | import-wizard.tsx (CSV read, mapping, plan) | csv/*, fx, portfolio, valuation, validation |
| 4 | `/account` | 92 | appearance, sign-out (sheet) | — |
| 4 | `/search` | 23 | search-box.tsx (sheet) | search-index |
| 5 | `/login` | 21 | login-form.tsx | — |
| — | `/risk`, `/securities` (redirects: the router follows them to `/#value-at-risk` and `/holdings#securities`) | 6, 7 | — | — |

Charts: the poster line and the performance bars are already Swift Charts (lib/native-chart.ts → ios/Shell/NativeCharts.swift); every other ECharts chart becomes a Swift Charts view fed the same series and the same colours, measured in R1 (donut slices, axis ticks, label positions) and judged in R7 like any other box.

## Risks 風險

| Risk | Answer in the plan |
| --- | --- |
| WebKit and SwiftUI draw text slightly differently | measure in the simulator's own WKWebView (R1), compare in the same simulator (R7); the diff tool scores blocks, not single pixels, and Opus judges what remains |
| A figure computed twice drifts | figures only in TypeScript; Swift has only fixture-tested ports of what the browser computes today |
| Two sessions rotate one refresh token apart | one cookie jar, every `Set-Cookie` written back (LongViewCore `APIClient`, tested) |
| A native screen breaks on Hugo's phone | config `native_app` switches it off at the next launch; any native error falls back to the web view |
| The shell's look changes by accident | the look job's screenshots before and after every change under `ios/Shell` |
| Scope grows | no new features until Phase 5 is done; G05 (ticker lookup) is its own later step |
