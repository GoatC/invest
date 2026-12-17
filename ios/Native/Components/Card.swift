import LongViewCore
import SwiftUI

/// A section's card and its head (app/globals.css `.card`, html[data-shell]; dump: `div.dash-row > div.dash-main > section.card`).
///
/// | selector | value |
/// | section.card | padding 0.9rem 1rem; radius 22 (--radius-lg, fixed); `--surface`; no border, no shadow |
/// | section.card > h2 | 1.18rem, 600, line height 1.35; 0.9rem above the content (the card is a `.form` grid, gap 0.9rem); padding-right 2.5rem with an ⓘ |
/// | details.info.how > summary (the ⓘ) | 44 × 44 at 0.5rem from the card's top and right |
/// | `.card > .row.spread > h2 + a` | `--accent`, min height 44 pt, a › after it (0.3rem, 1.2em); the row wraps (`.row`: gap 0.5rem 1rem), the link then on a line of its own at the start |
struct Card<Content: View>: View {
    let title: String
    var link: ScreenLink?
    /// The card's ⓘ: its text, VoiceOver name and the glyph on its button (the page's markup, so the model's).
    var info: (text: String, a11y: String, mark: String)?
    /// The title's VoiceOver name (the model's `a11y`).
    var a11y: String?
    @ViewBuilder let content: Content
    @EnvironmentObject private var context: NativeContext
    @Rem private var rem
    @Environment(\.columnWidth) private var column

    var body: some View {
        VStack(alignment: .leading, spacing: rem * 0.9) {
            head.lookFrame("head")
            content
        }
        .transformEnvironment(\.columnWidth) { $0 -= rem * 2 }
        .padding(.horizontal, rem * 1)
        .padding(.vertical, rem * 0.9)
        .frame(maxWidth: .infinity, alignment: .leading)
        .lookFrame("card")
        .background(Tokens.surface.color, in: RoundedRectangle(cornerRadius: Tokens.radiusLg, style: .continuous))
        .overlay(alignment: .topTrailing) {
            // The page's `details.info` follows the card's chart and caption in its DOM and comes before the fold (a card's last part): VoiceOver reads it there.
            if let info { InfoButton(text: info.text, a11y: info.a11y, mark: info.mark).padding([.top, .trailing], rem * 0.5).accessibilitySortPriority(-0.5) }
        }
        .accessibilityElement(children: .contain)
    }

    private var heading: some View {
        let size = rem.px * 1.18, room = column - rem * 2 - (info == nil ? 0 : rem * 2.5)
        // Where a run that may not be split (`（整`, `合）`) is wider than the h2, the page lets it run into the ⓘ's padding, each such run on a line of its own;
        // SwiftUI would give the whole title the wider width, so the lines are made here.
        return Group {
            if MinContent.kinsokuWidth(title, size: size, weight: .semibold) > room {
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(Array(MinContent.kinsokuLines(title, size: size, weight: .semibold, width: room).enumerated()), id: \.offset) { _, line in
                        zh(line).lv(size, weight: .semibold).fixedSize()
                    }
                }
                .frame(width: room, alignment: .leading)
            } else {
                zh(title).lv(size, weight: .semibold)
            }
        }
        .foregroundStyle(Tokens.text.color)
        .padding(.trailing, info == nil ? 0 : rem * 2.5)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(a11y ?? title)
        .accessibilityAddTraits(.isHeader)
    }

    @ViewBuilder private var head: some View {
        if let link {
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .center, spacing: rem.px) {
                    heading
                    Spacer(minLength: 0)
                    linkButton(link)
                }
                VStack(alignment: .leading, spacing: rem * 0.5) {
                    heading
                    linkButton(link, fillsRow: linkWraps(link))
                }
            }
        } else {
            heading.frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    /// The link's text does not fit the row on one line: the page's `a` then takes the whole row (a link that fits keeps its own width, `估值 ›`).
    private func linkWraps(_ link: ScreenLink) -> Bool {
        LVFont.width(link.label, size: rem.px, weight: .regular) + rem * 0.3 + LVFont.width("›", size: rem.px * 1.2, weight: .regular) > column - rem * 2
    }

    /// `fillsRow`: the link wrapped under the title, where the page's `a` (an inline flex box) takes the whole row, its text wraps in what the › leaves and the › stands at the row's end.
    private func linkButton(_ link: ScreenLink, fillsRow: Bool = false) -> some View {
        Button { context.open(link.href) } label: {
            HStack(spacing: rem * 0.3) {
                zh(link.label).lv(rem.px).frame(maxWidth: fillsRow ? .infinity : nil, alignment: .leading)
                // The › is CSS `content` (globals.css `.card > .row.spread > h2 + a::after`): style, not text, so it stays here.
                zh("›").lv(rem.px * 1.2)
            }
            .foregroundStyle(Tokens.accent.color)
            .frame(minHeight: Tokens.tapMin)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(link.a11y)
    }
}
