import SwiftUI
import UIKit

/// Type as the web page sets it inside the shell (docs/prd/12-native-app.md, gate F2): one rem is the
/// body text style's size (html[data-shell] { font: -apple-system-body }), 17 pt at the default text
/// size, scaled with Dynamic Type as WebKit scales it. Sizes are the page's, measured, in rem; every
/// digit is tabular (html[data-shell] body { font-variant-numeric: tabular-nums }); figures that the
/// page sets in ui-rounded use SF Rounded.
///
/// In a view: `@Rem private var rem`, then
/// `Text(x).lv(rem.px * 1.3, weight: .bold, rounded: true, lineHeight: 1.2)`.
extension View {
    /// The font, tracking and CSS line height of one run of text. `tracking` is CSS letter-spacing in em; `tabular` false gives proportional digits;
    /// `lineHeight` is the CSS unitless line height (the body's 1.35 when the page sets none), `lineLength` one the page gives as a length (`1.1rem`: `rem * 1.1`). `cssWeight` is a weight between the named ones
    /// (650: the VaR figure, the coming-week dates), as UIFont.Weight;
    func lv(_ size: CGFloat, weight: Font.Weight = .regular, rounded: Bool = false, lineHeight: CGFloat = Tokens.bodyLineHeight, lineLength: CGFloat? = nil, tracking: CGFloat = 0, tabular: Bool = true, cssWeight: CGFloat? = nil) -> some View {
        modifier(LVText(size: size, weight: cssWeight.map { UIFont.Weight($0) } ?? weight.uiFontWeight, rounded: rounded, lineHeight: lineHeight, lineLength: lineLength, tracking: tracking, tabular: tabular))
    }
}

/// The font of a run of text as the page draws it: the system font at the size, monospaced digits (`font-variant-numeric: tabular-nums`) and SF Rounded where asked.
///
/// The system font at 20 pt and up switches its Chinese to PingFang's *Display* cut (`.PingFangUIDisplayTC`: at 20.06 pt the advance of 風 is 19.19 and its ink 16.78
/// tall), where WebKit draws the *Text* cut at every size (`.PingFangUITextTC`: 19.87 and 17.33; 觀察清單 is 79.5 on the page). Each Chinese character at `displayCut` and
/// up therefore gets the Text cut as its own font (`chineseFont`), so its advance and its ink are the page's.
enum LVFont {
    static func ui(size: CGFloat, weight: UIFont.Weight, rounded: Bool = false, tabular: Bool = true) -> UIFont {
        var descriptor = UIFont.systemFont(ofSize: size, weight: weight).fontDescriptor
        if rounded, let design = descriptor.withDesign(.rounded) { descriptor = design }
        // Monospaced digits.
        if tabular { descriptor = descriptor.addingAttributes([.featureSettings: [[UIFontDescriptor.FeatureKey.type: 6, UIFontDescriptor.FeatureKey.selector: 0]]]) }
        return UIFont(descriptor: descriptor, size: size)
    }

    /// The Text cut of the system font's Chinese at `size` and `weight`, for a size from `displayCut` up (below it, the system font's own Chinese is the Text cut: nil).
    /// The cut is what the system font gives a Chinese character at `textCap`; its face is made again at `size` (`CTFontCreateWithGraphicsFont` keeps the face: a font
    /// made from the system font's descriptor at 20 pt would be the Display cut again). The CTFont is a UIFont (toll-free).
    static func chineseFont(size: CGFloat, weight: UIFont.Weight) -> UIFont? {
        guard size >= displayCut else { return nil }
        let key = "\(size)/\(weight.rawValue)"
        if let known = chineseFonts[key] { return known }
        let cascaded = NSAttributedString(string: "風", attributes: [.font: UIFont.systemFont(ofSize: textCap, weight: weight)])
        guard let run = (CTLineGetGlyphRuns(CTLineCreateWithAttributedString(cascaded)) as? [CTRun])?.first,
              let ct = (CTRunGetAttributes(run) as? [CFString: Any])?[kCTFontAttributeName] else { return nil }
        let font = unsafeBitCast(CTFontCreateWithGraphicsFont(CTFontCopyGraphicsFont(ct as! CTFont, nil), size, nil, nil), to: UIFont.self)
        chineseFonts[key] = font
        return font
    }

    /// The kern of every character: nothing seen, but a kern of any value switches off the system's compression of full-width punctuation for the run (`）。` is two
    /// full advances on the page).
    static let plainKern: CGFloat = 0.0001

