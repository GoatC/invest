import LongViewCore
import SwiftUI

/// A page table (`ScreenTable`; app/globals.css "Tables", "Row cards", html[data-shell]; dump: `table.compact` and the row-card table
/// under `details.risk-details`). A table of more than three columns shows each row as a card on a phone (`cards`, components/table-cards.tsx).
///
/// | selector | value |
/// | table | 0.88rem, tabular digits |
/// | th | 0.8rem, 600, `--muted`; padding 0.45rem 0.35rem (none at the table's left and right edge); `end` right |
/// | th in a body row (`header`) | 0.8rem, 600, `--muted`, as a column head |
/// | td | padding as th; 1 pt `--border` below, none under the last row; `end` right; `nowrap` keeps its column as wide as the text; `strong` 700 (900 inside a 600 cell); td.small is 0.88rem too |
/// | columns | the page's automatic layout (AutoTableLayout): spare width goes to every column in proportion to its max-content width |
/// | tr (cards) | padding 0.7rem 0; two columns, gap 0.35rem 1rem; 1 pt `--border` below |
/// | tr > :first-child (cards) | the whole width, 600 |
/// | tr > :not(:first-child)::before (cards) | the column's name above the value: 0.75rem, 400, `--muted`, line 1.1rem; none when the column has no name |
/// | tr > * (cards) | left, wraps; an empty cell is not drawn |
struct ScreenTableView: View {
    let table: ScreenTable
    @Rem private var rem
    @Environment(\.columnWidth) private var cardWidth

    var body: some View {
        let rows = table.rows + table.foot
        VStack(alignment: .leading, spacing: 0) {
            if table.cards {
                ForEach(rows, id: \.key) { card($0) }
            } else {
                TableWrap { plain(rows) }
            }
        }
        .accessibilityElement(children: .contain)
    }

    private func plain(_ rows: [LongViewCore.TableRow]) -> some View {
        AutoTableLayout(columns: table.columns.count) {
            ForEach(Array(table.columns.enumerated()), id: \.offset) { index, column in headCell(column, index) }
            ForEach(Array(rows.enumerated()), id: \.element.key) { rowIndex, row in
                ForEach(Array(row.cells.enumerated()), id: \.offset) { index, cell in bodyCell(cell, index, rule: rowIndex < rows.count - 1) }
            }
        }
    }

    private func headCell(_ column: LongViewCore.TableColumn, _ index: Int) -> some View {
        // `th .bi > [lang='zh-Hant'] { white-space: nowrap }`: a column's name keeps its line.
        zh(column.label).lv(rem * 0.8, weight: .semibold).foregroundStyle(Tokens.muted.color)
            .fixedSize(horizontal: true, vertical: false)
            .accessibilityLabel(column.a11y)
            .tableCell(rem: rem, column: index, of: table.columns.count, end: column.end, rule: true, ruleSpace: 0.5)
    }

    private func bodyCell(_ cell: TableCell, _ index: Int, rule: Bool) -> some View {
        text(cell, weight: .regular)
            .fixedSize(horizontal: cell.nowrap, vertical: false)
            .tableCell(rem: rem, column: index, of: table.columns.count, end: cell.end, rule: rule, ruleSpace: 0.5, minContent: minContent(cell))
    }

    /// A cell's min-content: none for a nowrap cell (its own width), else the widest run of its text and note.
    private func minContent(_ cell: TableCell) -> CGFloat? {
        if cell.nowrap { return nil }
        let words: String = [cell.text, cell.note].compactMap { $0 }.joined(separator: " ")
        return MinContent.width(words, size: rem * 0.88, weight: .regular)
    }

    private func card(_ row: LongViewCore.TableRow) -> some View {
        VStack(alignment: .leading, spacing: rem * 0.35) {
            if let title = row.cells.first { text(title, weight: .semibold, room: cardWidth).frame(maxWidth: .infinity, alignment: .leading) }
            cellGrid(row)
        }
        .padding(.vertical, rem * 0.7)
        .lookFrame("row")
        .overlay(alignment: .bottom) { Rectangle().fill(Tokens.border.color).frame(height: 1) }
    }

