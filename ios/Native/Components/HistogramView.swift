import Charts
import LongViewCore
import SwiftUI

/// The VaR histogram, drawn natively (a RectangleMark per bin: Swift Charts' BarMark has no x range with a y baseline) (components/risk-charts.tsx `ReturnHistogram`; dump: `figure.chart-figure` under
/// `details.risk-details`). The ticks and their words are the model's (`xTicks`, `yTicks`): Swift formats none.
///
/// | selector | value |
/// | ul.chart-legend | 0.85rem, `--muted`; gap 0.25rem 1rem; wraps |
/// | li | key then label, gap 0.4rem |
/// | span.chart-key.rect | 10 × 10 pt, radius 2; accent `--chart-1`, context `--chart-context`, text `--text` |
/// | span.chart-key.line | 16 × 2 pt, radius 1 |
/// | div.chart | 260 pt tall (fixed) |
/// | bars | beyond the VaR `--chart-1`, the others `--chart-context`; top corners radius 4 |
/// | the cutoff mark | 2 pt `--text` line at -cutoff, its short label 12 pt `--text` at the top end |
/// | axis labels, grid | 11 pt `--muted` (the page's ECharts size); grid lines 1 pt `--border`; the grid's margins are 4 left, 16 right, 28 top, 4 bottom |
///
/// A label that would overlap its neighbour at the drawn width is left out, as ECharts' `hideOverlap` does.
/// shortcut: the 1 pt `--surface` edge between bars is not drawn and the bars' radius is on all four corners; upgrade if the fidelity
/// shots show the difference.
struct HistogramView: View {
    let histogram: Histogram
    @ScaledMetric(relativeTo: .body) private var rem = Tokens.rootFontPt
    private static let labelPt: CGFloat = 11

    var body: some View {
        VStack(alignment: .leading, spacing: rem * 0.25) {
            FlowLayout(column: rem, row: rem * 0.25) {
                ForEach(histogram.legend, id: \.label) { item in
                    HStack(spacing: rem * 0.4) {
                        key(item).frame(maxHeight: .infinity)
                        Text(item.label).lv(rem * 0.85).foregroundStyle(Tokens.muted.color)
                    }
                    .accessibilityElement(children: .combine)
                    .accessibilityLabel(item.a11y)
                }
            }
            chart.frame(height: 260)
        }
    }

    private func key(_ item: Histogram.LegendItem) -> some View {
        let color = Self.color(item.line)
        return Group {
            if item.kind == "line" {
                RoundedRectangle(cornerRadius: 1).fill(color).frame(width: 16, height: 2)
            } else {
                RoundedRectangle(cornerRadius: 2).fill(color).frame(width: 10, height: 10)
            }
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
        let xValues = shown(histogram.xTicks, low: low, high: high, width: 334 - 20).map(\.value)
        let yValues = histogram.yTicks.map(\.value)
        return Chart { marks }
            .chartXScale(domain: low...high)
            .chartYScale(domain: 0...top)
            .chartXAxis { xAxis(xValues) }
            .chartYAxis { yAxis(yValues) }
            .chartPlotStyle { $0.padding(.init(top: 28, leading: 4, bottom: 4, trailing: 16)) }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(histogram.a11y)
    }

    @ChartContentBuilder private var marks: some ChartContent {
        ForEach(Array(histogram.bins.enumerated()), id: \.offset) { _, bin in
            RectangleMark(xStart: .value("from", bin.from), xEnd: .value("to", bin.to), yStart: .value("zero", 0.0), yEnd: .value("count", Double(bin.count)))
                .foregroundStyle(bin.beyond ? Tokens.chart1.color : Tokens.chartContext.color)
                .cornerRadius(4)
        }
        RuleMark(x: .value("cutoff", -histogram.cutoff))
            .foregroundStyle(Tokens.text.color)
            .lineStyle(StrokeStyle(lineWidth: 2))
            .annotation(position: .top, alignment: .trailing, spacing: 0) {
                Text(histogram.cutoffLabel).font(.system(size: 12)).foregroundStyle(Tokens.text.color)
            }
    }

    @AxisContentBuilder private func xAxis(_ values: [Double]) -> some AxisContent {
        AxisMarks(values: values) { value in
            AxisValueLabel(label(histogram.xTicks, value)).font(.system(size: Self.labelPt)).foregroundStyle(Tokens.muted.color)
        }
    }

    @AxisContentBuilder private func yAxis(_ values: [Double]) -> some AxisContent {
        AxisMarks(position: .leading, values: values) { value in
            AxisGridLine(stroke: StrokeStyle(lineWidth: 1)).foregroundStyle(Tokens.border.color)
            AxisValueLabel(label(histogram.yTicks, value)).font(.system(size: Self.labelPt)).foregroundStyle(Tokens.muted.color)
        }
    }

    private func label(_ ticks: [LongViewCore.AxisTick], _ value: AxisValue) -> String {
        let at = value.as(Double.self) ?? 0
        return ticks.first { abs($0.value - at) < 1e-9 }?.text ?? ""
    }

    /// The x ticks whose labels do not run into the previous one's. shortcut: the plot is taken as `width` pt wide and the label as
    /// 0.6 em per character; measure the drawn plot if a label is dropped that would have fit.
    private func shown(_ ticks: [LongViewCore.AxisTick], low: Double, high: Double, width: CGFloat) -> [LongViewCore.AxisTick] {
        var kept: [LongViewCore.AxisTick] = [], end = -CGFloat.infinity
        for tick in ticks.sorted(by: { $0.value < $1.value }) {
            let half = CGFloat(tick.text.count) * Self.labelPt * 0.6 / 2
            let centre = CGFloat((tick.value - low) / (high - low)) * width
            if centre - half >= end { kept.append(tick); end = centre + half }
        }
        return kept
    }
}
