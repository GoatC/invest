import SwiftUI

/// Items in a row that wraps onto the next line (CSS `display: flex; flex-wrap: wrap`), with a column and a row gap.
/// shortcut: items sit at the top of their line, not on a shared baseline; upgrade if a wrapped row shows the difference.
struct FlowLayout: Layout {
    var column: CGFloat
    var row: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        arrange(width: proposal.width ?? .infinity, subviews: subviews).size
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let spots = arrange(width: bounds.width, subviews: subviews).spots
        for (index, spot) in spots.enumerated() {
            subviews[index].place(at: CGPoint(x: bounds.minX + spot.x, y: bounds.minY + spot.y), proposal: ProposedViewSize(width: bounds.width, height: nil))
        }
    }

    private func arrange(width: CGFloat, subviews: Subviews) -> (size: CGSize, spots: [CGPoint]) {
        var spots: [CGPoint] = []
        var x: CGFloat = 0, y: CGFloat = 0, lineHeight: CGFloat = 0, widest: CGFloat = 0
        for view in subviews {
            let size = view.sizeThatFits(ProposedViewSize(width: width, height: nil))
            if x > 0, x + size.width > width { x = 0; y += lineHeight + row; lineHeight = 0 }
            spots.append(CGPoint(x: x, y: y))
            x += size.width + column
            lineHeight = max(lineHeight, size.height)
            widest = max(widest, x - column)
        }
        return (CGSize(width: widest, height: y + lineHeight), spots)
    }
}
