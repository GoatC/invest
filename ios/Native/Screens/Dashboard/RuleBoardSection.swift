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
            StatusMark(text: rules.icon, size: rem.px * 0.8, weight: .heavy).foregroundStyle(ToneStyle.badgeInk(rules.tone).color)
                .frame(width: rem * 1.4, height: rem * 1.4)
                .background(ToneStyle.badge(rules.tone).color, in: Circle())
                .accessibilityHidden(true)
            RuleHead(gap: rem * 0.1) {
                HStack(alignment: .firstTextBaseline, spacing: rem * 0.5) {
                    // Each is as narrow as one character at the largest sizes, where the page wraps them a character to a line and lets them run
                    // past their column (inside the card: `RuleHead` keeps the column's width, so the card and its chevron keep theirs); never narrower,
                    // or the glyphs are cut to slivers.
                    zh(rules.title).lv(rem.px * 1.18, weight: .semibold).foregroundStyle(Tokens.text.color).frame(minWidth: rem * 1.18, alignment: .leading)
                    zh(rules.count).lv(rem.px * 0.9, weight: .bold).foregroundStyle(ToneStyle.status(rules.tone).color).frame(minWidth: rem * 0.9, alignment: .leading)
                }
                // `.rule-fold-which`: nowrap, cut with an ellipsis (it is one line at any size), as wide as the title and count above it.
                if let which = rules.which { zh(which).lv(rem.px * 0.82).lineLimit(1).foregroundStyle(Tokens.muted.color) }
            }
        }
    }

    private var open: some View {
        VStack(alignment: .leading, spacing: rem * 0.25) {
            AlertTilesView(tiles: rules.tiles)
            Button { context.open(rules.link.href) } label: {
                zh(rules.link.label).underlined().lv(rem.px).foregroundStyle(Tokens.accent.color).frame(minHeight: Tokens.tapMin)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(rules.link.a11y)
        }
    }
}

/// The rule board's head text: the title and count (first child) keep the width they are offered, or run past it where their character-wide minimums are wider
/// (the page's text column does the same); the `which` line (second child) is as wide as that first line is, and cut with its ellipsis. What follows in the card
/// (the chevron) keeps its place in the column, because this layout reports the offered width.
private struct RuleHead: Layout {
    let gap: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        guard let top = subviews.first else { return .zero }
        let first = top.sizeThatFits(ProposedViewSize(width: proposal.width, height: nil))
        let second = subviews.count > 1 ? subviews[1].sizeThatFits(ProposedViewSize(width: first.width, height: nil)).height + gap : 0
        return CGSize(width: proposal.width ?? first.width, height: first.height + second)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        guard let top = subviews.first else { return }
        let first = top.sizeThatFits(ProposedViewSize(width: bounds.width, height: nil))
        top.place(at: bounds.origin, anchor: .topLeading, proposal: ProposedViewSize(width: first.width, height: nil))
        if subviews.count > 1 {
            subviews[1].place(at: CGPoint(x: bounds.minX, y: bounds.minY + first.height + gap), anchor: .topLeading, proposal: ProposedViewSize(width: first.width, height: nil))
        }
    }
}
