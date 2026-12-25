import CoreGraphics
import Foundation

/// What every native screen is handed: the shell's doing of what a screen cannot do itself, and what the
/// page under it tells (charts it hands over, one-time motions, the fragment of its address).
@MainActor
final class NativeContext: ObservableObject {
    @Published var charts: [String: NativeChartSpec] = [:]
    /// The one-time motions the page decided to play ("intro", "milestone").
    @Published var play: [String] = []
    /// False while the opening cover shows: an intro that plays under it would be missed.
    @Published var introAllowed = false
    /// When the intro's timeline starts (NativeLayerRule.introOrigin): the page's own moment, so a motion that starts after the message arrives skips the lag. Nil until allowed.
    @Published var introOrigin: Date?
    /// The web view's URL fragment when the screen went up (`/#value-at-risk`).
    @Published var anchor: String?
    /// The room the status bar and the shell's bar take at the top of the screen (the page's `--shell-top-inline`: the window's safe
    /// area plus the bar's 44): where a poster that runs up under them starts its text. 0 until the shell says.
    @Published var barInline: CGFloat = 0
    /// The room the shell tells the page the bar takes at the foot (`--shell-bottom`, ShellViewController.sayBottom: the largest it has shown):
    /// the page ends this far under its last line, so a native screen's content does too. 0 until the shell says.
    @Published var barBottom: CGFloat = 0
    #if DEBUG
    /// The look script's `ring` step: the poster shows its milestone ring though the model has none (test-only).
    @Published var debugRing = false
    #endif
    /// The page's data toast while it shows.
    @Published var toast: ShellToast?
    /// The page shows its tapped-link bar (`.link-pending`) under this screen: the native layer draws the same over it.
    @Published var linkPending = false
    /// The web view's top safe area (the page's `--safe-top`, where `.link-pending` stands). 0 until the shell says.
    @Published var safeTop: CGFloat = 0
    /// When the screen's one-time motions end (its intro, its ring): set by the screen as they start, read by the DEBUG look run's
    /// `still` step, as the page's wait reads `document.getAnimations()`. Not published: nothing draws from it.
    var motionEnds = Date.distantPast
    var motionRunning: Bool { motionEnds > Date() }

    private var openPath: ((String) -> Void)?
    private var showInfo: ((String) -> Void)?
    private var pressKey: ((String) -> Void)?
    private var closePageToast: (() -> Void)?
    private var refreshPage: (() async -> Void)?
    /// Fetches the screen's model again (set by NativeLayer).
    var reload: (() async -> Void)?

    func wire(open: @escaping (String) -> Void, info: @escaping (String) -> Void, press: @escaping (String) -> Void, closeToast: @escaping () -> Void, refreshPage: @escaping () async -> Void) {
        openPath = open
        showInfo = info
        pressKey = press
        closePageToast = closeToast
        self.refreshPage = refreshPage
    }

    /// A page of the site, as the shell opens one.
    func open(_ path: String) { openPath?(path) }
    /// The shell's ⓘ sheet.
    func info(_ text: String) { showInfo?(text) }
    /// Presses the page's own control, as the bar's buttons do.
    func press(_ key: String) { pressKey?(key) }
    func closeToast() { closePageToast?() }

    /// A pull down: the page reads itself again from the server, then the model is fetched again.
    func refresh() async {
        await refreshPage?()
        await reload?()
    }
}