    /// A string as it is drawn: the zero-width spaces of `hanWrapped`, each Chinese character in its own font (`chineseFont`), every character's `plainKern`.
    /// ZhLabel, `zhText` and InlineText draw it, and FitText measures it, so what is measured is what is drawn.
    /// `after` is the last character of the run before this one, where this is a run of a longer line (`hanWrapped(after:)`).
    static func attributed(_ text: String, size: CGFloat, weight: UIFont.Weight, trimDot: Bool = false, after: Character? = nil) -> AttributedString {
        var all = AttributedString(text.hanWrapped(after: after))
        let chinese = chineseFont(size: size, weight: weight).map { Font($0) }
        var index = all.startIndex
        while index < all.endIndex {
            let next = all.index(afterCharacter: index)
            all[index..<next].kern = plainKern
            if let chinese, all.characters[index].unicodeScalars.first?.isChinese ?? false { all[index..<next].font = chinese }
            // The ⓘ is drawn in the font the page gets for it (InfoGlyph), not the fallback of Chinese text.
            if all.characters[index] == InfoGlyph.character { all[index..<next].font = InfoGlyph.font(size: size) }
            index = next
        }
        // The page's middle dot (measured, advance in em): from `displayCut` the semibold's is 0.2 (details summary at AX5 and the capsule, 53 and 50 pt) and the regular's
        // 0.404 (the poster's date line, 45 pt); below it, only the capsule's (opt-in) is narrower, by 18.3 % of the fallback's on each side.
        if size >= displayCut { trimMiddleDots(&all, size: size, weight: weight, advance: (weight.rawValue >= UIFont.Weight.medium.rawValue ? 0.2 : 0.404) * size) }
        else if trimDot { trimMiddleDots(&all, size: size, weight: weight, advance: width("\u{B7}", size: size, weight: weight, tabular: false) * (1 - 2 * 0.183)) }
        return all
    }

