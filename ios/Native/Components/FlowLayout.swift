import SwiftUI

/// An item that sits at the right edge of its line (CSS `margin-left: auto` in a flex row).
private struct TrailingKey: LayoutValueKey { static let defaultValue = false }

extension View {
    func flowTrailing() -> some View { layoutValue(key: TrailingKey.self, value: true) }
}

/// Items in a row that wraps onto the next line (CSS `display: flex; flex-wrap: wrap`) with a column and a row gap: an item takes its
/// own width, or the line's when it is wider, and goes to the next line when it does not fit after the others.
/// Items in a line are aligned on `alignment`: `.firstTextBaseline` for the alert tile's `.alert-top` (`align-items: baseline`), `.center` otherwise.
struct FlowLayout: Layout {
    var column: CGFloat
    var row: CGFloat
    var alignment: VerticalAlignment = .center

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        arrange(width: proposal.width ?? .infinity, subviews: subviews).size
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        let placed = arrange(width: bounds.width, subviews: subviews)
        for (index, spot) in placed.spots.enumerated() {
            subviews[index].place(at: CGPoint(x: bounds.minX + spot.x, y: bounds.minY + spot.y), proposal: ProposedViewSize(width: placed.sizes[index].width, height: placed.sizes[index].height))
        }
    }

    private func arrange(width: CGFloat, subviews: Subviews) -> (size: CGSize, spots: [CGPoint], sizes: [CGSize]) {
        let sizes = subviews.map { view -> CGSize in
            let ideal = view.sizeThatFits(.unspecified)
            return ideal.width <= width ? ideal : view.sizeThatFits(ProposedViewSize(width: width, height: nil))
        }
        var lines: [[Int]] = [[]]
        var x: CGFloat = 0
        for index in subviews.indices {
            if x > 0, x + sizes[index].width > width { lines.append([]); x = 0 }
            lines[lines.count - 1].append(index)
            x += sizes[index].width + column
        }
        var spots = [CGPoint](repeating: .zero, count: subviews.count)
        var y: CGFloat = 0, widest: CGFloat = 0
        for line in lines where !line.isEmpty {
            // The line's top is its highest item's distance above the alignment guide; its bottom the deepest below it.
            let above = line.map { subviews[$0].dimensions(in: ProposedViewSize(sizes[$0]))[alignment] }
            let ascent = above.max() ?? 0
            let descent = line.enumerated().map { sizes[$1].height - above[$0] }.max() ?? 0
            var left: CGFloat = 0
            for (at, index) in line.enumerated() {
                let trailing = subviews[index][TrailingKey.self] && width.isFinite
                let x = trailing ? max(left, width - sizes[index].width) : left
                spots[index] = CGPoint(x: x, y: y + ascent - above[at])
                left = x + sizes[index].width + column
            }
            widest = max(widest, left - column)
            y += ascent + descent + row
        }
        return (CGSize(width: widest, height: max(0, y - row)), spots, sizes)
    }
}
