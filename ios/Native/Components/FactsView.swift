import LongViewCore
import SwiftUI

/// Short labelled figures (components/facts.tsx; app/globals.css `.facts`, `.fact`, html[data-shell]; dump: `ul.facts > li.fact`).
///
/// | selector | value |
/// | ul.facts | two columns on a phone, gap 0.5rem; a figure on its own takes the row |
/// | li.fact | gap 0.15rem |
/// | span.fact-label | 0.82rem, `--muted`; its span.status-icon is inline, 1.1rem wide, centred, 700, ok `--ok-text`, watch `--warn-text`, alert `--danger-text`; the label wraps under the icon, from the fact's left |
/// | strong.fact-value | 1.06rem, 700, SF Rounded (ui-rounded); breaks only at its own spaces (`4 / 156`), never inside a figure |
/// | span.fact-note | 0.82rem, `--muted` |
///
/// A run that does not fit its column (`FitText`, D14) is scaled down just enough, never at the default size; each fact's column is half the card's (gap 0.5rem), or all of it for one.
struct FactsView: View {
    let facts: [Fact]
    @Rem private var rem
    @Environment(\.columnWidth) private var column

    var body: some View {
        LazyVGrid(columns: columns, alignment: .leading, spacing: rem * 0.5) {
            ForEach(Array(facts.enumerated()), id: \.offset) { _, fact in self.fact(fact) }
        }
    }

    private var columns: [GridItem] {
        if facts.count == 1 { return [GridItem(.flexible())] }
        return [GridItem(.flexible(), spacing: rem * 0.5, alignment: .topLeading), GridItem(.flexible(), alignment: .topLeading)]
    }

    /// The width of one fact's column, which a run is fitted to.
    private var factColumn: CGFloat { facts.count == 1 ? column : (column - rem * 0.5) / 2 }

    private func fact(_ fact: Fact) -> some View {
        VStack(alignment: .leading, spacing: rem * 0.15) {
            label(fact)
            run(fact.value, size: rem * 1.06, weight: .bold, rounded: true, color: Tokens.text)
            if let note = fact.note { run(note, size: rem * 0.82, weight: .regular, rounded: false, color: Tokens.muted) }
        }
        .environment(\.columnWidth, factColumn)
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
        .accessibilityLabel(fact.a11y)
    }

    /// The icon is inline: the label starts one icon's width in, wraps under the icon, and the icon is drawn over the indent on the first line.
    private func label(_ fact: Fact) -> some View {
        let hasIcon = fact.tone != "none" && !fact.icon.isEmpty
        let indent: Text = hasIcon ? Text("\u{2003}").font(.system(size: rem * 1.1)) : Text("")
        return (indent + zhText(Self.whole(fact.label), size: rem * 0.82)).lv(rem * 0.82).foregroundStyle(Tokens.muted.color)
            .overlay(alignment: .topLeading) {
                if hasIcon { zh(fact.icon).lv(rem * 0.82, weight: .bold).foregroundStyle(iconColor(fact.tone).color).frame(width: rem * 1.1) }
            }
    }

    /// A Latin run in a Chinese label (`95%`) is one unit on the page; SwiftUI breaks it between any two characters, so each is joined to the next (U+2060, no width, no break).
    private static func whole(_ text: String) -> String {
        var out = "", run = ""
        func close() {
            out += run.count > 1 ? run.map(String.init).joined(separator: "\u{2060}") : run
            run = ""
        }
        for character in text {
            if character == " " || character.unicodeScalars.contains(where: { $0.isChinese }) { close(); out.append(character) } else { run.append(character) }
        }
        close()
        return out
    }

    /// A figure or note, broken only where the page's line breaking may: at its spaces and between Chinese characters. Each word is an item of a wrapping row:
    /// a word that is one unbreakable run (a figure, a currency figure) is fitted whole (`FitText`: scaled just enough to fit, never at the default size); a word
    /// with Chinese in it wraps between its Chinese characters and keeps its Latin runs whole (U+2060).
    @ViewBuilder private func run(_ text: String, size: CGFloat, weight: Font.Weight, rounded: Bool, color: LVColor) -> some View {
        let space = LVFont.width(" ", size: size, weight: weight.uiFontWeight, rounded: rounded)
        FlowLayout(column: space, row: 0) {
            ForEach(Array(text.split(separator: " ").enumerated()), id: \.offset) { _, word in
                if word.unicodeScalars.contains(where: { $0.isChinese }) {
                    zh(Self.whole(String(word))).lv(size, weight: weight, rounded: rounded).foregroundStyle(color.color)
                } else {
                    FitText(text: String(word), size: size, weight: weight, rounded: rounded).foregroundStyle(color.color)
                }
            }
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
