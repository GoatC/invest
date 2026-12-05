import LongViewCore
import SwiftUI

/// The data-problem tile (components/data-problem.tsx: a card holding `p.banner.danger` and a `p.muted` hint).
///
/// | selector | value |
/// | section.card | as Card: padding 0.9rem 1rem, radius 22, `--surface` |
/// | p.banner.danger | 1rem, `--danger-text` on `--danger-bg`, radius 8, padding 0.6rem 0.8rem |
/// | p.muted | 1rem, `--muted`, below the banner |
///
/// shortcut: the page's data problem is not in the measured dashboard dump (the page was healthy), so the gap between the banner and
/// the hint is the browser's default paragraph margin (1rem); measure with a failing read when one is at hand.
struct ProblemTile: View {
    let problem: Problem
    @ScaledMetric(relativeTo: .body) private var rem = Tokens.rootFontPt

    var body: some View {
        VStack(alignment: .leading, spacing: rem) {
            Text(problem.text).lv(rem).foregroundStyle(Tokens.dangerText.color)
                .padding(.horizontal, rem * 0.8).padding(.vertical, rem * 0.6)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Tokens.dangerBg.color, in: RoundedRectangle(cornerRadius: 8))
                .accessibilityLabel(problem.a11y)
            Text(problem.hint.text).lv(rem).foregroundStyle(Tokens.muted.color)
                .accessibilityLabel(problem.hint.a11y)
        }
        .padding(.horizontal, rem).padding(.vertical, rem * 0.9)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Tokens.surface.color, in: RoundedRectangle(cornerRadius: Tokens.radiusLg, style: .continuous))
    }
}
