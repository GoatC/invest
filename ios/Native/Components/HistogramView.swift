import Charts
import LongViewCore
import SwiftUI

/// The VaR histogram, drawn natively (components/risk-charts.tsx `ReturnHistogram`, as the shell restyles it: lib/chart-shell.ts; dump:
/// `figure.chart-figure` under `details.risk-details`). The ticks and their words are the model's (`xTicks`, `yTicks`), and so is each
/// bin's tip: Swift formats none.
///
/// | selector | value |
/// | figure.chart-figure | legend, then the chart, gap 0.5rem (`.chart-figure`) |
/// | ul.chart-legend | 0.85rem, `--muted`; gap 0.25rem 1rem; wraps |
/// | li | key then label, gap 0.4rem |
/// | span.chart-key.rect / .line | 10 x 10 pt / 16 x 2 pt, radii `Tokens.chartKeyRectRadius` / `chartKeyLineRadius`; accent `--chart-1`, context `--chart-context`, text `--text` |
/// | div.chart | 260 pt tall (fixed) |
/// | grid (ECharts) | margins 16 left, 4 right, 28 top, 4 bottom: the shell moves the lone value axis to the trailing side (`trailingAxis`) and swaps the margins |
/// | bars | beyond the VaR `--chart-1`, the others `--chart-context`; top corners `Tokens.chartBarRadius` only; a `Tokens.chartBarEdge` gap of `--surface` between neighbours (16.24 wide at a 17.24 pitch) |
/// | the cutoff mark | `Tokens.chartCutoffWidth` `--text` line at -cutoff, its short label `Tokens.chartCutoffLabelPt` at the top end |
/// | axis labels | `Tokens.chartLabelPt` `--muted`, a label that would overlap its neighbour is dropped (`hideOverlap`: `.greedy`) |
/// | grid lines | 1 pt `--border`, dashed `Tokens.chartGridDash` (`restyleAxis`) |
///
/// A touch on a bin shows its tip, the model's strings (the page's tooltip, `binTip`).
struct HistogramView: View {
    let histogram: Histogram
    @ScaledMetric(relativeTo: .body) private var rem = Tokens.rootFontPt
    @State private var picked: Double?

    var body: some View {
        VStack(alignment: .leading, spacing: rem * 0.5) {
            FlowLayout(column: rem, row: rem * 0.25) {
                ForEach(histogram.legend, id: \.label) { item in
                    HStack(spacing: rem * 0.4) {
                        key(item)
                        Text(item.label).lv(rem * 0.85).foregroundStyle(Tokens.muted.color)
                    }
                    .accessibilityElement(children: .combine)
                    .accessibilityLabel(item.a11y)
                }
            }
            chart.frame(height: 260)
        }
    }

    @ViewBuilder private func key(_ item: Histogram.LegendItem) -> some View {
        let color = Self.color(item.line)
        if item.kind == "line" {
            RoundedRectangle(cornerRadius: Tokens.chartKeyLineRadius).fill(color).frame(width: 16, height: 2)
        } else {
            RoundedRectangle(cornerRadius: Tokens.chartKeyRectRadius).fill(color).frame(width: 10, height: 10)
        }
    }

    private static func color(_ line: String) -> Color {
        switch line {
        case "accent": return Tokens.chart1.color
        case "context": return Tokens.chartContext.color
        default: return Tokens.text.color
        }
    }

    private var chart: some View {
        let low = histogram.bins.first?.from ?? 0, high = histogram.bins.last?.to ?? 1
        let top = histogram.yTicks.last?.value ?? Double(histogram.bins.map(\.count).max() ?? 1)
        return Chart { marks }
            .chartXScale(domain: low...high)
            .chartYScale(domain: 0...top)
            .chartXSelection(value: $picked)
            .chartXAxis { xAxis(histogram.xTicks.map(\.value)) }
            .chartYAxis { yAxis(histogram.yTicks.map(\.value)) }
            .padding(EdgeInsets(top: 28, leading: 16, bottom: 4, trailing: 4))
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(histogram.a11y)
    }

