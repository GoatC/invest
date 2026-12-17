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
/// | the designed chart (Hugo's D16) | as the page's ECharts options and the shell's chart grammar lay it out in the dump, not the bare drawing today's shell shows (a known difference of the web side) |
/// | plot rect | top 28, bottom 19.43 (a row of x labels), left 25.16 and right 34.2 at the 334 pt box (20.66 and 29.7 at 190): `Plot` |
/// | bars | 15 bins across the plot (the bins' own x range): 18.31 pitch, 17.32 wide at 334 pt (9.31 and 8.32 at 190); a bar is its count less 1 pt high, its bin less 1 pt wide; beyond the VaR `--chart-1`, the others `--chart-context`; top corners `Tokens.chartBarRadius` |
/// | y grid | a dashed line at every tick (`Tokens.chartGridDash`, 1 pt, `--border`) across the plot; the y figures 11 pt `--muted`, left-aligned 16.95 pt from the box's right, centred on their line |
/// | x figures | 11 pt `--muted`, centred under their tick, 7.3 pt under the plot, one dropped where it would run into the previous (`hideOverlap`) |
/// | the cutoff mark | `Tokens.chartCutoffWidth` `--text` line at -cutoff, the plot's height; its label `Tokens.chartCutoffLabelPt`, top 9.86 pt from the box's top, its centre 0.463 bin right of the line |
///
/// A touch on a bin shows its tip, the model's strings, as the shell's tooltip does (`tooltipStyle`: Tokens.tooltip*).
struct HistogramView: View {
    let histogram: Histogram
    @Rem private var rem
    @State private var picked: Double?
    @Environment(\.displayScale) private var scale

