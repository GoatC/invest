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
    /// `lineHeight` is the CSS unitless line height (the body's 1.35 when the page sets none).
    func lv(_ size: CGFloat, weight: Font.Weight = .regular, rounded: Bool = false, lineHeight: CGFloat = Tokens.bodyLineHeight, tracking: CGFloat = 0, tabular: Bool = true) -> some View {
        modifier(LVText(size: size, weight: weight, rounded: rounded, lineHeight: lineHeight, tracking: tracking, tabular: tabular))
    }
}

private struct LVText: ViewModifier {
    let size: CGFloat
    let weight: Font.Weight
    let rounded: Bool
    let lineHeight: CGFloat
    let tracking: CGFloat
    /// False for the few figures the page sets in proportional digits (`font-variant-numeric: normal`: the VaR figure).
    let tabular: Bool
    @Environment(\.displayScale) private var scale

    func body(content: Content) -> some View {
        let font = Font.system(size: size, weight: weight, design: rounded ? .rounded : .default)
        let box = size * lineHeight
        let styled = content.font(tabular ? font.monospacedDigit() : font).tracking(size * tracking).lookFrame("text")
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
    private static func natural(size: CGFloat, weight: Font.Weight, rounded: Bool) -> CGFloat {
        var font = UIFont.systemFont(ofSize: size, weight: weight.uiFontWeight)
        if rounded, let descriptor = font.fontDescriptor.withDesign(.rounded) { font = UIFont(descriptor: descriptor, size: size) }
        return font.lineHeight
    }
}

private extension Font.Weight {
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
    /// A run CSS never breaks inside: no whitespace and no CJK (Latin, digits and symbols, the minus sign U+2212 of a negative figure included).
    var neverBreaks: Bool { !isEmpty && unicodeScalars.allSatisfy { !$0.properties.isWhitespace && !Self.isCJK($0) } }

    /// The same run with a zero-width space after each comma, currency sign and slash, so a column narrower than the figure (D12: a native
    /// screen keeps a figure inside its card where the page lets it run past) wraps at those points rather than between any two digits.
    var softBreaks: String {
        guard neverBreaks else { return self }
        return reduce(into: "") { out, ch in out.append(ch); if ",$/".contains(ch) { out.append("\u{200B}") } }
    }

    private static func isCJK(_ s: Unicode.Scalar) -> Bool {
        switch s.value {
        case 0x2E80...0x9FFF, 0xF900...0xFAFF, 0xFF00...0xFFEF: return true
        default: return false
        }
    }
}
