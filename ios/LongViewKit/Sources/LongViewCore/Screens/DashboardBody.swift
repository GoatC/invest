import Foundation

// The dashboard's screen model (lib/native/screens/dashboard.ts), field for field. Optional where the
// TypeScript has `| null`; a section that may be unavailable is a ScreenSection.

public struct Poster: Decodable, Equatable, Sendable {
    public struct Value: Decodable, Equatable, Sendable {
        public let currency: String
        public let whole: String
        public let decimals: String
        public let a11y: String
    }
    public struct Week: Decodable, Equatable, Sendable {
        public let mark: String
        public let change: String?
        public let text: String
        public let tone: String
        public let a11y: String
    }
    public struct Glow: Decodable, Equatable, Sendable {
        public let tone: String
        public let k: Double
    }
    public struct Ring: Decodable, Equatable, Sendable {
        public let step: Int
    }
    public let date: String
    public let label: String
    public let a11y: String
    public let value: Value
    public let week: Week?
    public let glow: Glow
    public let ring: Ring?
    public let chart: ChartRef?
}

public struct RulesCard: Decodable, Equatable, Sendable {
    public let title: String
    public let a11y: String
    public let tone: String
    public let icon: String
    public let count: String
    public let which: String?
    public let tiles: AlertTiles
    public let link: ScreenLink
}

public struct VarHorizon: Decodable, Equatable, Sendable {
    public let key: String
    public let tab: Named
    public let label: String
    public let value: String
    public let share: String
    public let note: String
    public let a11y: String
    public let chart: ChartRef?
    public let caption: String
}

public struct AxisTick: Decodable, Equatable, Sendable {
    public let value: Double
    public let text: String
}

public struct Histogram: Decodable, Equatable, Sendable {
    public struct LegendItem: Decodable, Equatable, Sendable {
        public let label: String
        public let a11y: String
        public let kind: String
        public let line: String
    }
    public struct Tip: Decodable, Equatable, Sendable {
        public let title: String
        public let value: String
        public let label: String
        public let a11y: String
    }
    public struct Bin: Decodable, Equatable, Sendable {
        public let from: Double
        public let to: Double
        public let count: Int
        public let beyond: Bool
        public let tip: Tip
    }
    public let a11y: String
    public let cutoff: Double
    /// Where the page's cutoff line and its label stand (ECharts rounds a markLine's value).
    public let cutoffMark: Double
    public let cutoffLabel: String
    public let legend: [LegendItem]
    public let bins: [Bin]
    public let xTicks: [AxisTick]
    public let yTicks: [AxisTick]
}

public struct RiskDetails: Decodable, Equatable, Sendable {
    public struct Distribution: Decodable, Equatable, Sendable {
        public let title: String
        public let facts: [Fact]
        public let info: Fold<Say>
        public let histogram: Histogram
        public let returns: Fold<ScreenTable>
    }
    public struct Inputs: Decodable, Equatable, Sendable {
        public let title: String
        public let info: Fold<Say>
        public let table: ScreenTable
        public let standIns: Say?
        public let correlations: Fold<ScreenTable>
    }
    public struct Formula: Decodable, Equatable, Sendable {
        public let label: String
        public let a11y: String
        public let lines: [Say]
    }
    public struct Method: Decodable, Equatable, Sendable {
        public let summary: String
        public let a11y: String
        public let notes: [Say]
        public let link: ScreenLink
    }
    public let summary: String
    public let a11y: String
    public let beyond: String?
    public let distribution: Distribution?
    public let inputs: Inputs?
    public let formula: Formula?
    public let weekly: Fold<ScreenTable>?
    public let method: Method
}

public struct RiskCard: Decodable, Equatable, Sendable {
    public struct Notice: Decodable, Equatable, Sendable {
        public let text: String
        public let a11y: String
        public let tone: String
    }
    public struct Toggle: Decodable, Equatable, Sendable {
        public let a11y: String
    }
    public let title: String
    public let a11y: String
    public let notice: Notice?
    public let toggle: Toggle
    public struct Info: Decodable, Equatable, Sendable {
        public let text: String
        public let a11y: String
        public let mark: String
    }
    public let horizons: [VarHorizon]
    public let info: Info?
    public let details: RiskDetails
}

public struct WatchRow: Decodable, Equatable, Sendable {
    public struct Light: Decodable, Equatable, Sendable {
        public let text: String
        public let a11y: String
        public let href: String
        public let icon: String
        public let tone: String
    }
    public let key: String
    public let ticker: String?
    public let href: String?
    public let text: String
    public let a11y: String
    public let light: Light?
}

