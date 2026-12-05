import SwiftUI

/// An item that sits at the right edge of its line (CSS `margin-left: auto` in a flex row).
private struct TrailingKey: LayoutValueKey { static let defaultValue = false }

extension View {
    func flowTrailing() -> some View { layoutValue(key: TrailingKey.self, value: true) }
}

/// Items in a row that wraps onto the next line (CSS `display: flex; flex-wrap: wrap`) with a column and a row gap: an item takes its
/// own width, or the line's when it is wider, and goes to the next line when it does not fit after the others.
/// shortcut: items are centred in their line, where the page aligns baselines; the alert tile's row is within 1.2 pt of it (dump:
/// icon, title and value centres). Upgrade with `firstTextBaseline` alignment if a row shows the difference.
struct FlowLayout: Layout {
    var column: CGFloat
    var row: CGFloat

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
            let height = line.map { sizes[$0].height }.max() ?? 0
            var left: CGFloat = 0
            for index in line {
                let trailing = subviews[index][TrailingKey.self] && width.isFinite
                let at = trailing ? max(left, width - sizes[index].width) : left
                spots[index] = CGPoint(x: at, y: y + (height - sizes[index].height) / 2)
                left = at + sizes[index].width + column
            }
            widest = max(widest, left - column)
            y += height + row
        }
        return (CGSize(width: widest, height: max(0, y - row)), spots, sizes)
    }
}
