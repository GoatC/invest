import Charts
import LongViewCore
import SwiftUI

/// The allocation donut of the regular pool (app/page.tsx `Donut`; components/allocation-charts.tsx `AllocationDonut`): three lenses, the ring drawn
/// with Swift Charts' `SectorMark`, the target as an inner ring, a card of a slice's holdings over the chart when it is tapped, and the table
/// of the slices under it. All native: the page's ECharts donut is not handed over.
///
/// | selector | value |
/// | figure.chart-figure | gap 0.5rem: the lenses (as TabRow), the ring's note (0.88rem `--muted`), the donut box, the table, the hint (0.88rem `--muted`) |
/// | div.donut-box > div.chart | 320 pt tall |
/// | ring (ECharts pie, phone) | radius 46%-64% of half the shorter side with the target ring, 40%-62% without; the target ring 30%-40% at 45% opacity; 1 degree between slices and a 2 pt `--surface` edge, corners 4; a tapped slice moves 6 pt out |
/// | labels | 12 pt, `--text`, the share without decimals (the model's `ring`) beyond the ring on a 8 pt line and a 8 pt elbow, left out under 4 degrees |
/// | table.slices | 0.88rem; th 0.8rem 600 `--muted`; cells padding 0.45rem 0.35rem; a 1 pt `--border` under each row but the last; a row's first cell a button: a 10 pt key in the slice's colour, 0.45rem, its name |
/// | slice card | right and bottom 0.25rem in the box, width min(18rem, box - 0.5rem), padding 0.55rem 0.7rem, `--surface`, 1 pt `--border`, radius `Tokens.radius`, 0.9rem |
///
/// The colour of a slice is the chart palette entry the model names, fixed whatever else is held (SLICE_SLOT, lib/donut-text.ts).
struct DonutSection: View {
    let card: DonutCard
    @Rem private var rem

    var body: some View {
        Card(title: card.title, link: card.link, a11y: card.a11y) {
            if let figure = card.figure {
                DonutFigure(figure: figure)
            } else if let empty = card.empty {
                zh(empty).lv(rem.px).foregroundStyle(Tokens.muted.color)
            }
        }
    }
}

/// A slice's colour: the chart palette entry the model names (`chart4`; the page's SLICE_SLOT table).
private func sliceColor(_ slice: DonutSlice) -> Color { Tokens.chartColor(slice.color).color }

private struct DonutFigure: View {
    let figure: DonutCard.Figure
    @State private var lensIndex = 0
    @State private var selected: String?
    @Rem private var rem

    private var lens: DonutLens { figure.lenses.items[min(lensIndex, figure.lenses.items.count - 1)] }
    private var chosen: DonutSlice? { lens.slices.first { $0.key == selected } }

    var body: some View {
        VStack(alignment: .leading, spacing: rem * 0.5) {
            TabRow(tabs: figure.lenses.items.map(\.tab), selected: lensIndex, a11y: figure.lenses.a11y) { index in
                lensIndex = index
                selected = nil
            }
            // A `p` in the figure keeps the browser's 1em margins above and below (the grid's own gap comes on top).
            if let note = lens.note { zh(note.text).lv(rem.px * 0.88).foregroundStyle(Tokens.muted.color).padding(.vertical, rem * 0.88).accessibilityLabel(note.a11y) }
            box
            SliceTable(lens: lens, selected: $selected)
            if chosen == nil { zh(figure.hint.text).lv(rem.px * 0.88).foregroundStyle(Tokens.muted.color).padding(.vertical, rem * 0.88).accessibilityLabel(figure.hint.a11y) }
        }
    }

    private var box: some View {
        ZStack(alignment: .bottomTrailing) {
            DonutChart(lens: lens, selected: $selected).frame(height: 320)
            if let slice = chosen {
                SliceCard(slice: slice, nothingHeld: figure.nothingHeld, close: figure.close) { selected = nil }.padding(rem * 0.25)
            }
        }
    }
}

// MARK: - The ring

private struct DonutChart: View {
    let lens: DonutLens
    @Binding var selected: String?
    @Rem private var rem
    @Environment(\.displayScale) private var scale

