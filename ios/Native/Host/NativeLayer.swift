import LongViewCore
import os
import SwiftUI
import UIKit
import WebKit

/// The native screens over the web view (docs/prd/12-native-app.md, "Strangler inside the shell"): one goes up
/// when the page's state says the web view is on a path the router draws natively and its model is in memory,
/// and comes down when the page leaves. The web view keeps routing, and keeps the bars, the bell, the sheets
/// and the theme; the rule that decides is `NativeLayerRule`.
@MainActor
final class NativeLayer {
    let context = NativeContext()
    /// A screen went up, or its model failed: the cover may be ready to lift.
    var onReady: (() -> Void)?

    private let api: APIClient
    private let cache = ScreenCache()
    private let override: NativeRouter.Override
    private let log = Logger(subsystem: "longview", category: "native")
    /// Nil until boot answers, and after it fails: everything is the web view.
    private var router: NativeRouter?
    private var models: [String: NativeLayerRule.Model] = [:]
    /// The fetch running for a path: a second ask waits for it instead of starting another.
    private var fetching: [String: Task<Void, Never>] = [:]
    /// The page's `at` when a path's model failed, to fetch it again once the page moves on.
    private var failedAt: [String: String] = [:]
    private var raised: (path: String, controller: UIHostingController<AnyView>)?
    private var raising = false
    private var targeted: (host: TabHost, scroll: UIScrollView)?
    /// The opening cover is gone: a model arriving now is a late one.
    private var released = false
    /// When the shell first heard the page say `opened` (or not say, which counts as opened).
    private var openedHeardAt: Date?
    /// The path whose late model found the page moving: it stays web until the path changes.
    private var declined: String?
    private var lastPath: String?
    /// The render instant the page last said (`ShellState.at`), to tell a new one while the screen shows.
    private var lastAt: String?
    private var state: ShellState?
    private weak var host: TabHost?
    private weak var web: WKWebView?
    #if DEBUG
    private var tops: [String: NativeTop] = [:]
    private var topsChecked: Set<String> = []
    #endif

    init(root: URL, override: NativeRouter.Override) {
        api = APIClient(root: root, jar: WebCookieJar())
        self.override = override
        context.reload = { [weak self] in
            guard let self, let path = self.state?.path else { return }
            await self.load(path).value
        }
    }

    /// Which paths are native, from the server (`/boot`); any failure leaves everything web.
    func boot() async {
        do {
            let boot = try await api.boot()
            router = NativeRouter(built: NativeScreens.built, screens: boot.screens, available: boot.available, override: override)
            models = models.filter { if case .failed = $0.value { false } else { true } }
            log.info("native: boot ok, built \(NativeScreens.built.sorted(), privacy: .public)")
            apply(late: released)
        } catch {
            router = nil
            apply(late: false)
            log.info("native: boot failed \((error as? APIError) == .signedOut ? "signed out" : String(describing: error), privacy: .public)")
        }
    }

    /// The cold launch's intro follows the page's own clock (`NativeLayerRule.coldIntroOrigin`, Hugo's D17): from its `.leaving`, or from the moment `opened` was heard
    /// less `Timing.leave`; never from the cover. A message after the start (`play`, a `leavingAt` seconds late) neither delays nor restarts it.
    private func allowIntro() {
        guard let origin = NativeLayerRule.coldIntroOrigin(screenUp: raised != nil, started: context.introAllowed, leavingAt: state?.leavingAt, openedHeardAt: openedHeardAt) else { return }
        context.introOrigin = origin
        context.introAllowed = true
        #if DEBUG
        LookStamp.note("native intro allowed")
        LookStamp.note("native intro origin", at: origin.timeIntervalSince1970 * 1000)
        #endif
    }

