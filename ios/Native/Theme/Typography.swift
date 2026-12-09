import SwiftUI
import UIKit

/// Type as the web page sets it inside the shell (docs/prd/12-native-app.md, gate F2): one rem is the
/// body text style's size (html[data-shell] { font: -apple-system-body }), 17 pt at the default text
/// size, scaled with Dynamic Type as WebKit scales it. Sizes are the page's, measured, in rem; every
/// digit is tabular (html[data-shell] body { font-variant-numeric: tabular-nums }); figures that the
/// page sets in ui-rounded use SF Rounded.
///
/// In a view: `@Rem private var rem`, then
/// `Text(x).lv(rem * 1.3, weight: .bold, rounded: true, lineHeight: 1.2)`.
extension View {
    /// The font, tracking and CSS line height of one run of text. `tracking` is CSS letter-spacing in em; `tabular` false gives proportional digits;
    /// `lineHeight` is the CSS unitless line height (the body's 1.35 when the page sets none). `cssWeight` is a weight between the named ones
    /// (650: the VaR figure, the coming-week dates), as UIFont.Weight;
    func lv(_ size: CGFloat, weight: Font.Weight = .regular, rounded: Bool = false, lineHeight: CGFloat = Tokens.bodyLineHeight, tracking: CGFloat = 0, tabular: Bool = true, cssWeight: CGFloat? = nil) -> some View {
        modifier(LVText(size: size, weight: cssWeight.map { UIFont.Weight($0) } ?? weight.uiFontWeight, rounded: rounded, lineHeight: lineHeight, tracking: tracking, tabular: tabular))
    }
}

/// The font of a run of text as the page draws it: the system font at the size, monospaced digits (`font-variant-numeric: tabular-nums`) and SF Rounded where asked.
///
/// The system font at 20 pt and up switches its Chinese to PingFang's *Display* cut, whose characters are 3.3 % narrower than the *Text* cut WebKit draws at every
/// size (觀察清單: 77.0 against the page's 79.5 at 20.06 pt). The width is given back as a kern on each Chinese character (`LVFont.attributed`, `cjkKern`): a font made at
/// 19.99 pt and scaled by a font matrix keeps the Text cut but its glyphs are cut off by the line's box, so the kern it is.
enum LVFont {
    static func ui(size: CGFloat, weight: UIFont.Weight, rounded: Bool = false, tabular: Bool = true) -> UIFont {
        var descriptor = UIFont.systemFont(ofSize: size, weight: weight).fontDescriptor
        if rounded, let design = descriptor.withDesign(.rounded) { descriptor = design }
        // Monospaced digits.
        if tabular { descriptor = descriptor.addingAttributes([.featureSettings: [[UIFontDescriptor.FeatureKey.type: 6, UIFontDescriptor.FeatureKey.selector: 0]]]) }
        return UIFont(descriptor: descriptor, size: size)
    }

    /// What one Chinese character is wider in the Text cut than in the cut the system font gives at `size` (0 below 20 pt, where it is the Text cut).
    /// Any kern, however small, also stops the system from compressing full-width punctuation (`）。` is two full advances on the page).
    static func cjkKern(size: CGFloat, weight: UIFont.Weight) -> CGFloat {
        guard size >= 20 else { return plainKern }
        let key = "\(size)/\(weight.rawValue)"
        if let known = kerns[key] { return known }
        func advance(_ pt: CGFloat) -> CGFloat { ("風" as NSString).size(withAttributes: [.font: UIFont.systemFont(ofSize: pt, weight: weight)]).width }
        let kern = max(plainKern, advance(textCap) * size / textCap - advance(size))
        kerns[key] = kern
        return kern
    }

    /// The kern of every character that is not Chinese: nothing seen, but a kern of any value switches off the punctuation compression for the run.
    static let plainKern: CGFloat = 0.0001