    /// The middle dot (U+00B7) is not in the system font, so it is drawn by the CJK fallback, whose advance is 0.47 em; the page draws it narrower. The dot and the space
    /// before it give back what the fallback's advance is wider than `advance` (the page's, per the cases in `attributed`), half on each side.
    /// shortcut: the page's advances are measured at the sizes above (16, 45, 50, 53 pt); upgrade if another run with a middle dot is found to differ.
    private static func trimMiddleDots(_ text: inout AttributedString, size: CGFloat, weight: UIFont.Weight, advance: CGFloat) {
        let trim = max(0, width("\u{B7}", size: size, weight: weight, tabular: false) - advance) / 2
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

    /// WebKit fills a line as far as it goes; SwiftUI's Text moves a word down to avoid a last line of one word (`…覆|蓋 88%` for the page's `…覆蓋|88%`). A zero-width
    /// break after a whole text gives it a last "word" of its own, and the fill is the page's (measured: no width, no height). Only at the end of the whole text
    /// a Text draws: where pieces are concatenated, `Text.closed` goes on the result, so the seams are the page's.
    static func closed(_ text: AttributedString) -> AttributedString { text + AttributedString("\u{200B}") }

    /// The width of `text` drawn with `attributed` in the font `ui` gives.
    static func width(_ text: String, size: CGFloat, weight: UIFont.Weight, rounded: Bool = false, tabular: Bool = true) -> CGFloat {
        let ns = NSMutableAttributedString(string: text.hanWrapped, attributes: [.font: ui(size: size, weight: weight, rounded: rounded, tabular: tabular), .kern: plainKern])
        let chinese = chineseFont(size: size, weight: weight)
        var at = 0
        for character in ns.string {
            let length = String(character).utf16.count
            if let chinese, character.unicodeScalars.first?.isChinese ?? false { ns.addAttribute(.font, value: chinese, range: NSRange(location: at, length: length)) }
            if character == InfoGlyph.character { ns.addAttribute(.font, value: InfoGlyph.uiFont(size: size), range: NSRange(location: at, length: length)) }
            at += length
        }
        return ns.size().width
    }

    /// WebKit lays an SVG text (ECharts' charts) out at the font size times the device scale, then divides by the scale: at 3x a 11 pt label is shaped as a 33 pt font,
    /// the system font's Display cut, whose Latin advances are tighter (`0%` 15.80 against 17.24; the page's dump 15.81). What a non-Chinese character is wider in the
    /// Text cut at `size` than in that: its advance at `size` less its advance at `size * scale`, divided by `scale`. The Chinese keeps its own advances.
    static func chartKern(_ character: Character, size: CGFloat, weight: UIFont.Weight, scale: CGFloat) -> CGFloat {
        if character.unicodeScalars.first?.isChinese ?? false { return 0 }
        func advance(_ pt: CGFloat) -> CGFloat { (String(character) as NSString).size(withAttributes: [.font: ui(size: pt, weight: weight)]).width }
        let plain = advance(size)
        return plain == 0 ? 0 : advance(size * scale) / scale - plain
    }

    /// `attributed` for a chart's text: each non-Chinese character kerned to its advance in the page's SVG text (`chartKern`).
    static func chartAttributed(_ text: String, size: CGFloat, weight: UIFont.Weight, scale: CGFloat) -> AttributedString {
        var all = attributed(text, size: size, weight: weight)
        var index = all.startIndex
        while index < all.endIndex {
            let next = all.index(afterCharacter: index)
            all[index..<next].kern = (all[index..<next].kern ?? 0) + chartKern(all.characters[index], size: size, weight: weight, scale: scale)
            index = next
        }
        return all
    }

    /// The width of `text` as `chartAttributed` draws it.
    static func chartWidth(_ text: String, size: CGFloat, weight: UIFont.Weight, scale: CGFloat) -> CGFloat {
        width(text, size: size, weight: weight) + text.reduce(0) { $0 + chartKern($1, size: size, weight: weight, scale: scale) }
    }

    /// A run of exactly `width` pt that draws nothing, in a line set at `size` and `weight`: a no-break space with the kern that makes up the difference (an em space is 0.9746 em
    /// below the Display cut, not 1; a zero-width joiner loses its kern), then a zero-width space: the page's marker or icon is an inline box, and a word that does not
    /// fit beside it may go down whole, leaving the box alone on the line.
    static func indent(_ width: CGFloat, size: CGFloat, weight: UIFont.Weight) -> Text {
        var run = AttributedString("\u{00A0}")
        run.kern = width - Self.width("\u{00A0}", size: size, weight: weight, tabular: false)
        return Text(run + AttributedString("\u{200B}"))
    }

    /// A length as WebKit's layout has it (`LayoutUnit`): truncated toward zero to 1/64 pt (15.3 is 15.296875), with an epsilon for float noise.
    static func layoutUnit(_ length: CGFloat) -> CGFloat {
        let units = length * 64
        return (units + (units < 0 ? -1e-6 : 1e-6)).rounded(.towardZero) / 64
    }

    /// A line's box for a unitless CSS line height: WebKit floors the font size to 1/64 first and then the product, `floor64(floor64(size) x lineHeight)` (a 13.6 pt line at 1.35 is
    /// 18.34375, not the 18.35 of the unfloored size: measured on the page, 1174 / 64 against 1175 / 64). A line height given as a length (`1.1rem`) is its own, `layoutUnit(length)`
    /// (`RemLength` already is one), and is not tied to the font size: the `lineLength` of `lv`.
    static func lineBox(size: CGFloat, lineHeight: CGFloat) -> CGFloat { layoutUnit(layoutUnit(size) * lineHeight) }

    /// Where WebKit puts the first baseline in a line box of `box` (checked against the page's own, measured with a marker on the baseline: it matches in every line of the
    /// dashboard): the half-leading around the primary font's ascent and descent, each rounded up (the content area of the page's inline box: 22 pt at 17 pt, 25 at 20.06). The
    /// primary font's metrics are the right ones for a Chinese character too: WebKit sets a fallback font's glyphs on the primary font's baseline, and the line box is the
    /// primary font's (the system font here, PingFang being only the fallback), so there is no second set of metrics to take. `BaselineAt` puts SwiftUI's baseline there.
    static func firstBaseline(box: CGFloat, size: CGFloat, weight: UIFont.Weight, rounded: Bool) -> CGFloat {
        var font = UIFont.systemFont(ofSize: size, weight: weight)
        if rounded, let descriptor = font.fontDescriptor.withDesign(.rounded) { font = UIFont(descriptor: descriptor, size: size) }
        let ascent = font.ascender.rounded(.up), descent = (-font.descender).rounded(.up)
        return (box - (ascent + descent)) / 2 + ascent
    }

    /// From this size the system font draws Chinese in PingFang's Display cut; below it the Text cut.
    static let displayCut: CGFloat = 20

    /// Below this size the system font's Chinese is the Text cut.
    private static let textCap: CGFloat = 19.99
    private static var chineseFonts: [String: UIFont] = [:]
}

/// A model string drawn as the page's line breaking and glyph widths have it (`hanWrapped`, `LVFont.attributed`). `zh(x).lv(...)` is the Text with the page's font;
/// where a Text is wanted to concatenate, `zhText(x, size:)`.
struct ZhLabel: View {
    let text: String
    var size: CGFloat = 0
    var weight: UIFont.Weight = .regular
    var trimDot = false
    var underline = false
    @Environment(\.displayScale) private var scale

