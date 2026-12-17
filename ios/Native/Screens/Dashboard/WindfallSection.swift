import LongViewCore
import SwiftUI

/// The windfall (app/page.tsx `Windfall`; globals.css `.meter`): what is invested, what still waits as cash and where the tranche plan stands.
///
/// | selector | value |
/// | div.meter | 10 pt tall, radius 5, `--border`; its fill `--chart-1`, the deployed share of the width |
/// | ul.facts | as FactsView |
/// | p.small | the plan in one line, 0.88rem |
/// | p.small (no plan) | the same, `--muted` (the model's `muted`); with a plan the colour is the body's `--text` |
struct WindfallSection: View {
    let card: WindfallCard
    @Rem private var rem

    var body: some View {
        Card(title: card.title, link: card.link, a11y: card.a11y) {
            if let empty = card.empty { zh(empty).lv(rem.px).foregroundStyle(Tokens.muted.color) }
            if let meter = card.meter { self.meter(meter) }
            if !card.facts.isEmpty { FactsView(facts: card.facts) }
            plan
        }
    }

    private func meter(_ meter: WindfallCard.Meter) -> some View {
        GeometryReader { box in
            ZStack(alignment: .leading) {
                RoundedRectangle(cornerRadius: Tokens.meterRadius).fill(Tokens.border.color)
                RoundedRectangle(cornerRadius: Tokens.meterRadius).fill(Tokens.chart1.color).frame(width: box.size.width * min(1, max(0, meter.fraction)))
            }
        }
        .frame(height: 10)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(meter.a11y)
    }

    @ViewBuilder private var plan: some View {
        switch card.plan {
        case .unavailable(let unavailable): UnavailableLine(unavailable: unavailable)
        case .shown(let say): zh(say.text).lv(rem.px * 0.88).foregroundStyle((say.muted ? Tokens.muted : Tokens.text).color).accessibilityLabel(say.a11y)
        }
    }
}
