import LongViewCore
import SwiftUI

/// A section the page could not read (app/page.tsx `Unavailable`: `p.banner.info` inside a card, "a quiet line, not a tinted box").
///
/// | selector | value |
/// | `.card .banner.info` | 1rem, `--muted`, no background, padding 0.6rem 0 |
struct UnavailableLine: View {
    let unavailable: Unavailable
    @Rem private var rem

    var body: some View {
        zh(unavailable.text).lv(rem.px).foregroundStyle(Tokens.muted.color)
            .padding(.vertical, rem * 0.6)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityLabel(unavailable.a11y)
    }
}
