import Foundation

// What the server sends the native app (lib/native/contract.ts; docs/prd/12-native-app.md, "Part 1").
// Named Native… so they never meet the shell's own Shell… types, which read the web page's messages;
// the shell turns these into its own when it draws its bars. Unknown fields are ignored.

public struct NativeTab: Decodable, Equatable, Sendable {
    public let key: String
    public let title: String
}

public struct NativeAction: Decodable, Equatable, Sendable {
    public let key: String
    public let symbol: String
    public let label: String
    public let sheet: String?
    public let info: String?
    public let placement: String?
    public let menu: [NativeAction]?
}

public struct NativeSegments: Decodable, Equatable, Sendable {
    public let labels: [String]
    public let current: Int
}

/// The page's top as the shell draws it (lib/shell.ts ShellTop).
public struct NativeTop: Decodable, Equatable, Sendable {
    public let title: String?
    public let statusBar: String
    public let back: Bool
    public let actions: [NativeAction]
    public let segments: NativeSegments?
}

/// What waits on Hugo (lib/shell.ts ShellNext).
public struct NativeNext: Decodable, Equatable, Sendable {
    public let text: String
    public let href: String
    public let label: String
    public let more: Int
    public let later: Bool
    public let tone: String
}

public struct NativeScreenRef: Decodable, Equatable, Sendable {
    public let id: String
    public let pattern: String

    public init(id: String, pattern: String) {
        self.id = id
        self.pattern = pattern
    }
}

/// GET /api/native/v1/boot
public struct NativeBoot: Decodable, Equatable, Sendable {
    public let v: Int
    public let version: String
    public let tabs: [NativeTab]
    /// Switched on in config native_app and built by the server.
    public let screens: [NativeScreenRef]
    /// Every screen the server builds: what a debug build's `-LVNative all` may draw.
    public let available: [NativeScreenRef]
}

public struct ScreenShell: Decodable, Equatable, Sendable {
    public let tab: String?
    public let top: NativeTop
    public let next: NativeNext?
}

/// GET /api/native/v1/screen?path=
public struct ScreenEnvelope<Body: Decodable & Sendable>: Decodable, Sendable {
    public let v: Int
    public let screen: String
    public let path: String
    public let at: String
    public let shell: ScreenShell
    /// The line under every page, drawn after the screen's content.
    public let footer: Say?
    public let body: Body
}

extension ScreenEnvelope: Equatable where Body: Equatable {}