    /// A string as it is drawn: the zero-width spaces of `hanWrapped`, and each Chinese character's kern (`cjkKern`), every other character's `plainKern`.
    /// ZhLabel, `zhText` and InlineText draw it, and FitText measures it, so what is measured is what is drawn.
    static func attributed(_ text: String, size: CGFloat, weight: UIFont.Weight, trimDot: Bool = false) -> AttributedString {
        var all = AttributedString(text.hanWrapped)
        let chinese = cjkKern(size: size, weight: weight)
        var index = all.startIndex
        while index < all.endIndex {
            let next = all.index(afterCharacter: index)
            let isChinese = all.characters[index].unicodeScalars.first?.isChinese ?? false
            all[index..<next].kern = isChinese ? chinese : plainKern
            // The ⓘ is drawn in the font the page gets for it (InfoGlyph), not the fallback of Chinese text.
            if all.characters[index] == InfoGlyph.character { all[index..<next].font = InfoGlyph.font(size: size) }
            index = next
        }
        if trimDot { trimMiddleDots(&all, size: size, weight: weight) }
        return all
    }

    /// The middle dot (U+00B7) is not in the system font, so it is drawn by the CJK fallback, whose advance is 0.48 em; WebKit draws it with a little less on each
    /// side (measured on the poster's capsule: each gap 1.6-1.9 pt narrower at 16.15 pt). The space before it and the dot itself give the width back.
    /// Only where asked (`ZhLabel.trimmingDot`: the poster's capsule): the date line `· 週三` and the risk summary's `· 156 週中` matched untrimmed (the trim put the summary 3.3 pt short).
    /// shortcut: the 0.183 share is measured on the capsule (semibold, 16.15 pt, the dot between a figure and Chinese); upgrade if another run with a middle dot is found to differ.
    private static func trimMiddleDots(_ text: inout AttributedString, size: CGFloat, weight: UIFont.Weight) {
        let trim = width("\u{B7}", size: size, weight: weight, tabular: false) * 0.183
        var index = text.startIndex
        while index < text.endIndex {
            let next = text.index(afterCharacter: index)
            if text.characters[index] == "\u{B7}" {
                text[index..<next].kern = -trim
                if index > text.startIndex { let before = text.index(beforeCharacter: index); text[before..<index].kern = -trim }
            }
            index = next
        }
    }

    /// A Text that is exactly `width` wide and shows nothing: an em space (U+2003) in the system font is 0.972 em, not 1, so its size is set to give `width`.
    /// For an indent in the first line of a Text (the marker of a fold summary, the icon of a fact's label), over which the marker or icon is drawn.
    static func indent(_ width: CGFloat) -> Text {
        let probe = ("\u{2003}" as NSString).size(withAttributes: [.font: UIFont.systemFont(ofSize: 100)]).width / 100
        return Text("\u{2003}").font(.system(size: width / max(probe, 0.1)))
    }

    /// The width of `text` drawn with `attributed` in the font `ui` gives.
    static func width(_ text: String, size: CGFloat, weight: UIFont.Weight, rounded: Bool = false, tabular: Bool = true) -> CGFloat {
        let ns = NSMutableAttributedString(string: text.hanWrapped, attributes: [.font: ui(size: size, weight: weight, rounded: rounded, tabular: tabular), .kern: plainKern])
        let chinese = cjkKern(size: size, weight: weight)
        var at = 0
        for character in ns.string {
            let length = String(character).utf16.count
            if character.unicodeScalars.first?.isChinese ?? false { ns.addAttribute(.kern, value: chinese, range: NSRange(location: at, length: length)) }
            if character == InfoGlyph.character { ns.addAttribute(.font, value: InfoGlyph.uiFont(size: size), range: NSRange(location: at, length: length)) }
            at += length
        }
        return ns.size().width
    }

    /// Below this size the system font's Chinese is the Text cut.
    private static let textCap: CGFloat = 19.99
    private static var kerns: [String: CGFloat] = [:]
}

