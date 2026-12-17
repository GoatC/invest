import SwiftUI
import UIKit

/// The page's automatic table layout (CSS 2.1 §17.5.2.2, `table { width: 100%; border-collapse: collapse }`, no `table-layout: fixed`):
/// a column is never narrower than its widest unbreakable run (min-content) nor, while there is room, narrower than its longest line
/// (max-content). With room to spare the spare width goes to every column in proportion to its max-content width; between the two it
/// goes in proportion to the room each column has to grow (max - min). Cells are placed row-major, `columns` to a row; a row is as high
/// as its tallest cell at its column's width, and each cell is given the whole row to fill.
///
/// Measured on the dashboard's slice table at 334 pt: cells 174.5 / 63.39 / 96.14 wide (verdict item 8), where one `Grid` gave all the
/// spare width to the first column.
struct AutoTableLayout: Layout {
    let columns: Int

    private func widths(_ subviews: Subviews, available: CGFloat?) -> [CGFloat] {
        let rows = subviews.count / max(columns, 1)
        var mins = [CGFloat](repeating: 0, count: columns), maxs = mins
        for index in subviews.indices where index / columns < rows {
            let column = index % columns
            // A Text given no width at all shrinks to nothing rather than to its longest word, so a cell may say its own min-content.
            mins[column] = max(mins[column], subviews[index][MinContentKey.self] ?? subviews[index].sizeThatFits(ProposedViewSize(width: 0, height: nil)).width)
            maxs[column] = max(maxs[column], subviews[index].sizeThatFits(.unspecified).width)
        }
        let sumMin = mins.reduce(0, +), sumMax = maxs.reduce(0, +)
        guard let available, available.isFinite, available > sumMin else { return mins }
        if available >= sumMax {
            let spare = available - sumMax
            return maxs.map { sumMax > 0 ? $0 + spare * $0 / sumMax : available / CGFloat(columns) }
        }
        let room = sumMax - sumMin
        return zip(mins, maxs).map { $0 + (available - sumMin) * ($1 - $0) / room }
    }

    private func heights(_ subviews: Subviews, _ widths: [CGFloat]) -> [CGFloat] {
        stride(from: 0, to: subviews.count - columns + 1, by: columns).map { start in
            (0..<columns).map { subviews[start + $0].sizeThatFits(ProposedViewSize(width: widths[$0], height: nil)).height }.max() ?? 0
        }
    }

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        guard columns > 0, subviews.count >= columns else { return .zero }
        let column = widths(subviews, available: proposal.width)
        return CGSize(width: column.reduce(0, +), height: heights(subviews, column).reduce(0, +))
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        guard columns > 0, subviews.count >= columns else { return }
        let column = widths(subviews, available: bounds.width)
        var y = bounds.minY
        for (row, height) in heights(subviews, column).enumerated() {
            var x = bounds.minX
            for c in 0..<columns {
                subviews[row * columns + c].place(at: CGPoint(x: x, y: y), anchor: .topLeading, proposal: ProposedViewSize(width: column[c], height: height))
                x += column[c]
            }
            y += height
        }
    }
}

/// A cell's min-content width (its widest unbreakable run, padding not included), where the layout cannot measure it.
private struct MinContentKey: LayoutValueKey { static let defaultValue: CGFloat? = nil }

/// The widest unbreakable run of `text`, as the page's line breaking has it: a space ends a run, and any two Han (or other CJK) characters
/// may be split, so a Chinese text is as wide as its widest character and a run of digits or Latin letters stays whole.
enum MinContent {
    /// Measured with the font the cell draws in (`LVFont`: the Text cut at every size, monospaced digits, `rounded` for a figure).
    static func width(_ text: String, size: CGFloat, weight: Font.Weight, rounded: Bool = false) -> CGFloat {
        var widest: CGFloat = 0, run = ""
        func close() {
            if !run.isEmpty { widest = max(widest, LVFont.width(run, size: size, weight: weight.uiFontWeight, rounded: rounded)) }
            run = ""
        }
        for character in text {
            if character == " " { close() } else if character.unicodeScalars.contains(where: { $0.isChinese }) { close(); run = String(character); close() } else { run.append(character) }
        }
        close()
        return widest
    }