    /// The cells after the title in two columns, row by row; an empty cell is not drawn, the ones after it move up. Every cell is laid out (a LazyVGrid in the screen's
    /// scroll view guesses the height of the rows it has not drawn: an empty band after the last card of the open correlations table).
    private func cellGrid(_ row: LongViewCore.TableRow) -> some View {
        let shown = row.cells.enumerated().dropFirst().filter { !$0.element.text.isEmpty || $0.element.note != nil }
        let pairs = stride(from: 0, to: shown.count, by: 2).map { Array(shown.dropFirst($0).prefix(2)) }
        return VStack(alignment: .leading, spacing: rem * 0.35) {
            ForEach(Array(pairs.enumerated()), id: \.offset) { _, pair in
                HStack(alignment: .top, spacing: rem) {
                    ForEach(pair, id: \.offset) { index, cell in cardCell(cell, column: index < table.columns.count ? table.columns[index] : nil) }
                    if pair.count == 1 { Color.clear.frame(maxWidth: .infinity, maxHeight: 0) }
                }
            }
        }
    }

    /// One cell of a row card, under its column's name; an empty cell is not drawn.
    @ViewBuilder private func cardCell(_ cell: TableCell, column: LongViewCore.TableColumn?) -> some View {
        if !cell.text.isEmpty || cell.note != nil {
            VStack(alignment: .leading, spacing: 0) {
                if let column, !column.label.isEmpty { columnName(column.label) }
                text(cell, weight: .regular, room: (cardWidth - rem) / 2)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .combine)
            .accessibilityLabel(Self.cardCellLabel(column, cell))
        }
    }

    private func columnName(_ label: String) -> some View {
        zh(label).lv(rem * 0.75, lineHeight: 1.1 / 0.75).foregroundStyle(Tokens.muted.color)
    }

    /// What VoiceOver reads for a card's cell: the column's name, the text and its note, the non-empty parts apart by a space.
    static func cardCellLabel(_ column: LongViewCore.TableColumn?, _ cell: TableCell) -> String {
        let parts: [String?] = [column?.a11y, cell.text, cell.note]
        return parts.compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " ")
    }

    /// A word too wide for `room` breaks at any character, as the row cards' cells do (`overflow-wrap: anywhere`, globals.css:3155); a word that fits stays whole (1 pt of tolerance: WebKit's width and ours differ by a fraction, and `ANT,` at 68.5 is the page's whole line).
    private func anywhere(_ text: String, size: CGFloat, weight: Font.Weight, room: CGFloat?) -> String {
        guard let room else { return text }
        return text.split(separator: " ", omittingEmptySubsequences: false).map { word in
            LVFont.width(String(word), size: size, weight: weight.uiFontWeight) > room + 1 ? word.map(String.init).joined(separator: "\u{200B}") : String(word)
        }.joined(separator: " ")
    }

    /// A cell's text, its note after it in `--muted`. `room` is the width a row card gives it (nil in a plain table).
    private func text(_ cell: TableCell, weight: Font.Weight, room: CGFloat? = nil) -> AnyView {
        // A <th> in a body row (the correlations' row titles) is drawn as a column head: 0.8rem, 600, --muted.
        if cell.header { return AnyView(zh(cell.text).lv(rem * 0.8, weight: .semibold).foregroundStyle(Tokens.muted.color)) }
        let figure: Font.Weight = weight == .semibold ? .black : .bold
        let main: Text = zhText(anywhere(cell.text, size: rem * 0.88, weight: cell.strong ? figure : weight, room: room), size: rem * 0.88, weight: cell.strong ? figure : weight).fontWeight(cell.strong ? figure : nil)
        var line: Text = main
        if let note = cell.note { line = main + Text(" ") + zhText(anywhere(note, size: rem * 0.88, weight: weight, room: room), size: rem * 0.88, weight: weight).foregroundStyle(Tokens.muted.color) }
        return AnyView(line.closed.lv(rem * 0.88, weight: weight).foregroundStyle(Tokens.text.color).accessibilityLabel([cell.text, cell.note].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " ")))
    }
}

/// `.table-wrap { overflow-x: auto }` (app/globals.css): a table fills the box when its columns fit, and when they do not (a nowrap column,
/// a large text size) it keeps its own width and slides sideways inside the box; the box and the card stay the page's width.
struct TableWrap<Content: View>: View {
    @ViewBuilder let content: Content

    var body: some View {
        ViewThatFits(in: .horizontal) {
            content
            ScrollView(.horizontal, showsIndicators: false) { content }
        }
    }
}