    /// A SectorMark's `innerRadius: .ratio(r)` is a share of its own `outerRadius`, where ECharts' `radius: ['40%', '62%']` are both shares of the plot radius.
    /// The ECharts option's width under which the ring is drawn smaller (components/echarts.ts NARROW).
    private static let narrow: CGFloat = 520
    /// The ring's labels (donutOption: `fontSize: 12`; ECharts keeps 5 pt between a label and its line, `distanceToLabelLine`).
    private static let labelPt: CGFloat = 12
    private static let labelGap: CGFloat = 5
    private static let labelBox: CGFloat = 48
    private var withTarget: Bool { lens.slices.contains { $0.targetWeight != nil } }
    private var total: Double { lens.slices.reduce(0) { $0 + $1.weight } }

    var body: some View {
        GeometryReader { box in
            let size = box.size
            let radius = min(size.width, size.height) / 2
            let narrow = size.width < Self.narrow
            let outer: (Double, Double) = narrow ? (withTarget ? (0.46, 0.64) : (0.40, 0.62)) : (withTarget ? (0.56, 0.78) : (0.48, 0.76))
            ZStack {
                Chart(lens.slices, id: \.key) { slice in
                    SectorMark(angle: .value("share", slice.weight), innerRadius: .ratio(inner(slice, outer, radius) / outerRatio(slice, outer, radius)), outerRadius: .ratio(outerRatio(slice, outer, radius)), angularInset: 1.75)
                        .cornerRadius(Tokens.donutCornerRadius)
                        .foregroundStyle(sliceColor(slice))
                }
                .chartLegend(.hidden)
                if withTarget { targetRing(narrow ? (0.30, 0.40) : (0.38, 0.50), radius) }
                labels(size: size, radius: radius, outer: outer.1)
                tapLayer(size: size, radius: radius, outer: outer)
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(lens.a11y)
        }
    }

    /// The page's `itemStyle { borderColor: surface, borderWidth: 2 }` covers 1 pt of every edge of a sector (a border is centred on the edge): the ring is drawn
    /// 1 pt narrower at each of its two arcs.
    private static let borderHalf: CGFloat = 1

    private func inner(_ slice: DonutSlice, _ ring: (Double, Double), _ radius: CGFloat) -> Double {
        ring.0 + (Self.borderHalf + (slice.key == selected ? 6 : 0)) / radius
    }

    private func outerRatio(_ slice: DonutSlice, _ ring: (Double, Double), _ radius: CGFloat) -> Double {
        ring.1 + ((slice.key == selected ? 6 : 0) - Self.borderHalf) / radius
    }

    /// The SAA's split as an inner ring: the same colours, paler.
    private func targetRing(_ ring: (Double, Double), _ radius: CGFloat) -> some View {
        let targets = lens.slices.filter { ($0.targetWeight ?? 0) > 0 }
        let outer = ring.1 - Self.borderHalf / radius, inner = ring.0 + Self.borderHalf / radius
        return Chart(targets, id: \.key) { slice in
            SectorMark(angle: .value("target", slice.targetWeight ?? 0), innerRadius: .ratio(inner / outer), outerRadius: .ratio(outer), angularInset: 1.75)
                .cornerRadius(Tokens.donutCornerRadius)
                .foregroundStyle(sliceColor(slice))
                .opacity(Tokens.donutTargetOpacity)
        }
        .chartLegend(.hidden)
        .allowsHitTesting(false)
    }

    // MARK: Labels

    /// Where each label goes: the point on the ring's edge, the elbow, the end of the line and the side.
    private struct Callout { let slice: DonutSlice; let edge: CGPoint; let elbow: CGPoint; let end: CGPoint; let right: Bool }

    private func callouts(size: CGSize, radius: CGFloat, outer: Double) -> [Callout] {
        let center = CGPoint(x: size.width / 2, y: size.height / 2)
        var from = 0.0
        var found: [Callout] = []
        for slice in lens.slices {
            let share = total > 0 ? slice.weight / total : 0
            let mid = (from + share / 2) * 2 * Double.pi
            from += share
            // ECharts shows no label under 4 degrees.
            guard share * 360 >= 4 else { continue }
            let direction = CGPoint(x: sin(mid), y: -cos(mid))
            let r = radius * outer + (slice.key == selected ? 6 : 0)
            let edge = CGPoint(x: center.x + direction.x * r, y: center.y + direction.y * r)
            let elbow = CGPoint(x: edge.x + direction.x * 8, y: edge.y + direction.y * 8)
            let right = direction.x >= 0
            found.append(Callout(slice: slice, edge: edge, elbow: elbow, end: CGPoint(x: elbow.x + (right ? 8 : -8), y: elbow.y), right: right))
        }
        return found
    }

    private func labels(size: CGSize, radius: CGFloat, outer: Double) -> some View {
        let all = callouts(size: size, radius: radius, outer: outer)
        return ZStack(alignment: .topLeading) {
            ForEach(all, id: \.slice.key) { call in
                Path { path in
                    path.move(to: call.edge)
                    path.addLine(to: call.elbow)
                    path.addLine(to: call.end)
                }
                .stroke(Tokens.muted.color, lineWidth: 1)
                // Room enough for "100%"; the text sits against the line's end, `labelGap` from it.
                // `.monospacedDigit()`: the page's SVG text is tabular-nums, and the kern of `chartAttributed` is taken from tabular advances (Mac measure of the same arithmetic: `23%` 24.574, `5%` 17.197; the page 24.578 and 17.203).
                Text(LVFont.chartAttributed(call.slice.ring, size: Self.labelPt, weight: .regular, scale: scale)).font(.system(size: Self.labelPt)).foregroundStyle(Tokens.text.color).monospacedDigit()
                    .frame(width: Self.labelBox, alignment: call.right ? .leading : .trailing)
                    .position(x: call.end.x + (call.right ? Self.labelGap + Self.labelBox / 2 : -Self.labelGap - Self.labelBox / 2), y: call.end.y)
            }
        }
        .frame(width: size.width, height: size.height, alignment: .topLeading)
        .allowsHitTesting(false)
        .accessibilityHidden(true)
    }

    // MARK: Taps

    /// A tap on a slice chooses it, a second tap on the same one lets it go; a tap anywhere else does nothing.
    private func tapLayer(size: CGSize, radius: CGFloat, outer: (Double, Double)) -> some View {
        Color.clear.contentShape(Rectangle())
            .gesture(SpatialTapGesture().onEnded { tap in
                let center = CGPoint(x: size.width / 2, y: size.height / 2)
                let dx = tap.location.x - center.x, dy = tap.location.y - center.y
                let distance = (dx * dx + dy * dy).squareRoot()
                guard distance >= radius * outer.0 - 6, distance <= radius * outer.1 + 6 else { return }
                var turn = atan2(dx, -dy) / (2 * Double.pi)
                if turn < 0 { turn += 1 }
                var from = 0.0
                for slice in lens.slices {
                    let share = total > 0 ? slice.weight / total : 0
                    if turn >= from && turn < from + share {
                        selected = selected == slice.key ? nil : slice.key
                        return
                    }
                    from += share
                }
            })
            .accessibilityHidden(true)
    }
}

// MARK: - The table

/// `table.slices`: a row per slice, the first cell a button that chooses it; a card per row where the lens has the target column too.
private struct SliceTable: View {
    let lens: DonutLens
    @Binding var selected: String?
    @Rem private var rem

