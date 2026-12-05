import SwiftUI

/// The ⓘ beside a card's title (components/info.tsx; app/globals.css `.card > h2:first-child ~ details.info.how > summary`):
/// opens the shell's own ⓘ sheet with `text` (`context.info`).
///
/// | selector | value |
/// | summary | 44 × 44 pt (--tap-min), the glyph centred |
/// | glyph | 1.1rem, regular, `--muted` |
///
/// Where it sits is the card's business (Card: 0.5rem from the card's top and right).
struct InfoButton: View {
    let text: String
    let a11y: String
    /// The glyph: text in the page's markup (components/info.tsx), so the model's.
    let mark: String
    @EnvironmentObject private var context: NativeContext
    @ScaledMetric(relativeTo: .body) private var rem = Tokens.rootFontPt

    var body: some View {
        Button { context.info(text) } label: {
            Text(mark).lv(rem * 1.1).foregroundStyle(Tokens.muted.color)
                .frame(width: Tokens.tapMin, height: Tokens.tapMin)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(a11y)
    }
}