    var body: some View {
        VStack(alignment: .leading, spacing: rem * 0.5) {
            FlowLayout(column: rem, row: rem * 0.25) {
                ForEach(histogram.legend, id: \.label) { item in
                    HStack(spacing: rem * 0.4) {
                        key(item)
                        zh(item.label).lv(rem * 0.85).foregroundStyle(Tokens.muted.color)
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

    /// The plot as ECharts lays it out in the page's dump (web-open, light-large and light-ax5; verdict-2 item 3, Hugo's ruling D16: the designed chart): the plot
    /// rect, in the chart box. top 28 (the grid's), bottom 19.43 (the x labels' row), left 25.16 at the 334 pt box and 20.66 at the 190 pt one (4.5 pt
    /// less for 144 pt less: 0.03125 a pt), right 9.04 more than the left (34.2 and 29.7). The bars' x range is the bins', so the plot is 15 bins wide;
    /// a bar is its bin less the 1 pt edge (0.5 each side) and its count less 1 pt at the top; the y axis runs to its last tick.
    /// shortcut: the left inset is a straight line through the two widths the dump was measured at (25.16 at a 334 pt chart, 20.66 at 190: 0.03125 a pt), and the
    /// right inset is the left plus 9.04 at both; ECharts' own rule for them (it containLabel-fits the labels) was not found. Exact at those two widths, an
    /// extrapolation elsewhere (390 pt phones in a plain card are 334; AX3-AX5 chart widths between 190 and 334 are interpolated); upgrade by measuring the dump at a third width.
    private struct Plot {
        let width: CGFloat
        var left: CGFloat { 25.16 - (334 - width) * 0.03125 }
        var right: CGFloat { left + 9.04 }
        static let top: CGFloat = 28
        static let bottom: CGFloat = 19.43
        var plotWidth: CGFloat { width - left - right }
        var plotHeight: CGFloat { 260 - Self.top - Self.bottom }
    }

    private var chart: some View {
        GeometryReader { box in
            let plot = Plot(width: box.size.width)
            // As ECharts stacks them: the split lines under the bars, the cutoff mark and the figures over.
            ZStack(alignment: .topLeading) {
                gridlines(plot)
                bars(plot)
                cutoff(plot)
                labels(plot)
            }
            .frame(width: box.size.width, height: 260, alignment: .topLeading)
        }
        .frame(height: 260)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(histogram.a11y)
    }

    private var domain: ClosedRange<Double> { (histogram.bins.first?.from ?? 0)...(histogram.bins.last?.to ?? 1) }
    private var yMax: Double { histogram.yTicks.last?.value ?? Double(histogram.bins.map(\.count).max() ?? 1) }

    private func bars(_ plot: Plot) -> some View {
        let perX = (domain.upperBound - domain.lowerBound) / Double(plot.plotWidth)
        let edge = Tokens.chartBarEdge
        let top = yMax / Double(plot.plotHeight)
        return Chart {
            ForEach(Array(histogram.bins.enumerated()), id: \.offset) { _, bin in
                BarMark(x: .value("bin", (bin.from + edge / 2 * perX)..<(bin.to - edge / 2 * perX)), y: .value("count", max(0, Double(bin.count) - edge * top)), width: .ratio(1))
                    .foregroundStyle(barColor(bin))
                    .clipShape(UnevenRoundedRectangle(topLeadingRadius: Tokens.chartBarRadius, topTrailingRadius: Tokens.chartBarRadius))
                    .opacity(barOpacity(bin))
            }
            if let bin = tipped {
                RuleMark(x: .value("tip", (bin.from + bin.to) / 2)).foregroundStyle(.clear)
                    .annotation(position: .top, spacing: 4, overflowResolution: AnnotationOverflowResolution(x: .fit(to: .chart), y: .disabled)) { tip(bin) }
            }
        }
        .chartXScale(domain: domain)
        .chartYScale(domain: 0...yMax)
        .chartXAxis(.hidden)
        .chartYAxis(.hidden)
        .chartXSelection(value: $picked)
        .padding(EdgeInsets(top: Plot.top, leading: plot.left, bottom: Plot.bottom, trailing: plot.right))
    }

    private func x(_ value: Double, _ plot: Plot) -> CGFloat {
        plot.left + CGFloat((value - domain.lowerBound) / (domain.upperBound - domain.lowerBound)) * plot.plotWidth
    }

    private func y(_ value: Double, _ plot: Plot) -> CGFloat { Plot.top + plot.plotHeight * (1 - CGFloat(value / yMax)) }

    /// The y axis's dashed grid lines (`restyleAxis`), across the plot, under the bars.
    private func gridlines(_ plot: Plot) -> some View {
        Canvas { context, _ in
            for tick in histogram.yTicks {
                var line = Path()
                line.move(to: CGPoint(x: plot.left, y: y(tick.value, plot)))
                line.addLine(to: CGPoint(x: plot.left + plot.plotWidth, y: y(tick.value, plot)))
                context.stroke(line, with: .color(Tokens.border.color), style: StrokeStyle(lineWidth: 1, dash: Tokens.chartGridDash))
            }
        }
        .allowsHitTesting(false)
    }

    /// The cutoff: 2 pt, `--text`, the plot's height, over the bars.
    private func cutoff(_ plot: Plot) -> some View {
        Canvas { context, _ in
            var cut = Path()
            cut.move(to: CGPoint(x: x(-histogram.cutoff, plot), y: Plot.top))
            cut.addLine(to: CGPoint(x: x(-histogram.cutoff, plot), y: Plot.top + plot.plotHeight))
            context.stroke(cut, with: .color(Tokens.text.color), lineWidth: Tokens.chartCutoffWidth)
        }
        .allowsHitTesting(false)
    }

    /// The figures: the y ticks left-aligned 16.95 pt from the box's right, each centred on its line; the x ticks centred under theirs, their top 7.3 pt under the
    /// plot, a label dropped where it would run into the one before (`hideOverlap`); the cutoff's label above the plot, 9.86 pt from the box's top, its centre
    /// 0.463 of a bin right of the line (measured: 8.5 pt at an 18.3 pt bin, 4.3 at 9.3).
    /// shortcut: the cutoff label's centre sits 0.463 of a bin right of its line, from two measurements (8.5 pt at an 18.3 pt bin, 334 pt chart; 4.3 at 9.3, 190 pt chart);
    /// ECharts' rule for a markLine label's anchor was not found. Upgrade by measuring a third width.
    private func labels(_ plot: Plot) -> some View {
        let size = Tokens.chartLabelPt
        let pitch = plot.plotWidth / CGFloat(max(1, histogram.bins.count))
        var kept: [(tick: LongViewCore.AxisTick, width: CGFloat)] = []
        var end = -CGFloat.infinity
        for tick in histogram.xTicks.sorted(by: { $0.value < $1.value }) {
            let width = LVFont.chartWidth(tick.text, size: size, weight: .regular, scale: scale)
            // A label is kept only where its box (the page's own text width) clears the last kept one by `labelMargin`: at AX5 the page's dump keeps `−6%` and drops `−3%`, keeps `3%`.
            if x(tick.value, plot) - width / 2 > end + Self.labelMargin { kept.append((tick, width)); end = x(tick.value, plot) + width / 2 }
        }
        return ZStack(alignment: .topLeading) {
            ForEach(Array(histogram.yTicks.enumerated()), id: \.offset) { _, tick in
                axisText(tick.text).position(x: plot.width - 16.95 + LVFont.chartWidth(tick.text, size: size, weight: .regular, scale: scale) / 2, y: y(tick.value, plot))
            }
            ForEach(Array(kept.enumerated()), id: \.offset) { _, item in
                axisText(item.tick.text).position(x: x(item.tick.value, plot), y: Plot.top + plot.plotHeight + 7.3 + size * 1.2 / 2)
            }
            Text(cutoffLabelText).lv(Tokens.chartCutoffLabelPt, lineHeight: 14.69 / Tokens.chartCutoffLabelPt).foregroundStyle(Tokens.text.color).fixedSize()
                .position(x: x(-histogram.cutoff, plot) + 0.463 * pitch, y: 9.86 + 14.69 / 2)
        }
        .allowsHitTesting(false)
    }

    /// The least clear space between two figures it keeps. ECharts' own test (`hideOverlap`, label/labelLayoutHelper.js: the labels' rects intersect, 0.05 touch threshold, no
    /// margin: an axis label has no `minMargin`; `axisLabel.margin` is the distance to the axis) works on rects measured by a canvas whose font stayed at 10px sans-serif
    /// (`var(--font)` is not a canvas font: measured in the page, `−3%` 20.29 wide, `0%` 14.45), and that gives no drop at the AX5 spacing (7.6 clear) where the dump drops `−3%`.
    /// shortcut: the 8 is a value inside what the page's dump bounds on its rendered widths (`−3%` dropped 5.3 clear of `−6%`, `3%` kept 12.1 clear of `0%`); ECharts' real reason
    /// for the drop was not found. Upgrade by measuring a third width (a size between large and AX5).
    private static let labelMargin: CGFloat = 8

    /// The cutoff label as the page draws it: 12 pt regular, its Latin characters at the advances of the page's SVG text (`LVFont.chartAttributed`), no other tracking.
    private var cutoffLabelText: AttributedString {
        LVFont.chartAttributed(histogram.cutoffLabel, size: Tokens.chartCutoffLabelPt, weight: .regular, scale: scale)
    }

    private func axisText(_ text: String) -> some View {
        Text(LVFont.chartAttributed(text, size: Tokens.chartLabelPt, weight: .regular, scale: scale)).lv(Tokens.chartLabelPt, lineHeight: 13.34 / Tokens.chartLabelPt).foregroundStyle(Tokens.muted.color).fixedSize()
    }

    private var tipped: Histogram.Bin? {
        picked.flatMap { at in histogram.bins.first { $0.from <= at && at < $0.to } }
    }

    private func barColor(_ bin: Histogram.Bin) -> Color { (bin.beyond ? Tokens.chart1 : Tokens.chartContext).color }

    private func barOpacity(_ bin: Histogram.Bin) -> Double { tipped == bin ? 0.8 : 1 }

    /// The shell's read-out (`tooltipStyle`): radius 12, a soft shadow, no border, padding 8 / 10, 13 pt text; the title 0.8rem muted, then
    /// the bar's colour key, the figure (at least 4.2 em, right-aligned) and its label in `--muted` (`.chart-tip`).
    private func tip(_ bin: Histogram.Bin) -> some View {
        let text = Tokens.tooltipTextPt
        let box = RoundedRectangle(cornerRadius: Tokens.tooltipRadius, style: .continuous)
        return VStack(alignment: .leading, spacing: rem * 0.15) {
            zh(bin.tip.title).lv(rem * 0.8).foregroundStyle(Tokens.muted.color)
            HStack(spacing: rem * 0.45) {
                RoundedRectangle(cornerRadius: Tokens.chartKeyRectRadius).fill(barColor(bin)).frame(width: 10, height: 10)
                zh(bin.tip.value).lv(text, weight: .bold).foregroundStyle(Tokens.text.color).frame(minWidth: text * 4.2, alignment: .trailing)
                zh(bin.tip.label).lv(text).foregroundStyle(Tokens.muted.color)
            }
        }
        .padding(.horizontal, Tokens.tooltipPadX).padding(.vertical, Tokens.tooltipPadY)
        .background(Tokens.surface.color, in: box)
        .shadow(color: Tokens.tooltipShadowColor.color, radius: Tokens.tooltipShadowBlur / 2, y: Tokens.tooltipShadowY)
        .accessibilityLabel(bin.tip.a11y)
    }
}
