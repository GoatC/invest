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
/// shortcut: the date and time are drawn in 650 weight as semibold (SwiftUI has no 650); upgrade with a variable-weight font.
struct ComingWeekSection: View {
    let card: WeekCard
    @EnvironmentObject private var context: NativeContext
    @Rem private var rem

    var body: some View {
        Card(title: card.title, a11y: card.a11y) {
            if let empty = card.empty {
                Text(empty).lv(rem).foregroundStyle(Tokens.muted.color)
            } else {
                VStack(alignment: .leading, spacing: rem * 0.35) {
                    ForEach(Array(card.events.enumerated()), id: \.element.key) { index, event in station(event, first: index == 0, last: index == card.events.count - 1) }
                }
            }
            if let dca = card.dca { deduction(dca) }
        }
    }

    private func station(_ event: WeekCard.Event, first: Bool, last: Bool) -> some View {
        StationLine(event: event)
            .padding(.vertical, rem * 0.55).padding(.leading, rem * 2)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background { Stop(first: first, last: last) }
            .accessibilityLabel(event.a11y)
    }

    private func deduction(_ dca: WeekCard.Dca) -> some View {
        let runs = [InlineText.Run(text: dca.text + " "), InlineText.Run(text: dca.link.label, href: dca.link.href)]
        return InlineText(runs: runs, size: rem * 0.88, color: Tokens.muted)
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
            .frame(width: rem, height: rem).offset(x: rem * 0.22, y: height / 2 - rem / 2)
        }
        .accessibilityHidden(true)
    }
}

/// One station's line: the date and time are `span.nowrap` (white-space: nowrap), so when the column is narrower than they are (the largest text
/// sizes) they take a line to themselves, running past the edge, and the text wraps under them; otherwise the two run on as one paragraph.
private struct StationLine: View {
    let event: WeekCard.Event
    @State private var whenWidth: CGFloat = 0
    @State private var room: CGFloat = .infinity
    @Rem private var rem

    var body: some View {
        Group {
            if whenWidth > room {
                VStack(alignment: .leading, spacing: 0) {
                    // Past the edge: a frame of no width, so the line takes none of the card's.
                    Text(event.when).lv(rem, weight: .semibold).fixedSize(horizontal: true, vertical: false).frame(width: 0, alignment: .leading)
                    Text(event.text).lv(rem)
                }
            } else {
                (Text(event.when).fontWeight(.semibold) + Text(" ") + Text(event.text)).lv(rem)
            }
        }
        .foregroundStyle(Tokens.text.color)
        .frame(maxWidth: .infinity, alignment: .leading)
        .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { room = $0 }
        .background(alignment: .leading) {
            Text(event.when).lv(rem, weight: .semibold).fixedSize().hidden().accessibilityHidden(true)
                .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { whenWidth = $0 }
        }
    }
}
