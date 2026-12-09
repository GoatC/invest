import LongViewCore
import SwiftUI

/// The rules at a glance under the poster (app/page.tsx `RuleBoard`; globals.css `.rule-board`, `.rule-fold`, html[data-shell]): not a card
/// but its name on the grey ground over one white group of rows. Closed by default: the worst state's badge, how many need attention and
/// which rules, with a chevron; a tap opens the tiles and the link to the proposals.
///
/// | selector | value |
/// | .rule-fold > summary | padding 0 0.25rem; the badge, then the text 0.75rem to its right, the chevron at the end |
/// | span.alert-icon | 1.4rem circle, 0.8rem, 800 (as the tiles' badge) |
/// | span.rule-fold-head | gap 0.5rem: h2 1.18rem 600, then the count 0.9rem 700 in the tone's text colour |
/// | span.rule-fold-which | 0.82rem, `--muted`; 0.1rem under the head |
/// | open | tiles 0.75rem under the summary; a.rule-fold-more 0.25rem under them, `--accent`, 44 pt tall |
struct RuleBoardSection: View {
    let rules: RulesCard
    @EnvironmentObject private var context: NativeContext
    @Rem private var rem

    var body: some View {
        FoldView(chevron: true, openGap: 0.75, a11y: rules.a11y, label: { head }, content: { open })
            .lookFrame("card")
    }

    private var head: some View {
        HStack(spacing: rem * 0.75) {
            StatusMark(text: rules.icon, size: rem * 0.8, weight: .heavy).foregroundStyle(ToneStyle.badgeInk(rules.tone).color)
                .frame(width: rem * 1.4, height: rem * 1.4)
                .background(ToneStyle.badge(rules.tone).color, in: Circle())
                .accessibilityHidden(true)
            Overflowing { VStack(alignment: .leading, spacing: rem * 0.1) {
                HStack(alignment: .firstTextBaseline, spacing: rem * 0.5) {
                    // Each is as narrow as one character at the largest sizes, where the page wraps them a character to a line and lets them run
                    // past their column (inside the card: `Overflowing` keeps the column's width, so the card and its chevron keep theirs); never narrower,
                    // or the glyphs are cut to slivers.
                    zh(rules.title).lv(rem * 1.18, weight: .semibold).foregroundStyle(Tokens.text.color).frame(minWidth: rem * 1.18, alignment: .leading)
                    zh(rules.count).lv(rem * 0.9, weight: .bold).foregroundStyle(ToneStyle.status(rules.tone).color).frame(minWidth: rem * 0.9, alignment: .leading)
                }
                // `.rule-fold-which`: nowrap, cut with an ellipsis (it is one line at any size).
                if let which = rules.which { zh(which).lv(rem * 0.82).lineLimit(1).foregroundStyle(Tokens.muted.color).frame(minWidth: rem * 0.82, alignment: .leading) }
            } }
        }
    }

    private var open: some View {
        VStack(alignment: .leading, spacing: rem * 0.25) {
            AlertTilesView(tiles: rules.tiles)
            Button { context.open(rules.link.href) } label: {
                zh(rules.link.label).lv(rem).foregroundStyle(Tokens.accent.color).frame(minHeight: Tokens.tapMin)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(rules.link.a11y)
        }
    }
}

/// A child that keeps the width it is offered even where it is wider (a character-wide minimum): the parent sees the offered width, the child is placed at the
/// leading edge and runs past it, as the page's text column runs past its flex item. What follows (the chevron) keeps its place in the column.
private struct Overflowing: Layout {
    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        guard let child = subviews.first else { return .zero }
        let size = child.sizeThatFits(ProposedViewSize(width: proposal.width, height: nil))
        return CGSize(width: proposal.width ?? size.width, height: size.height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        subviews.first?.place(at: bounds.origin, anchor: .topLeading, proposal: ProposedViewSize(width: bounds.width, height: nil))
    }
}
