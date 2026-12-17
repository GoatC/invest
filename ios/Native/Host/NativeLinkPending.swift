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

    var body: some View {
        let frames = Motion.linkPending.frames
        Rectangle()
            .fill(Tokens.accent.color)
            // height: 3px, fixed in the page (not scaled with the text size).
            .frame(height: 3)
            .scaleEffect(x: grown ? scale(frames.last) : scale(frames.first), anchor: .leading)
            .padding(.top, context.safeTop)
            .ignoresSafeArea(.container, edges: .top)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
            .onAppear {
                withAnimation(Motion.linkPending.animation(reduceMotion: reduceMotion)) { grown = true }
            }
    }
}
