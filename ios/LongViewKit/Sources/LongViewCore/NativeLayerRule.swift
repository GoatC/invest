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
    /// wakes up), else `.failed`, so a fresher page is never under an older figure.
    public static func afterFailedRefetch(model: Model, pageAt: String?) -> Model {
        guard case .ready(let built) = model, !newer(pageAt, than: built) else { return .failed }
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
