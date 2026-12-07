import SwiftUI

/// The width of the column a card's content sits in, set by DashboardScreen (the page's column) and narrowed by each Card (its padding): what `FitText` fits to.
struct ColumnWidthKey: EnvironmentKey { static let defaultValue: CGFloat = .infinity }

extension EnvironmentValues {
    var columnWidth: CGFloat {
        get { self[ColumnWidthKey.self] }
        set { self[ColumnWidthKey.self] = newValue }
    }
}

/// A run the page never breaks (a figure, a date: `white-space: nowrap`, or digits that cannot split) kept on one line inside a column too narrow for it
/// (D14 of the phase plan: the page lets it run past the edge, a native screen keeps it inside). It is scaled down just enough to fit, from its left edge,
/// and never when it fits already: at the default size its size is the page's. The scaled box is the layout's, so what follows moves up with it.
/// The fit is worked out from the text's width in the font it is drawn in and the column's width, not measured back from the layout: a measured size
/// fed into the layout widened the column it sat in.
struct FitText: View {
    let text: String
    let size: CGFloat
    /// What the run's own surroundings take of the column (a date's marker gutter, a capsule's padding).
    var inset: CGFloat = 0
    @Environment(\.columnWidth) private var column
    var weight: Font.Weight = .regular
    var cssWeight: CGFloat?
    var rounded = false
    var tabular = true
    var lineHeight: CGFloat = Tokens.bodyLineHeight

    var body: some View {
        let ui = cssWeight.map { UIFont.Weight($0) } ?? weight.uiFontWeight
        let natural = (text as NSString).size(withAttributes: [.font: LVFont.ui(size: size, weight: ui, rounded: rounded, tabular: tabular), .kern: LVFont.cjkKern(size: size, weight: ui)]).width.rounded(.up)
        let scale = min(1, (column - inset) / max(1, natural))
        let height = size * lineHeight
        return zh(text).lv(size, weight: weight, rounded: rounded, lineHeight: lineHeight, tabular: tabular, cssWeight: cssWeight)
            .fixedSize()
            .scaleEffect(scale, anchor: .topLeading)
            .frame(width: natural * scale, height: height * scale, alignment: .topLeading)
    }
}
