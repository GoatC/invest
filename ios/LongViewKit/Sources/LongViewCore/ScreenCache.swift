import Foundation

/// The screen models kept in memory, so a tap answers at once, as the web app's preloaded pages do
/// (components/preload.tsx): each kept `Timing.keep`, all fetched again when the app returns after
/// `Timing.resume`, and dropped when a save touches their page.
public actor ScreenCache {
    private var kept: [String: (data: Data, at: Date)] = [:]

    public init() {}

    public func put(_ path: String, _ data: Data, at now: Date = Date()) {
        kept[path] = (data, now)
    }

    /// The model for `path` if it is younger than `Timing.keep`.
    public func get(_ path: String, at now: Date = Date()) -> Data? {
        guard let entry = kept[path], now.timeIntervalSince(entry.at) < Timing.keep else { return nil }
        return entry.data
    }

    public func drop(_ paths: [String]) {
        for path in paths { kept[path] = nil }
    }

    public var paths: [String] { kept.keys.sorted() }

    /// Back on screen after this long away, everything shown is fetched again.
    public static func refreshOnResume(away: TimeInterval) -> Bool { away >= Timing.resume }
}
