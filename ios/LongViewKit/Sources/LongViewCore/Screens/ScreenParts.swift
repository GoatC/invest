import Foundation

// The pieces every screen model is made of (lib/native/screens/parts.ts), field for field.
// Every string is final: Swift formats nothing a person reads. Names that SwiftUI also has
// (Link, Section, Table) carry a Screen prefix so a view importing both never meets an ambiguity.

public struct ScreenLink: Decodable, Equatable, Sendable {
    public let label: String
    public let a11y: String
    public let href: String
}

public struct Unavailable: Decodable, Equatable, Sendable {
    public let text: String
    public let a11y: String
}

/// A section that may be unavailable, decoded by the presence of `unavailable`.
public enum ScreenSection<T: Decodable & Equatable & Sendable>: Decodable, Equatable, Sendable {
    case shown(T)
    case unavailable(Unavailable)

    private enum Key: String, CodingKey { case unavailable }

    public init(from decoder: Decoder) throws {
        let keys = try decoder.container(keyedBy: Key.self)
        if keys.contains(.unavailable) {
            self = .unavailable(try keys.decode(Unavailable.self, forKey: .unavailable))
        } else {
            self = .shown(try T(from: decoder))
        }
    }
}

/// A text and its VoiceOver name (the server's InfoModel and the `say` pair).
public struct Say: Decodable, Equatable, Sendable {
    public let text: String
    public let a11y: String
}

public struct Named: Decodable, Equatable, Sendable {
    public let label: String
    public let a11y: String
}

public struct Fold<T: Decodable & Equatable & Sendable>: Decodable, Equatable, Sendable {
    public let summary: String
    public let a11y: String
    public let content: T
}

public struct AlertGauge: Decodable, Equatable, Sendable {
    public let value: Double
    public let limit: Double
    public let target: Double?
}

public struct AlertChip: Decodable, Equatable, Sendable {
    public let label: String
    public let a11y: String
    public let value: String
}

public struct AlertTile: Decodable, Equatable, Sendable {
    public let key: String
    public let tone: String
    public let icon: String
    public let code: String?
    public let title: String
    public let a11y: String
    public let value: String?
    public let gauge: AlertGauge?
    public let chips: [AlertChip]
    public let link: ScreenLink?
}

public struct AlertTiles: Decodable, Equatable, Sendable {
    public let tone: String
    public let items: [AlertTile]
}

public struct Fact: Decodable, Equatable, Sendable {
    public let label: String
    public let value: String
    public let note: String?
    public let tone: String
    public let icon: String
    public let a11y: String
}

public struct TableCell: Decodable, Equatable, Sendable {
    public let text: String
    public let note: String?
    public let end: Bool
    public let strong: Bool
    public let header: Bool
    public let small: Bool
    public let nowrap: Bool
}

public struct TableColumn: Decodable, Equatable, Sendable {
    public let label: String
    public let a11y: String
    public let end: Bool
}

public struct TableRow: Decodable, Equatable, Sendable {
    public let key: String
    public let cells: [TableCell]
}

public struct ScreenTable: Decodable, Equatable, Sendable {
    public let columns: [TableColumn]
    public let rows: [TableRow]
    public let foot: [TableRow]
    public let cards: Bool
}

/// A chart the page hands to the shell, by its `data-native-chart` key.
public struct ChartRef: Decodable, Equatable, Sendable {
    public let chart: String
    public let a11y: String
}

/// What the page shows in place of itself when its first read failed (components/data-problem.tsx).
public struct Problem: Decodable, Equatable, Sendable {
    public let text: String
    public let a11y: String
    public let hint: Say
}