    /// The page said something (or the web view moved to another place): raise, wait or lower. Idempotent for the same path.
    func follow(state: ShellState, in host: TabHost, over web: WKWebView) {
        self.state = state
        self.host = host
        self.web = web
        // An intro that starts while the app is open (a new render instant) starts now, not at the launch's `.leaving`.
        let render = NativeLayerRule.renderChanged(last: lastAt, now: state.at)
        let dateChanged = render.changed
        lastAt = render.keep
        if openedHeardAt == nil, state.opened != false { openedHeardAt = Date() }
        if let origin = NativeLayerRule.inAppIntroOrigin(allowed: context.introAllowed, wasPlaying: context.play.contains("intro"), nowPlaying: state.play.contains("intro"), dateChanged: dateChanged, now: Date()) { context.introOrigin = origin }
        if context.play != state.play { context.play = state.play }
        if context.toast != state.toast { context.toast = state.toast }
        if context.linkPending != state.pending { context.linkPending = state.pending }
        if context.safeTop != web.safeAreaInsets.top { context.safeTop = web.safeAreaInsets.top }
        allowIntro()
        // As ShellViewController.sayTop tells the page: the safe area at the top plus the bar's one line.
        if let inset = host.view.window?.safeAreaInsets.top, context.barInline != inset + 44 { context.barInline = inset + 44 }
        if state.path != lastPath {
            lastPath = state.path
            declined = nil
            if models[state.path] == .failed { models[state.path] = nil }
        }
        #if DEBUG
        checkTop(state.path)
        #endif
        apply(late: false)
    }

    /// What the rule decides for `path`: a kept model older than the page's `at` counts as still loading (NativeLayerRule.awaiting).
    private func decision(_ path: String) -> NativeLayerRule.Decision {
        let showing = raised?.path == path
        return NativeLayerRule.decide(path: path, router: router, model: NativeLayerRule.awaiting(models[path] ?? .none, pageAt: state?.at, showing: showing), showing: showing)
    }

    /// For the cover: true when the path is not native, the screen is up, or its model failed.
    func ready(for path: String) -> Bool {
        switch decision(path) {
        case .web: return true
        case .wait: return false
        case .show: return raised?.path == path || declined == path
        }
    }

    /// The opening cover has gone.
    func coverGone() {
        released = true
    }

    /// A chart the page handed over (nil: it took it back).
    func chart(_ id: String, _ spec: Any?) {
        // Handed over under the opening cover, the page's own reveal plays unseen (today's shell draws it there): at the lift the line is drawn.
        if var fields = spec as? [String: Any], fields["reveal"] as? Bool == true, !context.introAllowed {
            fields["reveal"] = false
            context.charts[id] = NativeChartSpec(fields)
        } else {
            context.charts[id] = NativeChartSpec(spec)
        }
    }

    /// Back on screen after `away`: every model kept is fetched again once it has been long enough, every failed path at once.
    func resumed(away: TimeInterval) {
        Task {
            // A path that failed is tried again on every resume (the radio may have been asleep); the kept ones after `Timing.resume`.
            let failed = models.filter { $0.value == .failed }.keys
            let kept = ScreenCache.refreshOnResume(away: away) ? await cache.paths : []
            for path in Set(kept).union(failed) { load(path) }
        }
    }

    var scrollView: UIScrollView? { raised?.controller.view.firstScrollView }

    /// The screen's one-time motions are still playing (the DEBUG look run waits them out).
    var motionRunning: Bool { context.motionRunning }

    // MARK: Deciding

    private func apply(late: Bool) {
        guard let state, let host, let web else { return }
        let path = state.path
        if router?.screen(for: path) != nil {
            if let model = models[path] {
                if NativeLayerRule.refetch(model: model, pageAt: state.at) || (model == .failed && NativeLayerRule.retry(failedAt: failedAt[path], pageAt: state.at)) { load(path) }
            } else {
                models[path] = .loading
                load(path)
            }
        }
        switch decision(path) {
        case .web, .wait:
            lower()
        case .show(let id, _):
            if declined == path {
                lower()
            } else if let up = raised, up.path == path {
                if up.controller.parent !== host { attach(up.controller, to: host, over: web) }
            } else if late && !NativeLayerRule.canRaiseLate(atTop: web.scrollView.contentOffset.y <= 0, touching: web.scrollView.isDragging || web.scrollView.isDecelerating, playing: state.playing) {
                declined = path
                lower()
                onReady?()
            } else {
                raise(id: id, path: path)
            }
        }
        target(host, over: web)
    }

    /// The scroll view the bars follow: the screen's while one is up, else the web view's. Set only when it changes (or `force`d: the web view moved).
    func target(_ host: TabHost, over web: WKWebView, force: Bool = false) {
        let scroll = scrollView ?? web.scrollView
        if !force, let kept = targeted, kept.host === host, kept.scroll === scroll { return }
        targeted = (host, scroll)
        host.setContentScrollView(scroll)
    }