extension Unicode.Scalar {
    /// Chinese: the ideographs, the CJK and full-width punctuation around them, the ellipsis. The one definition of "Chinese" in the screens: line breaking,
    /// the kern, and a table cell's min-content.
    var isChinese: Bool { (0x2E80...0x9FFF).contains(value) || (0xF900...0xFAFF).contains(value) || (0xFF00...0xFFEF).contains(value) || value == 0x2026 }
}

/// A model string drawn as the page's line breaking and glyph widths have it (`hanWrapped`, `LVFont.attributed`). `zh(x).lv(...)` is the Text with the page's font;
/// where a Text is wanted to concatenate, `zhText(x, size:)`.
struct ZhLabel: View {
    let text: String
    var size: CGFloat = 0
    var weight: UIFont.Weight = .regular
    var trimDot = false

    var body: some View { Text(size > 0 ? LVFont.attributed(text, size: size, weight: weight, trimDot: trimDot) : AttributedString(text.hanWrapped)) }

    /// Draws a middle dot with the width WebKit gives it (the poster's capsule).
    func trimmingDot() -> ZhLabel { var copy = self; copy.trimDot = true; return copy }

    /// The same as `View.lv`, knowing its text.
    func lv(_ size: CGFloat, weight: Font.Weight = .regular, rounded: Bool = false, lineHeight: CGFloat = Tokens.bodyLineHeight, tracking: CGFloat = 0, tabular: Bool = true, cssWeight: CGFloat? = nil) -> some View {
        let ui = cssWeight.map { UIFont.Weight($0) } ?? weight.uiFontWeight
        var sized = self
        sized.size = size
        sized.weight = ui
        return sized.modifier(LVText(size: size, weight: ui, rounded: rounded, lineHeight: lineHeight, tracking: tracking, tabular: tabular))
    }
}

private struct LVText: ViewModifier {
    let size: CGFloat
    let weight: UIFont.Weight
    let rounded: Bool
    let lineHeight: CGFloat
    let tracking: CGFloat
    /// False for the few figures the page sets in proportional digits (`font-variant-numeric: normal`: the VaR figure).
    let tabular: Bool
    @Environment(\.displayScale) private var scale

    func body(content: Content) -> some View {
        let font = Font(LVFont.ui(size: size, weight: weight, rounded: rounded, tabular: tabular))
        let box = size * lineHeight
        // A kerning of any value switches off the system's automatic compression of full-width punctuation ("）。" is two full advances on the page);
        // 0.0001 pt is not seen.
        let styled = content.font(font).kerning(0.0001).tracking(size * tracking).lookFrame("text")
        // CSS gives every line a box of exactly line-height × size, the glyphs centred in it (half-leading), whatever font a character
        // falls back to; SwiftUI's own line is as tall as the tallest font in it (PingFang's CJK is taller than SF), so a Chinese line grew
        // a little each time and the error compounded down the page. An exact line height (iOS 26) fixes the box.
        if box >= Self.natural(size: size, weight: weight, rounded: rounded) {
            styled.lineHeight(.exact(points: onGrid(box)))
        } else {
            // A line height under the font's own (the VaR figure's 1.15) takes space away, as CSS's negative half-leading does: the exact
            // height put such a line's glyphs 2.6 pt low, so the box is made smaller around them instead (a line of digits only).
            let extra = box - Self.natural(size: size, weight: weight, rounded: rounded)
            styled.lineSpacing(extra).padding(.vertical, extra / 2)
        }
    }

    /// SwiftUI rounds a line's height UP to the device pixel (1/3 pt at 3x), WebKit keeps 1/64: 27.08 became 27.33, so every line of text
    /// was 0.17 pt too tall on average and a card about 1 pt (the drift that grew down the page). The nearest pixel instead (less a hair,
    /// so the round-up cannot go a pixel further) keeps each line within half a pixel, up or down, and the sum of many lines close.
    private func onGrid(_ box: CGFloat) -> CGFloat { (box * scale).rounded() / scale - 0.01 }