    var body: some View {
        if lens.cards { cards } else { TableWrap { grid } }
    }

    /// The page's row is taller than its padding and line: the name button is an inline-flex whose baseline is its 10 pt key's bottom, so it hangs
    /// from the line's baseline and the line box grows (AX5: row 123 against 112; `td` > `button.slice-button`, y 36 under the row's top, not 24).
    private var keyShift: CGFloat {
        let size = rem.px * 0.88, box = LVFont.lineBox(size: size, lineHeight: Tokens.bodyLineHeight)
        // The line's baseline (WebKit's, `LVFont.firstBaseline`) less the button's own: its box is the line's tall, the 10 pt key centred in it, and the key's bottom edge
        // is the baseline. At 17 pt this is 0.5 (the page's row 36.609 against a compact table's 36.109); at AX5 11.5.
        return LVFont.firstBaseline(box: box, size: size, weight: .regular, rounded: false) - (box / 2 + 5)
    }

    private var grid: some View {
        AutoTableLayout(columns: lens.columns.count) {
            ForEach(Array(lens.columns.enumerated()), id: \.offset) { index, column in
                zh(column.label).lv(rem.px * 0.8, weight: .semibold).foregroundStyle(Tokens.muted.color)
                    .fixedSize(horizontal: true, vertical: false)
                    .accessibilityLabel(column.a11y)
                    .tableCell(rem: rem, column: index, of: lens.columns.count, end: column.end, rule: true, ruleSpace: .edge)
            }
            ForEach(Array(lens.slices.enumerated()), id: \.element.key) { index, slice in
                let rule = index < lens.slices.count - 1
                name(slice).tableCell(rem: rem, column: 0, of: lens.columns.count, end: false, rule: rule, ruleSpace: rule ? .between : .edge, topExtra: keyShift).background(highlight(slice))
                figure(slice.share).tableCell(rem: rem, column: 1, of: lens.columns.count, end: true, rule: rule, ruleSpace: rule ? .between : .edge, topExtra: keyShift).background(highlight(slice))
                figure(slice.value).tableCell(rem: rem, column: 2, of: lens.columns.count, end: true, rule: rule, ruleSpace: rule ? .between : .edge, topExtra: keyShift).background(highlight(slice))
            }
        }
    }

