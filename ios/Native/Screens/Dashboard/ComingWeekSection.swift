import LongViewCore
import SwiftUI

/// What falls in the coming seven days (app/page.tsx `ComingWeek`; globals.css `.coming-week`, html[data-shell]): the stations ahead on a line.
///
/// | selector | value |
/// | ul.compact-list | gap 0.35rem |
/// | li | padding 0.55rem 0 0.55rem 2rem; text 1rem, the date and time 650 |
/// | li::before | a 4 pt `--accent` bar at 0.6rem from the left, the li's full height (from the middle in the first, to the middle in the last) |
/// | li::after | a 1rem dot at 0.22rem from the left, centred, `--surface` inside a 4 pt `--accent` ring |
/// | p.muted.small | 0.88rem `--muted` (nothing scheduled; no deduction day set, with its link) |
///
struct ComingWeekSection: View {
    let card: WeekCard
    @EnvironmentObject private var context: NativeContext
    @Rem private var rem

    var body: some View {
        Card(title: card.title, a11y: card.a11y) {
            if let empty = card.empty {
                zh(empty).lv(rem.px).foregroundStyle(Tokens.muted.color)
            } else {
                VStack(alignment: .leading, spacing: rem * 0.35) {
                    ForEach(Array(card.events.enumerated()), id: \.element.key) { index, event in station(event, first: index == 0, last: index == card.events.count - 1) }
                }
            }
            if let dca = card.dca { deduction(dca) }
        }
    }

    private func station(_ event: WeekCard.Event, first: Bool, last: Bool) -> some View {
        // The date and time are one plain run (the page's, to its width) where it fits; where the column is narrower than it (AX5, D18) the time goes on a line of its own and the date breaks after
        // the year (`2026-`, `12-10`, `03:00`), each piece whole and scaled down just enough where it still does not fit (D14), never at the default size.
        let space = LVFont.width(" ", size: rem.px, weight: UIFont.Weight(0.35), tabular: true)
        return FlowLayout(column: rem * 0.26, row: 0, alignment: .firstTextBaseline) {
            ViewThatFits(in: .horizontal) {
                zh(event.when).lv(rem.px, cssWeight: 0.35).fixedSize()
                FlowLayout(column: space, row: 0, alignment: .firstTextBaseline) {
                    ForEach(Array(event.when.split(separator: " ", omittingEmptySubsequences: true).enumerated()), id: \.offset) { _, word in
                        FlowLayout(column: 0, row: 0, alignment: .firstTextBaseline) {
                            ForEach(Array(Self.afterYear(String(word)).enumerated()), id: \.offset) { _, piece in
                                FitText(text: piece, size: rem.px, inset: rem * 2, cssWeight: 0.35)
                            }
                        }
                    }
                }
            }
            zh(event.text).lv(rem.px)
        }
        .foregroundStyle(Tokens.text.color)
            .padding(.vertical, rem * 0.55).padding(.leading, rem * 2)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background { Stop(first: first, last: last) }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(event.a11y)
    }

    /// A date `2026-12-10` as `2026-` and `12-10`; any other word whole.
    private static func afterYear(_ word: String) -> [String] {
        guard word.count == 10, let dash = word.firstIndex(of: "-"), word.distance(from: word.startIndex, to: dash) == 4 else { return [word] }
        let cut = word.index(after: dash)
        return [String(word[..<cut]), String(word[cut...])]
    }

    private func deduction(_ dca: WeekCard.Dca) -> some View {
        let runs = [InlineText.Run(text: dca.text + " "), InlineText.Run(text: dca.link.label, href: dca.link.href, a11y: dca.link.a11y)]
        return InlineText(runs: runs, size: rem.px * 0.88, color: Tokens.muted)
    }
}

/// The line and the dot of one station.
private struct Stop: View {
    let first: Bool
    let last: Bool
    @Rem private var rem

    var body: some View {
        GeometryReader { box in
            let height = box.size.height
            let from = first ? height / 2 : 0, to = last ? height / 2 : height
            Rectangle().fill(Tokens.accent.color).frame(width: 4, height: max(0, to - from)).offset(x: rem * 0.6, y: from)
            ZStack {
                Circle().fill(Tokens.accent.color)
                Circle().fill(Tokens.surface.color).padding(4)
            }
            .frame(width: rem.px, height: rem.px).offset(x: rem * 0.22, y: height / 2 - rem.px / 2)
        }
        .accessibilityHidden(true)
    }
}
