import LongViewCore
import SwiftUI

/// Actual against the plan saved on the calculator (app/page.tsx `AgainstPlan`; components/plan-charts.tsx `AgainstPlanChart`).
///
/// | selector | value |
/// | ul.facts | as FactsView |
/// | figure.chart-figure | the legend, the chart, gap 0.5rem |
/// | ul.chart-legend | 0.85rem `--muted`, gap 0.25rem 1rem; a 16 x 2 pt line key for each: actual `--chart-1`, planned `--chart-context` |
/// | div.chart | 280 pt tall (`.chart`): the page's chart handed over (`data-native-chart="against-plan"`), its place empty until it is |
struct AgainstPlanSection: View {
    let section: ScreenSection<PlanCard>
    @EnvironmentObject private var context: NativeContext
    @ScaledMetric(relativeTo: .body) private var rem = Tokens.rootFontPt

    var body: some View {
        switch section {
        case .unavailable(let unavailable): UnavailableBanner(unavailable: unavailable)
        case .shown(let card): shown(card)
        }
    }

    private func shown(_ card: PlanCard) -> some View {
        Card(title: card.title, link: card.link, a11y: card.a11y) {
            if let empty = card.empty { Text(empty).lv(rem).foregroundStyle(Tokens.muted.color) }
            if !card.facts.isEmpty { FactsView(facts: card.facts) }
            if let chart = card.chart { figure(card, chart) }
        }
    }

    private func figure(_ card: PlanCard, _ chart: ChartRef) -> some View {
        VStack(alignment: .leading, spacing: rem * 0.5) {
            FlowLayout(column: rem, row: rem * 0.25) {
                ForEach(card.legend, id: \.label) { item in
                    HStack(spacing: rem * 0.4) {
                        RoundedRectangle(cornerRadius: Tokens.chartKeyLineRadius).fill(color(item.line)).frame(width: 16, height: 2)
                        Text(item.label).lv(rem * 0.85).foregroundStyle(Tokens.muted.color)
                    }
                    .accessibilityElement(children: .combine)
                    .accessibilityLabel(item.a11y)
                }
            }
            ZStack {
                Color.clear
                if let spec = context.charts[chart.chart] { NativeChartView(spec: spec) }
            }
            .frame(height: 280)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(chart.a11y)
        }
    }

    private func color(_ line: String) -> Color { (line == "actual" ? Tokens.chart1 : Tokens.chartContext).color }
}