    private func highlight(_ slice: DonutSlice) -> Color { selected == slice.key ? Tokens.infoBg.color : .clear }

    private var cards: some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(lens.slices, id: \.key) { slice in
                VStack(alignment: .leading, spacing: rem * 0.35) {
                    name(slice).frame(maxWidth: .infinity, alignment: .leading)
                    LazyVGrid(columns: [GridItem(.flexible(), spacing: rem.px, alignment: .topLeading), GridItem(.flexible(), alignment: .topLeading)], alignment: .leading, spacing: rem * 0.35) {
                        cell(lens.columns[1], slice.share)
                        cell(lens.columns[2], slice.target)
                        cell(lens.columns[3], slice.value)
                    }
                }
                .padding(.vertical, rem * 0.7)
                .background(selected == slice.key ? Tokens.infoBg.color : .clear)
                .overlay(alignment: .bottom) { Hairline() }
            }
        }
    }

    private func cell(_ column: LongViewCore.TableColumn, _ text: String) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            zh(column.label).lv(rem.px * 0.75, lineLength: rem * 1.1).foregroundStyle(Tokens.muted.color)
            zh(text).lv(rem.px * 0.88).foregroundStyle(Tokens.text.color)
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel(column.a11y + " " + text)
    }

    private func figure(_ text: String) -> some View {
        zh(text).lv(rem.px * 0.88).foregroundStyle(Tokens.text.color).fixedSize(horizontal: true, vertical: false)
    }

    private func name(_ slice: DonutSlice) -> some View {
        Button { selected = selected == slice.key ? nil : slice.key } label: {
            HStack(spacing: rem * 0.45) {
                RoundedRectangle(cornerRadius: Tokens.chartKeyRectRadius).fill(sliceColor(slice)).frame(width: 10, height: 10)
                // In the plain table the name keeps its line (the column is as wide as the longest name; the table scrolls instead).
                zh(slice.label).lv(rem.px * 0.88, weight: lens.cards ? .semibold : .regular).foregroundStyle(Tokens.text.color).fixedSize(horizontal: !lens.cards, vertical: false)
            }
            // The row is 0.45rem of padding either side of its line, 35.5 pt: the hit area reaches 12 pt beyond the line, for 44.
            .contentShape(Rectangle().inset(by: -(Tokens.tapMin - LVFont.lineBox(size: rem.px * 0.88, lineHeight: Tokens.bodyLineHeight)) / 2))
        }
        .buttonStyle(.plain)
        .accessibilityLabel(slice.a11y)
        .accessibilityAddTraits(selected == slice.key ? .isSelected : [])
    }
}

