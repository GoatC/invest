import SwiftUI
import UIKit

/// The ⓘ glyph as WebKit draws it. The page's markup is the character U+24D8 (components/info.tsx); the page asks the system for a font that has it and is
/// given the Japanese symbols font (`.HiraKakuInterface-W4`: a square dot, a stem with a foot, 52.3 pt of ink at 58.3 pt, the same on the page at AX5), where
/// SwiftUI's own fallback for Chinese text is `.CJKSymbolsFallbackTC` (round dot, no foot). That font has no name an app may ask for, so it is taken from a
/// CoreText line whose language is Japanese.
enum InfoGlyph {
    static let character: Character = "\u{24D8}"
    private static var fonts: [CGFloat: UIFont] = [:]

    static func uiFont(size: CGFloat) -> UIFont {
        if let known = fonts[size] { return known }
        let text = NSAttributedString(string: String(character), attributes: [.font: UIFont.systemFont(ofSize: size), NSAttributedString.Key(kCTLanguageAttributeName as String): "ja"])
        let runs = CTLineGetGlyphRuns(CTLineCreateWithAttributedString(text)) as? [CTRun]
        let found = (runs?.first.flatMap { CTRunGetAttributes($0) as? [String: Any] }?[kCTFontAttributeName as String] as AnyObject?) as? UIFont
        let font = found ?? UIFont.systemFont(ofSize: size)
        fonts[size] = font
        return font
    }

    static func font(size: CGFloat) -> Font { Font(uiFont(size: size) as CTFont) }
}

/// The ⓘ beside a card's title (components/info.tsx; app/globals.css `.card > h2:first-child ~ details.info.how > summary`):
/// opens the shell's own ⓘ sheet with `text` (`context.info`).
///
/// | selector | value |
/// | summary | 44 wide at 0.5rem from the card's top and right, padding 0.65rem top and bottom: the glyph's line box starts at the content top (the card's top + 1.15rem) |
/// | glyph | 1.1rem, regular, `--muted`, line height 1.35; centred in the 44 when narrower, else starting at the summary's left (AX5: 58.3 pt of glyph, 52.3 of ink, runs past the 44) |
/// | tap area | the summary: 44 wide, and the padding and the glyph's line high (at least 44) |
///
/// Where it sits is the card's business (Card: 0.5rem from the card's top and right).
struct InfoButton: View {
    let text: String
    let a11y: String
    /// The glyph: text in the page's markup (components/info.tsx), so the model's.
    let mark: String
    @EnvironmentObject private var context: NativeContext
    @Rem private var rem
    /// SwiftUI sets the glyph's own line (the Japanese font's) from the top of the box; WebKit centres it in the 1.35 line box under the primary font's strut:
    /// the ink sits 3.67 pt (0.196 em of 18.7 pt) lower on the page (light-large-0: page 551.33-568.0, here 547.67-564.33).
    private static let drop: CGFloat = 0.196

    var body: some View {
        let size = rem.px * 1.1, line = size * Tokens.bodyLineHeight
        let width = LVFont.width(mark, size: size, weight: .regular)
        let height = max(Tokens.tapMin, line + rem * 1.3)
        return Button { context.info(text) } label: {
            Text(mark).font(InfoGlyph.font(size: size)).foregroundStyle(Tokens.muted.color)
                .fixedSize()
                .offset(y: size * Self.drop)
                .padding(.top, rem * 0.65)
                .frame(width: Tokens.tapMin, height: height, alignment: width > Tokens.tapMin ? .topLeading : .top)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityLabel(a11y)
    }
}
