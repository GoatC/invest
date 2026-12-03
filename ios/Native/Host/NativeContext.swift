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
    /// The web view's URL fragment when the screen went up (`/#value-at-risk`).
    @Published var anchor: String?
    /// The page's data toast while it shows.
    @Published var toast: ShellToast?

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
