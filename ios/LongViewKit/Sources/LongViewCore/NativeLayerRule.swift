import Foundation

/// When the native layer is up over the web view (docs/prd/12-native-app.md, "Strangler inside the shell"):
/// decided from the page's path, the router and the state of the screen's model, so it is tested without a phone.
public enum NativeLayerRule {
    public enum Model: Equatable, Sendable { case none, loading, ready(at: String), failed }
    public enum Decision: Equatable, Sendable { case web, wait(id: String), show(id: String, params: [String: String]) }

    /// `showing`: the native screen is already up for this path (a refetch keeps it up).
    public static func decide(path: String, router: NativeRouter?, model: Model, showing: Bool) -> Decision {
        guard let screen = router?.screen(for: path) else { return .web }
        switch model {
        case .none, .failed: return .web
        case .ready: return .show(id: screen.id, params: screen.params)
        case .loading: return showing ? .show(id: screen.id, params: screen.params) : .wait(id: screen.id)
        }
    }

    /// The model as the decision sees it: one older than the page's `at`, with no screen up, is not good enough to raise (that would put
    /// an old figure over a fresher page, as on returning to the dashboard): the page stays web while it is fetched again.
    public static func awaiting(_ model: Model, pageAt: String?, showing: Bool) -> Model {
        !showing && refetch(model: model, pageAt: pageAt) ? .loading : model
    }

    /// The moment the native intro's timeline starts, once it may: when the page's opening screen began to leave (`leavingAt`, epoch milliseconds,
    /// told by the bridge: the page's own animations are released then, and a late message does not move it), else now when the page has opened
    /// (or does not say), else not yet.
    public static func introOrigin(opened: Bool?, leavingAt: Double?, now: Date) -> Date? {
        if let leavingAt { return Date(timeIntervalSince1970: leavingAt / 1000) }
        return opened != false ? now : nil
    }

    /// An intro the page starts while the app is open (a new data date marks the poster `data-intro` again, after the opening one): its timeline starts now.
    /// The origin kept from the launch is minutes old, and a run started from it would jump to its end.
    public static func inAppIntroOrigin(allowed: Bool, wasPlaying: Bool, nowPlaying: Bool, now: Date) -> Date? {
        allowed && !wasPlaying && nowPlaying ? now : nil
    }

    /// A model that arrives after the page: raise it only on a still page.
    public static func canRaiseLate(atTop: Bool, touching: Bool, playing: Bool) -> Bool {
        atTop && !touching && !playing
    }

    /// The page was read from the server after the model was built.
    public static func refetch(model: Model, pageAt: String?) -> Bool {
        guard case .ready(let built) = model else { return false }
        return newer(pageAt, than: built)
    }

    /// What a refetch that failed leaves: the shown model while the page is not newer than it (a resume while the radio
    /// wakes up), else `.failed`, so a fresher page is never under an older figure. A 401 (`signedOut`) always: the page shows
    /// sign-in on its next step.
    public static func afterFailedRefetch(model: Model, pageAt: String?, signedOut: Bool = false) -> Model {
        guard !signedOut, case .ready(let built) = model, !newer(pageAt, than: built) else { return .failed }
        return model
    }

    /// A path that failed is fetched again when the page was read after the failure (`failedAt` nil: it has no instant to compare).
    public static func retry(failedAt: String?, pageAt: String?) -> Bool {
        guard let failedAt else { return pageAt != nil }
        return newer(pageAt, than: failedAt)
    }

    private static func newer(_ pageAt: String?, than built: String) -> Bool {
        guard let pageAt, let page = instant(pageAt), let mine = instant(built) else { return false }
        return page > mine
    }

    private static let format = Date.ISO8601FormatStyle(includingFractionalSeconds: true)

    private static func instant(_ text: String) -> Date? {
        try? format.parse(text)
    }
}