    // The name VoiceOver reads is the plain text: the break characters are not in it.
    @ViewBuilder var body: some View {
        let drawn = Text(LVFont.closed(size > 0 ? LVFont.attributed(text, size: size, weight: weight, trimDot: trimDot) : AttributedString(text.hanWrapped)))
        if underline { drawn.customAttribute(WebUnderlineRun()).textRenderer(WebUnderline(size: size, color: Tokens.accent.color, scale: scale)).accessibilityLabel(text) }
        else { drawn.accessibilityLabel(text) }
    }

    /// Underlined as the page underlines a link (`WebUnderline`), in the accent.
    func underlined() -> ZhLabel { var copy = self; copy.underline = true; return copy }

    /// Draws a middle dot with the width WebKit gives it (the poster's capsule).
    func trimmingDot() -> ZhLabel { var copy = self; copy.trimDot = true; return copy }

    /// The same as `View.lv`, knowing its text.
    func lv(_ size: CGFloat, weight: Font.Weight = .regular, rounded: Bool = false, lineHeight: CGFloat = Tokens.bodyLineHeight, lineLength: CGFloat? = nil, tracking: CGFloat = 0, tabular: Bool = true, cssWeight: CGFloat? = nil) -> some View {
        let ui = cssWeight.map { UIFont.Weight($0) } ?? weight.uiFontWeight
        var sized = self
        sized.size = size
        sized.weight = ui
        return sized.modifier(LVText(size: size, weight: ui, rounded: rounded, lineHeight: lineHeight, lineLength: lineLength, tracking: tracking, tabular: tabular))
    }
}

private struct LVText: ViewModifier {
    let size: CGFloat
    let weight: UIFont.Weight
    let rounded: Bool
    let lineHeight: CGFloat
    let lineLength: CGFloat?
    let tracking: CGFloat
    /// False for the few figures the page sets in proportional digits (`font-variant-numeric: normal`: the VaR figure).
    let tabular: Bool
    @Environment(\.displayScale) private var scale

