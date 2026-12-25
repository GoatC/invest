import LongViewCore
import SwiftUI

/// The watchlist (app/page.tsx `Watchlist`; globals.css `.summary-lines`, html[data-shell]): each watched stock's distance to its zones and its
/// red-flag light, as a bulleted list. Where the page could not read it, a tinted line in place of the card.
///
/// | selector | value |
/// | ul.summary-lines | padding-left 1.2rem, gap 0.35rem, 1.05rem |
/// | li | the ticker as a link, the line, then the light's status icon (700, its tone's text colour) and its words, as a link; links `--accent`, underlined |
/// | p.muted | 1rem `--muted` when nothing is watched |
struct WatchlistSection: View {
    let section: ScreenSection<WatchlistCard>
    @Rem private var rem
    @EnvironmentObject private var context: NativeContext

    var body: some View {
        switch section {
        case .unavailable(let unavailable): UnavailableBanner(unavailable: unavailable)
        case .shown(let card): shown(card)
        }
    }

    private func shown(_ card: WatchlistCard) -> some View {
        Card(title: card.title, link: card.link, a11y: card.a11y) {
            if let empty = card.empty {
                zh(empty).lv(rem.px).foregroundStyle(Tokens.muted.color)
            } else {
                VStack(alignment: .leading, spacing: rem * 0.35) {
                    ForEach(card.rows, id: \.key) { row in line(row) }
                }
            }
        }
    }

    private func line(_ row: WatchRow) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 0) {
            Bullet(size: rem.px * 1.05).foregroundStyle(Tokens.text.color)
            InlineText(runs: runs(row), size: rem.px * 1.05, inset: rem * 1.2).frame(maxWidth: .infinity, alignment: .leading)
        }
        // As the page reads it: the line's own name, then its links one by one (the ticker, the light's words), each a link with the page's name.
        .accessibilityElement(children: .ignore)
        .accessibilityChildren {
            Text(row.a11y)
            if let ticker = row.ticker, let href = row.href {
                Button(ticker) { context.open(href) }.accessibilityAddTraits(.isLink)
            }
            if let light = row.light {
                Button(light.a11y) { context.open(light.href) }.accessibilityAddTraits(.isLink)
            }
        }
    }

    private func runs(_ row: WatchRow) -> [InlineText.Run] {
        var runs: [InlineText.Run] = []
        if let ticker = row.ticker, let href = row.href { runs += [.init(text: ticker, href: href), .init(text: " ")] }
        runs.append(.init(text: row.text))
        if let light = row.light {
            // The status icon is an inline box 1.1rem wide with the glyph centred: a quarter em either side of it, and 0.15 em more (measured: the page's ink is 2.67 pt
            // and its link 5.33 pt further right at 17.85 pt).
            let more = rem.px * 1.05 * 0.15 // a kern is an inline advance, not a layout length: not floored
            runs += [.init(text: " "), .init(text: "\u{2005}", kern: more), .init(text: light.icon, color: ToneStyle.statusIcon(light.tone), bold: true), .init(text: "\u{2005}", kern: more), .init(text: light.text, href: light.href)]
        }
        return runs
    }
}

extension ToneStyle {
    /// The status icon's text colour (`.status-icon.ok`, `.watch`, `.alert`): the page's class names, as the model's `tone` says them.
    static func statusIcon(_ tone: String) -> LVColor {
        switch tone {
        case "ok": return Tokens.okText
        case "watch": return Tokens.warnText
        default: return Tokens.dangerText
        }
    }
}
