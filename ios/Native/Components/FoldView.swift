import LongViewCore
import SwiftUI

/// A `<details>` (`Fold<T>`; app/globals.css "details", `.page details > summary`, `.rule-fold`), nestable. The content shows at once,
/// without a height animation, as the page's does (nothing in the CSS animates a fold's height).
///
/// | selector | value |
/// | details > summary | `--accent`, 400 (600 for `details.risk-details`: `weight`), padding 0.65rem 0, at least 44 pt tall |
/// | .rule-fold > summary (`chevron`) | padding 0 0.25rem (html[data-shell]), at least 44 pt tall |
/// | open: summary to content (`openGap`) | 0.75rem under `details.risk-details[open] > summary` and `.rule-fold[open] > .alert-group`; none in a nested fold |
/// | summary marker (the page's disclosure triangle) | a right-pointing triangle with rounded corners, 10.67 pt square at 17 pt text (0.627 of the summary's font size) at 1.67 pt (0.098 em) from the summary's left, vertically centred on the first line, in the summary's colour (`markerColor`: `--accent`, `--muted` for `details.info`); the text starts one em after the summary's left; open it points down; no transition |
/// | .rule-fold > summary::after (`chevron`) | 0.5rem square, 2 pt right and bottom `--muted` edges, at the right; 45 degrees closed, -135 open; turns with Motion.ruleFoldSummaryAfterTransform |
/// Measured on the page's scroll-800 shot (task-12 verdict item 11): the triangle is 10.67 x 10.67 pt at x 35.67 against a summary at x 34, its centre on the first line also at AX5.
struct FoldView<Label: View, Content: View>: View {
    var chevron = false
    /// The space between an open fold's summary and its content, in rem: 0.75 under `details.risk-details` and `.rule-fold`, 0 for a nested fold.
    var openGap = 0.0
    /// The marker's colour, the summary's own, and the summary's font size in rem (the marker scales with it).
    var markerColor = Tokens.accent
    var markerEm = 1.0
    let a11y: String
    @ViewBuilder let label: Label
    @ViewBuilder let content: Content
    @State private var isOpen = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Rem private var rem

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Button(action: toggle) { summary }
                .buttonStyle(.plain)
                .lookID("look-fold")
                .accessibilityLabel(a11y)
                .accessibilityValue(isOpen ? "Expanded 已展開" : "Collapsed 已收合")
            if isOpen { VStack(alignment: .leading, spacing: 0) { content }.padding(.top, rem * openGap) }
        }
        #if DEBUG
        .onReceive(NotificationCenter.default.publisher(for: .lookOpenFolds)) { _ in isOpen = true }
        #endif
    }

    private func toggle() {
        var plain = Transaction(); plain.disablesAnimations = !chevron
        withTransaction(plain) { isOpen.toggle() }
    }

    private var summary: some View {
        HStack(alignment: chevron ? .center : .top, spacing: chevron ? rem * 0.75 : 0) {
            if !chevron { marker }
            label
            if chevron {
                Spacer(minLength: 0)
                turningChevron
            }
        }
        .padding(.vertical, chevron ? 0 : rem * 0.65)
        .padding(.horizontal, chevron ? rem * 0.25 : 0)
        .frame(maxWidth: .infinity, minHeight: Tokens.tapMin, alignment: .leading)
        .contentShape(Rectangle())
    }

    private var marker: some View {
        let em = rem * markerEm
        let side = em * 0.627
        return DisclosureTriangle()
            .fill(markerColor.color)
            .frame(width: side, height: side)
            .rotationEffect(.degrees(isOpen ? 90 : 0))
            .padding(.leading, em * 0.098)
            .frame(width: em, height: em * Tokens.bodyLineHeight, alignment: .leading)
    }

    private var turningChevron: some View {
        let edge: Color = Tokens.muted.color
        let turn = Motion.ruleFoldSummaryAfterTransform.animation(reduceMotion: reduceMotion)
        return Rectangle().fill(.clear).frame(width: rem * 0.5, height: rem * 0.5)
            .overlay(alignment: .trailing) { Rectangle().fill(edge).frame(width: 2) }
            .overlay(alignment: .bottom) { Rectangle().fill(edge).frame(height: 2) }
            .rotationEffect(.degrees(isOpen ? -135 : 45))
            .animation(turn, value: isOpen)
    }
}

extension FoldView where Label == FoldSummary {
    /// The fold the model gives: its summary in the page's link colour, its content drawn by `content`.
    init<T>(fold: Fold<T>, weight: Font.Weight = .regular, openGap: Double = 0, @ViewBuilder content: (T) -> Content) {
        self.init(openGap: openGap, a11y: fold.a11y, label: { FoldSummary(text: fold.summary, weight: weight) }, content: { content(fold.content) })
    }
}

/// WebKit's disclosure triangle: pointing right, its corners rounded (a 1 pt radius).
private struct DisclosureTriangle: Shape {
    func path(in rect: CGRect) -> Path {
        let inset: CGFloat = 1
        var path = Path()
        path.move(to: CGPoint(x: rect.minX + inset, y: rect.minY + inset))
        path.addLine(to: CGPoint(x: rect.minX + inset, y: rect.maxY - inset))
        path.addLine(to: CGPoint(x: rect.maxX - inset, y: rect.midY))
        path.closeSubpath()
        return path.strokedPath(StrokeStyle(lineWidth: inset * 2, lineJoin: .round)).union(path)
    }
}

struct FoldSummary: View {
    let text: String
    let weight: Font.Weight
    @Rem private var rem

    var body: some View {
        Text(text).lv(rem, weight: weight).foregroundStyle(Tokens.accent.color)
    }
}

#if DEBUG
extension Notification.Name {
    /// The look script's `openfolds` step: every fold on screen opens (posted again for the folds inside).
    static let lookOpenFolds = Notification.Name("longview.look.openfolds")
}
#endif