// MARK: - The slice's card

private struct SliceCard: View {
    let slice: DonutSlice
    let nothingHeld: Say
    let close: DonutCard.Close
    let dismiss: () -> Void
    @Rem private var rem

    var body: some View {
        VStack(alignment: .leading, spacing: rem * 0.4) {
            head
            if slice.card.holdings.isEmpty {
                zh(nothingHeld.text).lv(rem.px * 0.88).foregroundStyle(Tokens.muted.color).accessibilityLabel(nothingHeld.a11y)
            } else {
                holdings
            }
        }
        .padding(.horizontal, rem * 0.7).padding(.vertical, rem * 0.55)
        .frame(maxWidth: rem * 18, alignment: .leading)
        .background(Tokens.surface.color, in: RoundedRectangle(cornerRadius: Tokens.radius, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: Tokens.radius, style: .continuous).strokeBorder(Tokens.border.color, lineWidth: 1))
        .shadow(color: Tokens.sliceCardShadowColor.color, radius: Tokens.sliceCardShadowBlur / 2, y: Tokens.sliceCardShadowY)
        .accessibilityElement(children: .contain)
        .accessibilityLabel(slice.card.a11y)
    }

    private var head: some View {
        HStack(spacing: rem * 0.4) {
            RoundedRectangle(cornerRadius: Tokens.chartKeyRectRadius).fill(sliceColor(slice)).frame(width: 10, height: 10)
            zh(slice.label).lv(rem.px * 0.9, weight: .bold).foregroundStyle(Tokens.text.color)
            zh(slice.card.head).lv(rem.px * 0.88).foregroundStyle(Tokens.muted.color)
            Spacer(minLength: 0)
            Button(action: dismiss) {
                zh(close.label).lv(rem.px * 0.9).foregroundStyle(Tokens.muted.color).frame(width: Tokens.tapMin, height: Tokens.tapMin)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(close.a11y)
        }
    }

    private var holdings: some View {
        VStack(alignment: .leading, spacing: rem * 0.35) {
            ForEach(Array(slice.card.holdings.enumerated()), id: \.element.key) { index, holding in
                row(holding).padding(.bottom, rem * 0.35)
                    .overlay(alignment: .bottom) { if index < slice.card.holdings.count - 1 { Hairline() } }
            }
        }
    }

    private func row(_ holding: DonutSlice.Holding) -> some View {
        VStack(alignment: .leading, spacing: rem * 0.15) {
            HStack(spacing: rem * 0.75) {
                name(holding).frame(maxWidth: .infinity, alignment: .leading)
                zh(holding.share).lv(rem.px * 0.9, weight: .bold).foregroundStyle(Tokens.text.color)
            }
            HStack(spacing: rem * 0.75) {
                GeometryReader { box in
                    ZStack(alignment: .leading) {
                        RoundedRectangle(cornerRadius: Tokens.sliceBarRadius).fill(Tokens.border.color)
                        RoundedRectangle(cornerRadius: Tokens.sliceBarRadius).fill(sliceColor(slice)).frame(width: box.size.width * min(1, max(0, holding.fraction)))
                    }
                }
                .frame(height: 5)
                zh(holding.value).lv(rem.px * 0.88).foregroundStyle(Tokens.muted.color)
            }
        }
        .accessibilityElement(children: .combine)
    }

    @ViewBuilder private func name(_ holding: DonutSlice.Holding) -> some View {
        if let ticker = holding.ticker {
            (zhText(ticker, size: rem.px * 0.9, weight: .bold).fontWeight(.bold) + zhText(" " + holding.label, size: rem.px * 0.9).foregroundStyle(Tokens.muted.color)).closed.lv(rem.px * 0.9).lineLimit(1).foregroundStyle(Tokens.text.color)
        } else {
            zh(holding.label).lv(rem.px * 0.9).lineLimit(1).foregroundStyle(Tokens.text.color)
        }
    }
}