    /// Builds the screen from the model kept for `path` and puts it over the web view.
    private func raise(id: String, path: String) {
        guard !raising else { return }
        raising = true
        Task {
            let moved = await build(id: id, path: path)
            raising = false
            // A raise for another path (or a model fetched meanwhile) may have been refused while this one ran.
            apply(late: moved ? false : released)
            onReady?()
        }
    }

    /// True when the page moved to another path before the screen could go up.
    private func build(id: String, path: String) async -> Bool {
        guard state?.path == path, let host, let web else { return true }
        guard let data = await cache.get(path) else {
            // Kept too long: fetched again, the page stays web meanwhile.
            models[path] = nil
            return false
        }
        guard state?.path == path else { return true }
        do {
            let view = try NativeScreens.view(for: id, data: data, context: context)
            log.info("native: model \(id, privacy: .public) ok")
            let root = AnyView(NativeLayerRoot(content: view, context: context))
            if let up = raised, up.path == path {
                up.controller.rootView = root
            } else {
                lower()
                let controller = UIHostingController(rootView: root)
                controller.view.backgroundColor = .clear
                context.anchor = web.url?.fragment
                raised = (path, controller)
                attach(controller, to: host, over: web)
            }
            allowIntro()
            target(host, over: web)
            // The scroll view of a SwiftUI screen exists only once it has been laid out.
            DispatchQueue.main.async { self.target(host, over: web) }
        } catch {
            log.error("native: \(id, privacy: .public) failed \(String(describing: error), privacy: .public)")
            fail(path, at: state?.at)
        }
        return false
    }

    /// The screen edge to edge over the web view, in the same place; moves with the web view to another.
    private func attach(_ controller: UIHostingController<AnyView>, to host: TabHost, over web: WKWebView) {
        controller.willMove(toParent: nil)
        controller.view.removeFromSuperview()
        controller.removeFromParent()
        host.addChild(controller)
        controller.view.frame = host.view.bounds
        controller.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        if web.superview === host.view {
            host.view.insertSubview(controller.view, aboveSubview: web)
        } else {
            host.view.addSubview(controller.view)
        }
        controller.didMove(toParent: host)
        // VoiceOver reads the screen, not the page beneath it (the bars are other views of the host and stay reachable).
        web.accessibilityElementsHidden = true
    }

    private func lower() {
        guard let up = raised else { return }
        raised = nil
        up.controller.willMove(toParent: nil)
        up.controller.view.removeFromSuperview()
        up.controller.removeFromParent()
        web?.accessibilityElementsHidden = false
    }

    // MARK: The model

    /// `at`: the page's instant when the fetch that failed started (the page may have moved on while it ran).
    private func fail(_ path: String, at: String?) {
        models[path] = .failed
        failedAt[path] = at
    }

    @discardableResult
    private func load(_ path: String) -> Task<Void, Never> {
        if let running = fetching[path] { return running }
        let startedAt = state?.at
        let task = Task {
            // Set while the replacement view is built: a model this build cannot draw is not a network failure.
            var drawing = false
            do {
                #if DEBUG
                if let debugFailure { throw debugFailure }
                #endif
                let data = try await api.screenData(path)
                let envelope = try JSONDecoder().decode(ScreenEnvelope<Unread>.self, from: data)
                // The model's own read failed (its `problem` body) while the page drew its poster (`at`): a failed fetch, so no "could not read" tile goes over a working page.
                if state?.at != nil, (try? JSONDecoder().decode(ScreenEnvelope<Problematic>.self, from: data))?.body.problem != nil { throw ModelProblem() }
                // Built before the model or the cache is touched: what cannot be drawn replaces neither.
                var root: AnyView?
                let draw = { [self] in
                    drawing = true
                    let view = AnyView(NativeLayerRoot(content: try NativeScreens.view(for: envelope.screen, data: data, context: context), context: context))
                    drawing = false
                    return view
                }
                if let up = raised, up.path == path { root = try draw() }
                await cache.put(path, data)
                // A raise that built the screen while the put ran drew the old bytes: draw it again from these.
                if root == nil, raised?.path == path { root = try draw() }
                models[path] = .ready(at: envelope.at)
                #if DEBUG
                tops[path] = envelope.shell.top
                checkTop(path)
                #endif
                if let root, let up = raised, up.path == path { up.controller.rootView = root }
            } catch {
                // A model that cannot be drawn lowers the screen, whatever the page's age. One that cannot be had keeps the
                // screen while the page is not newer than it (a fresher page never sits over an older figure).
                let kept = drawing ? .failed : NativeLayerRule.afterFailedRefetch(model: models[path] ?? .none, pageAt: state?.at, signedOut: (error as? APIError) == .signedOut)
                if kept == .failed { fail(path, at: startedAt) } else { models[path] = kept }
                log.info("native: screen failed \((error as? APIError) == .signedOut ? "signed out" : String(describing: error), privacy: .public)")
            }
            fetching[path] = nil
            apply(late: released)
            onReady?()
        }
        fetching[path] = task
        return task
    }

