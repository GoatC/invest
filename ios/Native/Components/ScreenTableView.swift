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
/// | first column | takes the width the others leave |
/// | tr (cards) | padding 0.7rem 0; two columns, gap 0.35rem 1rem; 1 pt `--border` below |
/// | tr > :first-child (cards) | the whole width, 600 |
/// | tr > :not(:first-child)::before (cards) | the column's name above the value: 0.75rem, 400, `--muted`, line 1.1rem; none when the column has no name |
/// | tr > * (cards) | left, wraps; an empty cell is not drawn |
struct ScreenTableView: View {
    let table: ScreenTable
    @Rem private var rem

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
        Grid(alignment: .topLeading, horizontalSpacing: rem * 0.7, verticalSpacing: 0) {
            GridRow {
                ForEach(Array(table.columns.enumerated()), id: \.offset) { index, column in headCell(column, index) }
            }
            .padding(.vertical, rem * 0.45)
            line
            ForEach(Array(rows.enumerated()), id: \.element.key) { rowIndex, row in
                GridRow {
                    ForEach(Array(row.cells.enumerated()), id: \.offset) { index, cell in bodyCell(cell, index) }
                }
                .padding(.vertical, rem * 0.45)
                if rowIndex < rows.count - 1 { line }
            }
        }
    }

    /// The first column takes the width the others leave.
    private func grow(_ index: Int) -> CGFloat? { index == 0 ? CGFloat.infinity : nil }

    private func headCell(_ column: LongViewCore.TableColumn, _ index: Int) -> some View {
        let side: Alignment = column.end ? .trailing : .leading
        return Text(column.label).lv(rem * 0.8, weight: .semibold).foregroundStyle(Tokens.muted.color)
            .accessibilityLabel(column.a11y)
            .frame(maxWidth: grow(index), alignment: side)
            .gridColumnAlignment(column.end ? .trailing : .leading)
    }

    private func bodyCell(_ cell: TableCell, _ index: Int) -> some View {
        let side: Alignment = cell.end ? .trailing : .leading
        return text(cell, weight: .regular)
            .frame(maxWidth: grow(index), alignment: side)
            .fixedSize(horizontal: cell.nowrap, vertical: false)
    }

    private var line: some View {
        Rectangle().fill(Tokens.border.color).frame(height: 1).gridCellColumns(table.columns.count)
    }

    private func card(_ row: LongViewCore.TableRow) -> some View {
        VStack(alignment: .leading, spacing: rem * 0.35) {
            if let title = row.cells.first { text(title, weight: .semibold).frame(maxWidth: .infinity, alignment: .leading) }
            LazyVGrid(columns: cardColumns, alignment: .leading, spacing: rem * 0.35) {
                ForEach(Array(row.cells.enumerated()).dropFirst(), id: \.offset) { index, cell in
                    cardCell(cell, column: index < table.columns.count ? table.columns[index] : nil)
                }
            }
        }
        .padding(.vertical, rem * 0.7)
        .lookFrame("row")
        .overlay(alignment: .bottom) { Rectangle().fill(Tokens.border.color).frame(height: 1) }
    }

    private var cardColumns: [GridItem] {
        [GridItem(.flexible(), spacing: rem, alignment: .topLeading), GridItem(.flexible(), alignment: .topLeading)]
    }

    /// One cell of a row card, under its column's name; an empty cell is not drawn.
    @ViewBuilder private func cardCell(_ cell: TableCell, column: LongViewCore.TableColumn?) -> some View {
        if !cell.text.isEmpty || cell.note != nil {
            VStack(alignment: .leading, spacing: 0) {
                if let column, !column.label.isEmpty { columnName(column.label) }
                text(cell, weight: .regular)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .combine)
            .accessibilityLabel(Self.cardCellLabel(column, cell))
        }
    }

    private func columnName(_ label: String) -> some View {
        Text(label).lv(rem * 0.75, lineHeight: 1.1 / 0.75).foregroundStyle(Tokens.muted.color)
    }

    /// What VoiceOver reads for a card's cell: the column's name, the text and its note, the non-empty parts apart by a space.
    static func cardCellLabel(_ column: LongViewCore.TableColumn?, _ cell: TableCell) -> String {
        let parts: [String?] = [column?.a11y, cell.text, cell.note]
        return parts.compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " ")
    }

    /// A cell's text, its note after it in `--muted`.
    private func text(_ cell: TableCell, weight: Font.Weight) -> AnyView {
        // A <th> in a body row (the correlations' row titles) is drawn as a column head: 0.8rem, 600, --muted.
        if cell.header { return AnyView(Text(cell.text).lv(rem * 0.8, weight: .semibold).foregroundStyle(Tokens.muted.color)) }
        let figure: Font.Weight = weight == .semibold ? .black : .bold
        let main: Text = cell.strong ? Text(cell.text).fontWeight(figure) : Text(cell.text)
        var line: Text = main
        if let note = cell.note { line = main + Text(" ") + Text(note).foregroundStyle(Tokens.muted.color) }
        return AnyView(line.lv(rem * 0.88, weight: weight).foregroundStyle(Tokens.text.color))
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