public struct WatchlistCard: Decodable, Equatable, Sendable {
    public let title: String
    public let a11y: String
    public let link: ScreenLink
    public let empty: String?
    public let rows: [WatchRow]
}

public struct WeekCard: Decodable, Equatable, Sendable {
    public struct Event: Decodable, Equatable, Sendable {
        public let key: String
        public let when: String
        public let text: String
        public let a11y: String
    }
    public struct Dca: Decodable, Equatable, Sendable {
        public let text: String
        public let a11y: String
        public let link: ScreenLink
    }
    public let title: String
    public let a11y: String
    public let empty: String?
    public let events: [Event]
    public let dca: Dca?
}

public struct DonutSlice: Decodable, Equatable, Sendable {
    public struct Holding: Decodable, Equatable, Sendable {
        public let key: String
        public let ticker: String?
        public let label: String
        public let share: String
        public let fraction: Double
        public let value: String
    }
    public struct Card: Decodable, Equatable, Sendable {
        public let a11y: String
        public let head: String
        public let holdings: [Holding]
    }
    public let label: String
    public let a11y: String
    public let key: String
    /// The chart palette's name for its colour (`chart4`).
    public let color: String
    public let share: String
    public let ring: String
    public let weight: Double
    public let value: String
    public let target: String
    public let targetWeight: Double?
    public let card: Card
}

public struct DonutLens: Decodable, Equatable, Sendable {
    public let key: String
    public let tab: Named
    public let a11y: String
    public let note: Say?
    public let columns: [TableColumn]
    public let cards: Bool
    public let slices: [DonutSlice]
}

public struct DonutCard: Decodable, Equatable, Sendable {
    public struct Lenses: Decodable, Equatable, Sendable {
        public let a11y: String
        public let items: [DonutLens]
    }
    public struct Close: Decodable, Equatable, Sendable {
        public let label: String
        public let a11y: String
    }
    public struct Figure: Decodable, Equatable, Sendable {
        public let lenses: Lenses
        public let hint: Say
        public let nothingHeld: Say
        public let close: Close
    }
    public let title: String
    public let a11y: String
    public let link: ScreenLink
    public let empty: String?
    public let figure: Figure?
}

public struct WindfallCard: Decodable, Equatable, Sendable {
    public struct Meter: Decodable, Equatable, Sendable {
        public let fraction: Double
        public let a11y: String
    }
    public let title: String
    public let a11y: String
    public let link: ScreenLink
    public let empty: String?
    public let meter: Meter?
    public struct Plan: Decodable, Equatable, Sendable {
        public let text: String
        public let a11y: String
        /// The page draws it muted where there is no plan.
        public let muted: Bool
    }
    public let facts: [Fact]
    public let plan: ScreenSection<Plan>
}

public struct PlanCard: Decodable, Equatable, Sendable {
    public struct LegendItem: Decodable, Equatable, Sendable {
        public let label: String
        public let a11y: String
        public let line: String
    }
    public let title: String
    public let a11y: String
    public let link: ScreenLink
    public let empty: String?
    public let facts: [Fact]
    public let chart: ChartRef?
    public let legend: [LegendItem]
}

public struct UpdateCard: Decodable, Equatable, Sendable {
    public let title: String
    public let text: String
    public let a11y: String
    public let link: ScreenLink
}

public struct DashboardBody: Decodable, Equatable, Sendable {
    /// The colour convention for price moves: `redUp` or `greenUp`.
    public let direction: String
    public struct Updates: Decodable, Equatable, Sendable {
        public let monteCarlo: UpdateCard?
        public let attribution: UpdateCard?
    }
    public let poster: Poster
    public let rules: RulesCard?
    public let risk: ScreenSection<RiskCard>
    public let watchlist: ScreenSection<WatchlistCard>
    public let week: WeekCard
    public let donut: DonutCard
    public let windfall: WindfallCard
    public let plan: ScreenSection<PlanCard>
    public let updates: Updates
}

/// The dashboard's body: the page's model, or what the page shows when its first read failed (decoded by the presence of `problem`).
public enum DashboardScreen: Decodable, Equatable, Sendable {
    case dashboard(DashboardBody)
    case problem(Problem)

    private enum Key: String, CodingKey { case problem }

    public init(from decoder: Decoder) throws {
        let keys = try decoder.container(keyedBy: Key.self)
        if keys.contains(.problem) {
            self = .problem(try keys.decode(Problem.self, forKey: .problem))
        } else {
            self = .dashboard(try DashboardBody(from: decoder))
        }
    }
}