    private var tipped: Histogram.Bin? {
        picked.flatMap { at in histogram.bins.first { $0.from <= at && at < $0.to } }
    }

    @ChartContentBuilder private var marks: some ChartContent {
        ForEach(Array(histogram.bins.enumerated()), id: \.offset) { _, bin in
            BarMark(x: .value("bin", bin.from..<bin.to), y: .value("count", bin.count))
                .foregroundStyle(bin.beyond ? Tokens.chart1.color : Tokens.chartContext.color)
                .clipShape(UnevenRoundedRectangle(topLeadingRadius: Tokens.chartBarRadius, topTrailingRadius: Tokens.chartBarRadius))
                .opacity(tipped.map { $0 == bin ? 0.8 : 1 } ?? 1)
        }
        ForEach(Array(histogram.bins.dropFirst().enumerated()), id: \.offset) { _, bin in
            // The surface-coloured edge between neighbouring bars.
            RuleMark(x: .value("edge", bin.from)).foregroundStyle(Tokens.surface.color).lineStyle(StrokeStyle(lineWidth: Tokens.chartBarEdge))
        }
        RuleMark(x: .value("cutoff", -histogram.cutoff))
            .foregroundStyle(Tokens.text.color)
            .lineStyle(StrokeStyle(lineWidth: Tokens.chartCutoffWidth))
            .annotation(position: .top, alignment: .trailing, spacing: 0) {
                Text(histogram.cutoffLabel).font(.system(size: Tokens.chartCutoffLabelPt)).foregroundStyle(Tokens.text.color)
            }
        if let bin = tipped {
            RuleMark(x: .value("tip", (bin.from + bin.to) / 2)).foregroundStyle(.clear)
                .annotation(position: .top, spacing: 4, overflowResolution: AnnotationOverflowResolution(x: .fit(to: .chart), y: .disabled)) { tip(bin.tip) }
        }
    }

    private func tip(_ tip: Histogram.Tip) -> some View {
        VStack(alignment: .leading, spacing: rem * 0.15) {
            Text(tip.title).lv(rem * 0.8).foregroundStyle(Tokens.muted.color)
            (Text(tip.value).fontWeight(.bold) + Text(" ") + Text(tip.label)).lv(rem * 0.85).foregroundStyle(Tokens.text.color)
        }
        .padding(rem * 0.5)
        .background(Tokens.surface.color, in: RoundedRectangle(cornerRadius: Tokens.bannerRadius))
        .overlay(RoundedRectangle(cornerRadius: Tokens.bannerRadius).strokeBorder(Tokens.border.color))
        .accessibilityLabel(tip.a11y)
    }

    @AxisContentBuilder private func xAxis(_ values: [Double]) -> some AxisContent {
        AxisMarks(values: values) { value in
            AxisValueLabel(collisionResolution: .greedy) { Text(label(histogram.xTicks, value)) }
                .font(.system(size: Tokens.chartLabelPt)).foregroundStyle(Tokens.muted.color)
        }
    }

    @AxisContentBuilder private func yAxis(_ values: [Double]) -> some AxisContent {
        AxisMarks(position: .trailing, values: values) { value in
            AxisGridLine(stroke: StrokeStyle(lineWidth: 1, dash: Tokens.chartGridDash)).foregroundStyle(Tokens.border.color)
            AxisValueLabel { Text(label(histogram.yTicks, value)) }.font(.system(size: Tokens.chartLabelPt)).foregroundStyle(Tokens.muted.color)
        }
    }

    private func label(_ ticks: [LongViewCore.AxisTick], _ value: AxisValue) -> String {
        let at = value.as(Double.self) ?? 0
        return ticks.first { abs($0.value - at) < 1e-9 }?.text ?? ""
    }
}
