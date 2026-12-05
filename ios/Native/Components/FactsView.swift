import LongViewCore
import SwiftUI

/// Short labelled figures (components/facts.tsx; app/globals.css `.facts`, `.fact`, html[data-shell]; dump: `ul.facts > li.fact`).
///
/// | selector | value |
/// | ul.facts | two columns on a phone, gap 0.5rem; a figure on its own takes the row |
/// | li.fact | gap 0.15rem |
/// | span.fact-label | 0.82rem, `--muted`; its span.status-icon 1.1rem wide, 700, ok `--ok-text`, watch `--warn-text`, alert `--danger-text` |
/// | strong.fact-value | 1.06rem, 700, SF Rounded (ui-rounded) |
/// | span.fact-note | 0.82rem, `--muted` |
struct FactsView: View {
    let facts: [Fact]
    @Rem private var rem

    var body: some View {
        LazyVGrid(columns: columns, alignment: .leading, spacing: rem * 0.5) {
            ForEach(Array(facts.enumerated()), id: \.offset) { _, fact in self.fact(fact) }
        }
    }

    private var columns: [GridItem] {
        if facts.count == 1 { return [GridItem(.flexible())] }
        return [GridItem(.flexible(), spacing: rem * 0.5, alignment: .topLeading), GridItem(.flexible(), alignment: .topLeading)]
    }

    private func fact(_ fact: Fact) -> some View {
        VStack(alignment: .leading, spacing: rem * 0.15) {
            label(fact)
            Text(fact.value).lv(rem * 1.06, weight: .bold, rounded: true).foregroundStyle(Tokens.text.color).fixedSize(horizontal: fact.value.neverBreaks, vertical: false)
            if let note = fact.note { Text(note).lv(rem * 0.82).foregroundStyle(Tokens.muted.color) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
        .accessibilityLabel(fact.a11y)
    }

    private func label(_ fact: Fact) -> some View {
        HStack(spacing: 0) {
            if fact.tone != "none", !fact.icon.isEmpty {
                Text(fact.icon).lv(rem * 0.82, weight: .bold).foregroundStyle(iconColor(fact.tone).color).frame(width: rem * 1.1)
            }
            Text(fact.label).lv(rem * 0.82).foregroundStyle(Tokens.muted.color)
        }
    }

    private func iconColor(_ tone: String) -> LVColor {
        switch tone {
        case "ok": return Tokens.okText
        case "watch": return Tokens.warnText
        default: return Tokens.dangerText
        }
    }
}