    /// The widest run a line may not be split inside, kinsoku held (`hanWrapped`): `（整` and `合）` of a title, where `width` counts every character alone.
    /// The lines a title breaks into at `width`, filled greedily from its unsplittable runs (as a browser does), each run whole.
    static func kinsokuLines(_ text: String, size: CGFloat, weight: Font.Weight, width: CGFloat) -> [String] {
        var lines: [String] = [], line = ""
        for run in text.hanWrapped.split(whereSeparator: { $0 == "\u{200B}" }).map(String.init) {
            if !line.isEmpty, LVFont.width(line + run, size: size, weight: weight.uiFontWeight) > width { lines.append(line); line = run } else { line += run }
        }
        if !line.isEmpty { lines.append(line) }
        return lines
    }

    static func kinsokuWidth(_ text: String, size: CGFloat, weight: Font.Weight) -> CGFloat {
        text.hanWrapped.split(whereSeparator: { $0 == " " || $0 == "\u{200B}" }).map { LVFont.width(String($0), size: size, weight: weight.uiFontWeight) }.max() ?? 0
    }
}

/// The room the page's collapsed 1 px borders add to a table row beyond its padding (2 x 0.45rem) and its line: the border is laid out in device pixels, one pixel (1/3 pt at 3x)
/// for the share of a rule a head row and the last row carry, two for a row between two rules, each as WebKit's layout has it (`LVFont.layoutUnit`: 21/64 and 42/64). The page's
/// rows at 17 pt: a head row 15.28125 + 18.34375 + 21/64 = 33.953, a row between two rules 15.28125 + 20.171875 + 42/64 = 36.109, the last row 35.781.
enum TableRule {
    /// A head row, and the last row: the share of one rule.
    case edge
    /// A row between two rules.
    case between

    func room(scale: CGFloat) -> CGFloat { LVFont.layoutUnit((self == .edge ? 1 : 2) / scale) }
}

extension View {
    /// A table cell as the page's `th` / `td` draws it (html[data-shell] `.table-wrap > table`): padding 0.45rem 0.35rem, none at the table's
    /// left (first column) and right (last); a 1 pt `--border` below (part of the cell's own height, as `border-bottom` is) unless it is the last row; `end` aligns right. `topExtra` is room a row
    /// carries above its content (the slice name's key hanging from the baseline). `ruleSpace` is the room the page's collapsed border adds to the row (`TableRule`), whether or not this row draws the rule.
    func tableCell(rem: RemLength, column: Int, of count: Int, end: Bool, rule: Bool, ruleSpace: TableRule, topExtra: CGFloat = 0, minContent: CGFloat? = nil) -> some View {
        modifier(TableCellStyle(rem: rem, first: column == 0, last: column == count - 1, end: end, rule: rule, ruleSpace: ruleSpace, topExtra: topExtra))
            .layoutValue(key: MinContentKey.self, value: minContent.map { $0 + (column == 0 ? 0 : rem * 0.35) + (column == count - 1 ? 0 : rem * 0.35) })
    }
}

private struct TableCellStyle: ViewModifier {
    let rem: RemLength
    let first: Bool
    let last: Bool
    let end: Bool
    let rule: Bool
    let ruleSpace: TableRule
    let topExtra: CGFloat
    @Environment(\.displayScale) private var scale

    func body(content: Content) -> some View {
        let space = ruleSpace.room(scale: scale)
        return content
            .padding(.top, rem * 0.45 + topExtra).padding(.bottom, rem * 0.45 + space)
            .padding(.leading, first ? 0 : rem * 0.35).padding(.trailing, last ? 0 : rem * 0.35)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: end ? .topTrailing : .topLeading)
            .overlay(alignment: .bottom) { if rule { Rectangle().fill(Tokens.border.color).frame(height: Hairline.thickness).offset(y: (Hairline.thickness - space) / 2) } }
            .lookFrame("cell")
    }
}
