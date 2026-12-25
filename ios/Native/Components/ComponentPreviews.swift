#if DEBUG
import LongViewCore
import SwiftUI

// Previews of the shared components with the demo values of the screen-model fixture the TypeScript side writes
// (ios/LongViewKit/Tests/LongViewCoreTests/Fixtures/screen-dashboard.json): never a real figure.

private enum Demo {
    /// shortcut: read from the source tree by this file's path, so a preview runs on the Mac only; a bad path crashes the preview,
    /// which is what a preview-only loader should do.
    static let body: DashboardBody = {
        let file = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
            .appendingPathComponent("LongViewKit/Tests/LongViewCoreTests/Fixtures/screen-dashboard.json")
        return try! JSONDecoder().decode(ScreenEnvelope<DashboardBody>.self, from: Data(contentsOf: file)).body
    }()

    static var risk: RiskCard {
        guard case .shown(let card) = body.risk else { fatalError("the fixture's risk card is shown") }
        return card
    }
    static var distribution: RiskDetails.Distribution { risk.details.distribution! }
    static var inputs: RiskDetails.Inputs { risk.details.inputs! }
    // The fixture holds no problem or unavailable section: these are the demo strings of DashboardBodyTests.
    static let problem = try! JSONDecoder().decode(Problem.self, from: Data(#"{"text":"示範讀取失敗","a11y":"Demo read failed","hint":{"text":"稍後再試","a11y":"Try later"}}"#.utf8))
    static let unavailable = try! JSONDecoder().decode(Unavailable.self, from: Data(#"{"text":"示範無法讀取","a11y":"Demo unavailable"}"#.utf8))
}

private struct Gallery<Content: View>: View {
    @ViewBuilder let content: Content
    var body: some View {
        ScrollView { VStack(spacing: 17) { content }.padding(17) }
            .background(Tokens.bg.color)
            .environmentObject(NativeContext())
    }
}

#Preview("Card, facts, alert tiles") {
    Gallery {
        if let rules = Demo.body.rules { AlertTilesView(tiles: rules.tiles) }
        Card(title: Demo.risk.title, info: Demo.risk.info.map { ($0.text, $0.a11y, $0.mark) }) {
            FactsView(facts: Demo.distribution.facts)
            if let rules = Demo.body.rules { AlertTilesView(tiles: rules.tiles, inCard: true) }
        }
    }
}

#Preview("Three facts: the last keeps its half (`.fact:only-child` spans a row only alone)") {
    Gallery {
        if case .shown(let plan) = Demo.body.plan { Card(title: plan.title) { FactsView(facts: plan.facts) } }
    }
}

#Preview("Fold, tables, histogram") {
    Gallery {
        Card(title: Demo.risk.title) {
            HistogramView(histogram: Demo.distribution.histogram)
            FoldView(fold: Demo.distribution.returns) { ScreenTableView(table: $0) }
            ScreenTableView(table: Demo.inputs.table)
            FoldView(fold: Demo.inputs.correlations, openGap: 0) { ScreenTableView(table: $0) }
        }
    }
}

#Preview("Problem, unavailable") {
    Gallery {
        ProblemTile(problem: Demo.problem)
        Card(title: Demo.risk.title) { UnavailableLine(unavailable: Demo.unavailable) }
    }
}

#Preview("Keyframes") {
    struct Rise: View {
        @State private var on = false
        var body: some View {
            Text(Demo.body.poster.label).padding(40).keyframes(Motion.heroValue, playing: on, fontSize: 47)
                .onAppear { on = true }
        }
    }
    return Rise().environmentObject(NativeContext())
}
#endif
