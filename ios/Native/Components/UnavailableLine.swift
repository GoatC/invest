import LongViewCore
import SwiftUI

/// A section the page could not read (app/page.tsx `Unavailable`: `p.banner.info` inside a card, "a quiet line, not a tinted box").
///
/// | selector | value |
/// | `.card .banner.info` | 1rem, `--muted`, no background, padding 0.6rem 0 |
struct UnavailableLine: View {
    let unavailable: Unavailable
    @ScaledMetric(relativeTo: .body) private var rem = Tokens.rootFontPt

    var body: some View {
        Text(unavailable.text).lv(rem).foregroundStyle(Tokens.muted.color)
            .padding(.vertical, rem * 0.6)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityLabel(unavailable.a11y)
    }
}
