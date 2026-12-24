import SwiftUI

/// The page's tapped-link bar (components/shell-bridge.tsx, app/globals.css `.link-pending`) while the page loads under a native screen:
/// 3 px of the accent along the top of the page's area, growing from the left over 1.6 s (Motion.linkPending), which the screen
/// would otherwise hide. The page draws it too, beneath; the native screen lowers only on the page's own state.
struct NativeLinkPending: View {
    @EnvironmentObject private var context: NativeContext
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var grown = false

    /// keyframes "link-pending": `transform: scaleX(<n>)` at both ends.
    private func scale(_ frame: LVFrame?) -> CGFloat {
        guard let text = frame?.raw["transform"], text.hasPrefix("scaleX("), let value = Double(text.dropFirst(7).dropLast()) else { return 1 }
        return value
    }

    /// `@media (prefers-reduced-motion: reduce) { .link-pending { animation: none; transform: scaleX(0.6) } }` (globals.css): the bar stands still at 0.6.
    /// shortcut: the generator keeps no static value of a reduced rule, so 0.6 is copied here; take it from the generated Motion when it exports one.
    private static let reducedScale: CGFloat = 0.6

    var body: some View {
        let frames = Motion.linkPending.frames
        Rectangle()
            .fill(Tokens.accent.color)
            // height: 3px, fixed in the page (not scaled with the text size).
            .frame(height: 3)
            .scaleEffect(x: reduceMotion ? Self.reducedScale : grown ? scale(frames.last) : scale(frames.first), anchor: .leading)
            .padding(.top, context.safeTop)
            .ignoresSafeArea(.container, edges: .top)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
            .onAppear {
                if !reduceMotion { withAnimation(Motion.linkPending.animation(reduceMotion: false)) { grown = true } }
            }
    }
}
