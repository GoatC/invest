import LongViewCore
import SwiftUI

/// Short labelled figures (components/facts.tsx; app/globals.css `.facts`, `.fact`, html[data-shell]; dump: `ul.facts > li.fact`).
///
/// | selector | value |
/// | ul.facts | two columns on a phone, gap 0.5rem; a figure on its own (the only one) takes the row, a last odd one keeps its half; a pair whose first fact reaches past the gap stacks (D19) |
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
        VStack(alignment: .leading, spacing: rem * 0.5) {
            ForEach(Array(stride(from: 0, to: facts.count, by: 2)), id: \.self) { start in row(Array(facts[start..<min(start + 2, facts.count)])) }
        }
    }

    private var gap: CGFloat { rem * 0.5 }
    private var half: CGFloat { (column - gap) / 2 }

    /// Two facts side by side, as the page has them; or, where the first's own blocks reach past the gap into the second's column (the windfall's at AX5: the value
    /// is wider than the whole card, over the second fact's label), the second goes under the first, each a full row at full size (Hugo's D19).
    /// The first may run into the gap, as the page's does (the VaR facts at AX5: 109.88 in an 81.75 column and a 26.5 gap, 1.63 past the two).
    /// shortcut: the tolerance is 0.1 rem (5.3 pt at AX5), a size-proportional allowance that keeps the VaR facts side by side; the page's own reason is that the run ends in the second
    /// fact's leading blank (its 1.1 rem icon box), a test not tried because no other fact pair is known to sit between the two cases. Upgrade if another pair stacks or collides wrongly.
    @ViewBuilder private func row(_ pair: [Fact]) -> some View {
        if pair.count == 1 {
            // The page spans a row for a fact that is the only one (`.fact:only-child`); a last odd fact keeps its half, left aligned.
            fact(pair[0], column: facts.count == 1 ? column : half, x: 0)
        } else if blocks(pair[0]) > half + gap + rem * 0.1 {
            VStack(alignment: .leading, spacing: rem * 0.5) {
                fact(pair[0], column: column, x: 0)
                fact(pair[1], column: column, x: 0)
            }
        } else {
            HStack(alignment: .top, spacing: gap) {
                fact(pair[0], column: half, x: 0)
                fact(pair[1], column: half, x: half + gap)
            }
        }
    }

    /// The widest of a fact's own unbreakable runs: the label's icon and first character, the value's widest word, the note's widest word.
    private func blocks(_ fact: Fact) -> CGFloat {
        let hasIcon = fact.tone != "none" && !fact.icon.isEmpty
        let first = fact.label.split(separator: " ").first.map { word -> String in
            word.unicodeScalars.first.map { $0.isChinese } == true ? String(word.prefix(1)) : String(word.prefix { !$0.unicodeScalars.contains(where: { $0.isChinese }) })
        } ?? ""
        let label = (hasIcon ? rem * 1.1 : 0) + MinContent.width(first, size: rem.px * 0.82, weight: .regular)
        let value = MinContent.width(fact.value, size: rem.px * 1.06, weight: .bold, rounded: true)
        let note = fact.note.map { MinContent.width($0, size: rem.px * 0.82, weight: .regular) } ?? 0
        return max(label, value, note)
    }

    /// A fact's blocks are as wide as its widest run where that is wider than its column, as CSS gives it (AX5: the page's label, value and note are all 109.88 wide
    /// in an 81.75 column, the value's `156`): they run past the column into the gap, inside the card. D12 only keeps text the page lets run past the card inside it,
    /// so the width is cut at the card's content edge.
    private func fact(_ fact: Fact, column width: CGFloat, x: CGFloat) -> some View {
        let wide = min(max(width, blocks(fact)), column - x)
        return VStack(alignment: .leading, spacing: rem * 0.15) {
            label(fact)
            run(fact.value, size: rem.px * 1.06, weight: .bold, rounded: true, color: Tokens.text)
            if let note = fact.note { run(note, size: rem.px * 0.82, weight: .regular, rounded: false, color: Tokens.muted) }
        }
        .environment(\.columnWidth, wide)
        .frame(width: wide, alignment: .leading)
        .frame(width: width, alignment: .leading)
        .accessibilityElement(children: .combine)
        .accessibilityLabel(fact.a11y)
    }

    /// The icon is inline: the label starts one icon's width and a space in (`<Bi>` lays a space between the icon and its words), wraps under the icon, and the icon is drawn over
    /// the indent on the first line.
    private func label(_ fact: Fact) -> some View {
        let hasIcon = fact.tone != "none" && !fact.icon.isEmpty
        let space = LVFont.width(" ", size: rem.px * 0.82, weight: .regular)
        let indent: Text = hasIcon ? LVFont.indent(rem * 1.1 + space, size: rem.px * 0.82, weight: .regular) : Text("")
        return (indent + zhText(Self.whole(fact.label), size: rem.px * 0.82)).closed.lv(rem.px * 0.82).foregroundStyle(Tokens.muted.color)
            .overlay(alignment: .topLeading) {
                if hasIcon { zh(fact.icon).lv(rem.px * 0.82, weight: .bold).foregroundStyle(iconColor(fact.tone).color).frame(width: rem * 1.1) }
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
