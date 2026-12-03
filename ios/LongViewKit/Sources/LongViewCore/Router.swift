import Foundation

/// The pathname of a site path: no query, no hash, no trailing slash but the root's (lib/native/registry.ts pathnameOf).
public func pathname(of path: String) -> String {
    let bare = String(path.prefix { $0 != "?" && $0 != "#" })
    guard bare.count > 1 else { return bare }
    var trimmed = Substring(bare)
    while trimmed.hasSuffix("/") { trimmed = trimmed.dropLast() }
    return trimmed.isEmpty ? "/" : String(trimmed)
}

/// `/holdings/[id]` against `/holdings/42?x=1` → `["id": "42"]`; nil when it is not that page.
/// The same as lib/native/registry.ts matchPattern, checked against its cases (Fixtures/routes.json).
public func matchPattern(_ pattern: String, _ path: String) -> [String: String]? {
    let want = pattern.split(separator: "/", omittingEmptySubsequences: false)
    let have = pathname(of: path).split(separator: "/", omittingEmptySubsequences: false)
    guard want.count == have.count else { return nil }
    var params: [String: String] = [:]
    for (part, given) in zip(want, have) {
        if part.count > 2, part.first == "[", part.last == "]", part.dropFirst().dropLast().allSatisfy(\.isLetter) {
            guard !given.isEmpty, let decoded = String(given).removingPercentEncoding else { return nil }
            params[String(part.dropFirst().dropLast())] = decoded
        } else if part != given {
            return nil
        }
    }
    return params
}

/// Which site paths the app draws natively (docs/prd/12-native-app.md, "Strangler inside the shell"):
/// a screen this build has, that boot lists as switched on; every other path is the web view.
public struct NativeRouter: Sendable {
    /// Debug builds only, from the launch argument `-LVNative all|web|<id,id>`.
    public enum Override: Equatable, Sendable {
        /// Follow config native_app (boot's `screens`).
        case config
        /// Every screen this build and the server have.
        case all
        /// Nothing native: the web app as before.
        case web
        /// Only these, switched on or not.
        case only(Set<String>)

        public init(argument: String?) {
            switch argument {
            case nil, "": self = .config
            case "all": self = .all
            case "web": self = .web
            case let ids?: self = .only(Set(ids.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }))
            }
        }
    }

    private let built: Set<String>
    private let candidates: [NativeScreenRef]

    public init(built: Set<String>, screens: [NativeScreenRef], available: [NativeScreenRef], override: Override = .config) {
        self.built = built
        switch override {
        case .config: candidates = screens
        case .all: candidates = available
        case .web: candidates = []
        case .only(let ids): candidates = available.filter { ids.contains($0.id) }
        }
    }

    /// The native screen for a site path, with its params; nil for the web view.
    public func screen(for path: String) -> (id: String, params: [String: String])? {
        for screen in candidates where built.contains(screen.id) {
            if let params = matchPattern(screen.pattern, path) { return (screen.id, params) }
        }
        return nil
    }
}
