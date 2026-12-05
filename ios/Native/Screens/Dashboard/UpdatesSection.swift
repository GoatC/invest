import LongViewCore
import SwiftUI

/// The monthly runs, in the week each updates only (app/page.tsx `MonteCarloUpdate`, `AttributionUpdate`): a card with its title and one line
/// ending in a link, the link underlined in the accent as the page's `a` in a sentence.
struct UpdatesSection: View {
    let updates: DashboardBody.Updates

    var body: some View {
        Group {
            if let card = updates.monteCarlo { UpdateView(card: card) }
            if let card = updates.attribution { UpdateView(card: card) }
        }
    }
}

private struct UpdateView: View {
    let card: UpdateCard
    @ScaledMetric(relativeTo: .body) private var rem = Tokens.rootFontPt

    var body: some View {
        Card(title: card.title, a11y: card.a11y) {
            InlineText(runs: [.init(text: card.text + " "), .init(text: card.link.label, href: card.link.href)], size: rem)
        }
    }
}