    /// The system font's own line height (ascender + descender), as WebKit lays it out.
    private static func natural(size: CGFloat, weight: UIFont.Weight, rounded: Bool) -> CGFloat {
        var font = UIFont.systemFont(ofSize: size, weight: weight)
        if rounded, let descriptor = font.fontDescriptor.withDesign(.rounded) { font = UIFont(descriptor: descriptor, size: size) }
        return font.lineHeight
    }
}

extension Font.Weight {
    var uiFontWeight: UIFont.Weight {
        switch self {
        case .ultraLight: return .ultraLight
        case .thin: return .thin
        case .light: return .light
        case .medium: return .medium
        case .semibold: return .semibold
        case .bold: return .bold
        case .heavy: return .heavy
        case .black: return .black
        default: return .regular
        }
    }
}

/// One rem: the body text style's point size at the Dynamic Type size the view is in (`UIFont.preferredFont(forTextStyle: .body).pointSize`,
/// 17 at the default size, 53 at the largest accessibility size: the page's `rootFontPx`). Updates with the size, as ScaledMetric does.
@propertyWrapper
struct Rem: DynamicProperty {
    @Environment(\.dynamicTypeSize) private var size

    var wrappedValue: CGFloat {
        UIFont.preferredFont(forTextStyle: .body, compatibleWith: UITraitCollection(preferredContentSizeCategory: category)).pointSize
    }

    private var category: UIContentSizeCategory {
        switch size {
        case .xSmall: return .extraSmall
        case .small: return .small
        case .medium: return .medium
        case .large: return .large
        case .xLarge: return .extraLarge
        case .xxLarge: return .extraExtraLarge
        case .xxxLarge: return .extraExtraExtraLarge
        case .accessibility1: return .accessibilityMedium
        case .accessibility2: return .accessibilityLarge
        case .accessibility3: return .accessibilityExtraLarge
        case .accessibility4: return .accessibilityExtraExtraLarge
        default: return .accessibilityExtraExtraExtraLarge
        }
    }
}

extension String {
    /// The same text with a zero-width space between the Han characters a line may be split at. WebKit breaks between any two Han
    /// characters; SwiftUI breaks Chinese by word (`…黃燈，|覆蓋` where the page breaks `…黃燈，覆蓋|`). Kinsoku holds: no break before a closing
    /// bracket or `。，、`, none after an opening bracket.
    var hanWrapped: String {
        let chars = Array(self)
        guard chars.count > 1 else { return self }
        var out = String(chars[0])
        for index in 1..<chars.count {
            if Self.breakable(chars[index - 1]), Self.breakable(chars[index]), !Self.closing.contains(chars[index]), !Self.opening.contains(chars[index - 1]) { out.append("\u{200B}") }
            out.append(chars[index])
        }
        return out
    }

    private static let closing: Set<Character> = ["）", "」", "』", "〉", "》", "】", "〕", "］", "｝", "，", "。", "、", "；", "：", "！", "？", "．", "・", "…", "”", "’"]
    private static let opening: Set<Character> = ["（", "「", "『", "〈", "《", "【", "〔", "［", "｛", "“", "‘"]

    private static func breakable(_ c: Character) -> Bool { c.unicodeScalars.first?.isChinese ?? false }

    /// A run CSS never breaks inside: no whitespace and no CJK (Latin, digits and symbols, the minus sign U+2212 of a negative figure included).
    var neverBreaks: Bool { !isEmpty && unicodeScalars.allSatisfy { !$0.properties.isWhitespace && !$0.isChinese } }
}

/// A Text of a model string whose line breaks are the page's (see `hanWrapped`).
func zh(_ text: String) -> ZhLabel { ZhLabel(text: text) }
/// A Text of a model string at the size and weight it will be drawn in (concatenated with others, or styled by a container).
func zhText(_ text: String, size: CGFloat, weight: Font.Weight = .regular) -> Text { Text(LVFont.attributed(text, size: size, weight: weight.uiFontWeight)) }
