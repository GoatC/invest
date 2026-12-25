import LongViewCore
import SwiftUI

/// A `<details>` (`Fold<T>`; app/globals.css "details", `.page details > summary`, `.rule-fold`), nestable. The content shows at once,
/// without a height animation, as the page's does (nothing in the CSS animates a fold's height).
///
/// | selector | value |
/// | details > summary | `--accent`, 400 (600 for `details.risk-details`: `weight`), padding 0.65rem 0, its natural height; a 44 pt tap and accessibility frame (`TapFrame`) |
/// | .rule-fold > summary (`chevron`) | padding 0 0.25rem (html[data-shell]), at least 44 pt tall (`min-height: var(--tap-min)`) |
/// | open: summary to content (`openGap`) | 0.75rem under `details.risk-details[open] > summary` and `.rule-fold[open] > .alert-group`; none in a nested fold |
/// | summary text | starts one em after the marker's left on its first line; lines 2 and after start at the summary's left, under the marker (`list-style-position: inside`: verdict-2 item 6) |
/// | summary marker (the page's disclosure triangle) | a right-pointing triangle with rounded corners, 10.67 pt square at 17 pt text (0.627 of the summary's font size) at 1.67 pt (0.098 em) from the summary's left, vertically centred on the first line, in the summary's colour (`markerColor`: `--accent`, `--muted` for `details.info`); the text starts the marker's advance after the summary's left (▶ or ▼ and a space in the summary's font: 17.42 closed and 16.83 open at 17 pt, 600); open it points down; no transition |
/// | .rule-fold > summary::after (`chevron`) | 0.5rem square, 2 pt right and bottom `--muted` edges, at the right; 45 degrees closed, -135 open; turns with Motion.ruleFoldSummaryAfterTransform |
/// Measured on the page's scroll-800 shot (task-12 verdict item 11): the triangle is 10.67 x 10.67 pt at x 35.67 against a summary at x 34, its centre on the first line also at AX5.
struct FoldView<Label: View, Content: View>: View {
    var chevron = false
    /// The space between an open fold's summary and its content, in rem: 0.75 under `details.risk-details` and `.rule-fold`, 0 for a nested fold.
    var openGap = 0.0
    /// The marker's colour, the summary's own, and the summary's font size in rem (the marker scales with it).
    var markerColor = Tokens.accent
    var markerEm = 1.0
    /// The summary of a fold with a marker (not `chevron`): its text, drawn here so the marker can stand inline before it.
    var summaryText: FoldSummaryText?
    let a11y: String
    @ViewBuilder let label: Label
    @ViewBuilder let content: Content
    @State private var isOpen = false
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Rem private var rem

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            TapFrame(minHeight: Tokens.tapMin) {
                Button(action: toggle) { summary }
                    .buttonStyle(.plain)
                    .lookID("look-fold")
                    .accessibilityLabel(a11y)
                    .accessibilityValue(isOpen ? "Expanded 已展開" : "Collapsed 已收合")
            }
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
            if let summaryText { inline(summaryText) } else { label }
            if chevron {
                Spacer(minLength: 0)
                turningChevron
            }
        }
        .padding(.vertical, chevron ? 0 : rem * 0.65)
        .padding(.horizontal, chevron ? rem * 0.25 : 0)
        // `.rule-fold > summary { min-height: var(--tap-min) }`: the chevron fold is 44 pt tall on the page. The ⓘ's summary has no min-height (41.58 at 17 pt):
        // `TapFrame` gives it its 44 pt frame all the same, without taking the extra from the layout.
        .frame(maxWidth: .infinity, minHeight: chevron ? Tokens.tapMin : nil, maxHeight: .infinity, alignment: .leading)
        .contentShape(Rectangle())
    }

    /// The page's marker is inline (`list-style-position: inside`): it stands where the first line starts, and the lines that wrap start under it, at the
    /// summary's own left. The first line is indented by one em; the marker is drawn over that indent.
    private func inline(_ summary: FoldSummaryText) -> some View {
        let size = rem.px * summary.em
        // The indent is the marker's own advance: WebKit draws `disclosure-closed` as ▶ (U+25B6) and `disclosure-open` as ▼ (U+25BC), each followed by a space, in the
        // summary's font and weight. Measured in the simulator against the page's dump, that is 17.44 / 16.84 at 17 pt (page 17.42 closed, 16.83 open) at 600, 16.97 at 400
        // (16.95), 14.79 at 14.45 (14.78) and 44.52 at 45.05 (44.52). The indent is exactly that: a no-break space kerned to the slot (an em space is 0.9746 em at these sizes, so 0.3 to 0.5 pt short).
        let slot = LVFont.width((isOpen ? "\u{25BC}" : "\u{25B6}") + " ", size: size, weight: summary.weight.uiFontWeight, tabular: false)
        return (LVFont.indent(slot, size: size, weight: summary.weight.uiFontWeight) + summary.text(size)).lv(size, weight: summary.weight)
            .overlay(alignment: .topLeading) { marker }
    }

    private var marker: some View {
        let em = rem.px * markerEm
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

/// Lays its one child out at its natural height but places it with a frame of at least `minHeight`, the extra hanging out evenly above and below, so the layout keeps the
/// page's own pitch (a summary 41.58 tall) while the tap target and the accessibility frame are 44 (CLAUDE.md: nothing to tap is smaller). Where the extra overlaps a neighbour's
/// frame (1.2 pt each side) the later of the two in drawing order wins a hit, as for any two overlapping frames.
private struct TapFrame: Layout {
    let minHeight: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        subviews.first?.sizeThatFits(ProposedViewSize(width: proposal.width, height: nil)) ?? .zero
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        subviews.first?.place(at: CGPoint(x: bounds.minX, y: bounds.midY), anchor: .leading, proposal: ProposedViewSize(width: bounds.width, height: max(bounds.height, minHeight)))
    }
}

/// A fold's summary as the text of the page's `summary`: its size as a multiple of the rem, its weight, and the Text at a size (colours and runs in it).
struct FoldSummaryText {
    var em = 1.0
    var weight: Font.Weight = .regular
    let text: (CGFloat) -> Text
}

extension FoldView where Label == EmptyView {
    /// A fold with the page's marker before its summary text.
    init(openGap: Double = 0, markerColor: LVColor = Tokens.accent, markerEm: Double = 1, a11y: String, summary: FoldSummaryText, @ViewBuilder content: () -> Content) {
        self.init(openGap: openGap, markerColor: markerColor, markerEm: markerEm, summaryText: summary, a11y: a11y, label: { EmptyView() }, content: content)
    }

    /// The fold the model gives: its summary in the page's link colour, its content drawn by `content`.
    init<T>(fold: Fold<T>, weight: Font.Weight = .regular, openGap: Double = 0, @ViewBuilder content: (T) -> Content) {
        let text = fold.summary
        self.init(openGap: openGap, a11y: fold.a11y, summary: FoldSummaryText(weight: weight) { zhText(text, size: $0, weight: weight).foregroundStyle(Tokens.accent.color).closed }, content: { content(fold.content) })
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

#if DEBUG
extension Notification.Name {
    /// The look script's `openfolds` step: every fold on screen opens (posted again for the folds inside).
    static let lookOpenFolds = Notification.Name("longview.look.openfolds")
}
#endif