    #if DEBUG
    /// The look script's `fake` step, or launch input `LOOK_FAIL` (`401`, `500`, `offline`): every fetch of a model fails so (nobody is signed out).
    var debugFailure: Error? = {
        switch ProcessInfo.processInfo.environment["LOOK_FAIL"] {
        case "401": return APIError.signedOut
        case "500": return APIError.server(500)
        case "offline": return URLError(.notConnectedToInternet)
        default: return nil
        }
    }()

    /// The screen's own view (the look script reads its accessibility tree).
    var rootView: UIView? { raised?.controller.view }

    /// The model of the screen that is up (the fidelity run writes it beside the page's dump).
    func shownModel() async -> Data? {
        guard let path = raised?.path else { return nil }
        return await cache.get(path)
    }

    /// Gate F4: the screen model's `shell.top` is what the page sends the shell for the same path.
    private func checkTop(_ path: String) {
        guard let model = tops[path], let page = state?.top, state?.path == path, topsChecked.insert(path).inserted else { return }
        let ours = Self.signature(model)
        let theirs = Self.signature(page)
        if ours != theirs { log.error("F4: top differs \(path, privacy: .public) model \(ours, privacy: .public) page \(theirs, privacy: .public)") }
    }

    private static func signature(_ top: NativeTop) -> String {
        "\(top.title ?? "")|\(top.statusBar == "light")|\(top.back)|\(top.actions.map(signature).joined(separator: ","))|\(top.segments?.labels ?? [])|\(top.segments?.current ?? 0)"
    }

    private static func signature(_ action: NativeAction) -> String {
        "\(action.key):\(action.symbol):\(action.label):\(action.sheet ?? ""):\(action.info ?? ""):\(action.placement == "leading"):[\((action.menu ?? []).map(signature).joined(separator: ","))]"
    }

    private static func signature(_ top: ShellTop) -> String {
        "\(top.title ?? "")|\(top.lightStatusBar)|\(top.back)|\(top.actions.map(signature).joined(separator: ","))|\(top.segments)|\(top.segments.isEmpty ? 0 : top.segment)"
    }

    private static func signature(_ action: ShellAction) -> String {
        "\(action.key):\(action.symbol):\(action.label):\(action.sheet ?? ""):\(action.info ?? ""):\(action.leading):[\(action.menu.map(signature).joined(separator: ","))]"
    }
    #endif
}

/// The envelope read for what the layer needs; each screen reads its own body from the same bytes.
private struct Unread: Decodable, Sendable {}
/// A body that holds a `problem` (the model's first read failed).
private struct Problematic: Decodable, Sendable { let problem: Present? }
private struct Present: Decodable, Sendable {}
private struct ModelProblem: Error {}

/// The screen with the page's data toast over it, only while one shows.
private struct NativeLayerRoot: View {
    let content: AnyView
    @ObservedObject var context: NativeContext

    var body: some View {
        content.overlay(alignment: .top) {
            if let toast = context.toast { NativeToast(toast: toast, close: context.closeToast).environmentObject(context) }
        }
        .overlay(alignment: .top) {
            if context.linkPending { NativeLinkPending().environmentObject(context) }
        }
    }
}

private extension UIView {
    var firstScrollView: UIScrollView? {
        if let scroll = self as? UIScrollView { return scroll }
        for child in subviews { if let found = child.firstScrollView { return found } }
        return nil
    }
}