    func body(content: Content) -> some View {
        let font = Font(LVFont.ui(size: size, weight: weight, rounded: rounded, tabular: tabular))
        let box = lineLength ?? LVFont.lineBox(size: size, lineHeight: lineHeight)
        // A kerning of any value switches off the system's automatic compression of full-width punctuation ("）。" is two full advances on the page);
        // 0.0001 pt is not seen.
        let styled = content.font(font).kerning(0.0001).tracking(size * tracking)
        // CSS gives every line a box of exactly line-height × size, the glyphs centred in it (half-leading), whatever font a character
        // falls back to; SwiftUI's own line is as tall as the tallest font in it (PingFang's CJK is taller than SF), so a Chinese line grew
        // a little each time and the error compounded down the page. An exact line height (iOS 26) fixes the box.
        if box >= Self.natural(size: size, weight: weight, rounded: rounded) {
            BaselineAt(target: LVFont.firstBaseline(box: box, size: size, weight: weight, rounded: rounded), line: box) { styled.lineHeight(.exact(points: onGrid(box))) }.lookFrame("text")
        } else {
            // A line height under the font's own (the VaR figure's 1.15) takes space away, as CSS's negative half-leading does: the exact
            // height put such a line's glyphs 2.6 pt low, so the box is made smaller around them instead (a line of digits only).
            let extra = box - Self.natural(size: size, weight: weight, rounded: rounded)
            styled.lookFrame("text").lineSpacing(extra).padding(.vertical, extra / 2)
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

/// A length of the page in rem units: `rem * 0.9` is the CSS `0.9rem` as WebKit's layout has it, a length truncated to 1/64 pt (`LayoutUnit`: 15.3 is 15.296875), so a card
/// of fifteen such lengths is as tall as the page's and not 0.1 pt taller. `px` is the rem itself (a whole number of points), for a font size or a bare `1rem`.
struct RemLength {
    let px: CGFloat

    static func * (rem: RemLength, factor: CGFloat) -> CGFloat { LVFont.layoutUnit(rem.px * factor) }

    static func * (factor: CGFloat, rem: RemLength) -> CGFloat { rem * factor }
    static prefix func - (rem: RemLength) -> RemLength { RemLength(px: -rem.px) }
}

/// One rem: the body text style's point size at the Dynamic Type size the view is in (`UIFont.preferredFont(forTextStyle: .body).pointSize`,
/// 17 at the default size, 53 at the largest accessibility size: the page's `rootFontPx`). Updates with the size, as ScaledMetric does.
@propertyWrapper
struct Rem: DynamicProperty {
    @Environment(\.dynamicTypeSize) private var size

    var wrappedValue: RemLength {
        RemLength(px: UIFont.preferredFont(forTextStyle: .body, compatibleWith: UITraitCollection(preferredContentSizeCategory: category)).pointSize)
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
    /// A run CSS never breaks inside: no whitespace and no CJK (Latin, digits and symbols, the minus sign U+2212 of a negative figure included).
    var neverBreaks: Bool { !isEmpty && unicodeScalars.allSatisfy { !$0.properties.isWhitespace && !$0.isChinese } }
}

/// A Text of a model string whose line breaks are the page's (see `hanWrapped`).
func zh(_ text: String) -> ZhLabel { ZhLabel(text: text) }
/// A Text of a model string at the size and weight it will be drawn in (concatenated with others, or styled by a container).
func zhText(_ text: String, size: CGFloat, weight: Font.Weight = .regular) -> Text { Text(LVFont.attributed(text, size: size, weight: weight.uiFontWeight)) }

extension Text {
    /// A concatenated text's whole, with the break at its end (`LVFont.closed`).
    var closed: Text { self + Text("\u{200B}") }
}

/// Draws its one child so that the child's first baseline is `target` below the layout's top, whatever baseline the child's own layout gives (SwiftUI's exact line
/// height puts it where the font's metrics and the pixel grid leave it, not the em below the top it was assumed to be), and is as tall as its lines are in CSS: `line` each
/// (SwiftUI's own line heights are whole pixels, so the sum of a card's lines drifted from the page's by up to a pixel a line, each way).
///
/// The child's own height is n lines of `onGrid(box)` (each within a sixth of a point of `line`, the same sign on every line), and `sizeThatFits` divides it by `line` and rounds: the error
/// would have to reach half a line to change n, which takes n of 3 x box lines or more (about 69 lines at 17 pt), so n is the number of lines for every text of the dashboard. The baseline is the first line's, at the proposal's width.
private struct BaselineAt: Layout {
    let target: CGFloat
    let line: CGFloat

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        guard let child = subviews.first else { return .zero }
        // The height proposal is not passed on: a stack's probe offers a line's height, and the Text would truncate to it (`1…`) where `placeSubviews` draws every line.
        let size = child.sizeThatFits(ProposedViewSize(width: proposal.width, height: nil))
        return CGSize(width: size.width, height: max(1, (size.height / line).rounded()) * line)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        guard let child = subviews.first else { return }
        let size = ProposedViewSize(width: bounds.width, height: nil)
        child.place(at: CGPoint(x: bounds.minX, y: bounds.minY + target - child.dimensions(in: size)[.firstTextBaseline]), anchor: .topLeading, proposal: size)
    }
}

/// Marks the Text whose runs `WebUnderline` underlines.
struct WebUnderlineRun: TextAttribute {}

/// An auto underline as WebKit draws it (`text-decoration: underline`, thickness and offset auto): SwiftUI's `.underline()` sits at the font's own underline position and takes no
/// offset. The thickness is `max(1, size / 16)` snapped up to the device pixel; the top is the run's baseline plus `max(1, ceil(thickness / 2))`, snapped to the device pixel
/// (measured on the page at 17 pt: 4 device pixels, its top one point under the baseline). Each run of each line is drawn, so a link that wraps is underlined on every line.
struct WebUnderline: TextRenderer {
    let size: CGFloat
    let color: Color
    let scale: CGFloat

    func draw(layout: Text.Layout, in ctx: inout GraphicsContext) {
        let thickness = max(1, size / 16)
        let gap = max(1, (thickness / 2).rounded(.up))
        let height = (thickness * scale).rounded(.up) / scale
        for line in layout {
            ctx.draw(line)
            for run in line where run[WebUnderlineRun.self] != nil {
                let bounds = run.typographicBounds
                let top = ((bounds.origin.y + gap) * scale).rounded() / scale
                ctx.fill(Path(CGRect(x: bounds.origin.x, y: top, width: bounds.width, height: height)), with: .color(color))
            }
        }
    }
}
