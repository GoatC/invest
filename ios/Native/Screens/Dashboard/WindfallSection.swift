import LongViewCore
import SwiftUI

/// The windfall (app/page.tsx `Windfall`; globals.css `.meter`): what is invested, what still waits as cash and where the tranche plan stands.
///
/// | selector | value |
/// | div.meter | 10 pt tall, radius 5, `--border`; its fill `--chart-1`, the deployed share of the width |
/// | ul.facts | as FactsView |
/// | p.small | the plan in one line, 0.88rem |
///
/// shortcut: the plan line is `--muted` always; the page's is plain when a plan exists and muted when none does, and the model does not say which;
/// add a flag to `windfall.plan` when the difference shows.
struct WindfallSection: View {
    let card: WindfallCard
    @ScaledMetric(relativeTo: .body) private var rem = Tokens.rootFontPt

    var body: some View {
        Card(title: card.title, link: card.link, a11y: card.a11y) {
            if let empty = card.empty { Text(empty).lv(rem).foregroundStyle(Tokens.muted.color) }
            if let meter = card.meter { self.meter(meter) }
            if !card.facts.isEmpty { FactsView(facts: card.facts) }
            plan
        }
    }

    private func meter(_ meter: WindfallCard.Meter) -> some View {
        GeometryReader { box in
            ZStack(alignment: .leading) {
                RoundedRectangle(cornerRadius: 5).fill(Tokens.border.color)
                RoundedRectangle(cornerRadius: 5).fill(Tokens.chart1.color).frame(width: box.size.width * min(1, max(0, meter.fraction)))
            }
        }
        .frame(height: 10)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(meter.a11y)
    }

    @ViewBuilder private var plan: some View {
        switch card.plan {
        case .unavailable(let unavailable): UnavailableLine(unavailable: unavailable)
        case .shown(let say): Text(say.text).lv(rem * 0.88).foregroundStyle(Tokens.muted.color).accessibilityLabel(say.a11y)
        }
    }
}
