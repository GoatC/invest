import SwiftUI

/// A status badge's sign or a close button's ✕ as WebKit draws it. The page's font stack has no U+2715, so WebKit falls back to Menlo
/// (6.5 pt of ink at 13.6 pt, heavy: Menlo Bold at weight 800); SwiftUI's own fallback is Zapf Dingbats, a 9.5 pt thin cross. Every other
/// sign (! i ✓) is drawn in the system font, as the page's.
///
/// | element | value |
/// | span.alert-icon | 0.8rem, 800: Menlo Bold for ✕ |
/// | .toast-close | 1rem, 400 (the button inherits the body): Menlo Regular for ✕ |
struct StatusMark: View {
    let text: String
    let size: CGFloat
    var weight: Font.Weight = .regular

    var body: some View {
        if text == "✕" {
            Text(text).font(.custom(Self.bold.contains(weight) ? "Menlo-Bold" : "Menlo-Regular", fixedSize: size))
        } else {
            Text(text).lv(size, weight: weight)
        }
    }

    private static let bold: [Font.Weight] = [.semibold, .bold, .heavy, .black]
}
