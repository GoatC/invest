import SwiftUI

/// The page's tapped-link bar (components/shell-bridge.tsx, app/globals.css `.link-pending`) while the page loads under a native screen:
/// 3 px of the accent along the top of the page's area, growing from the left over 1.6 s (Motion.linkPending), which the screen
/// would otherwise hide. The page draws it too, beneath; the native screen lowers only on the page's own state.
struct NativeLinkPending: View {
    @EnvironmentObject private var context: NativeContext
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var grown = false

    /// A `transform: scaleX(<n>)`.
    private func scale(_ transform: String?) -> CGFloat {
        guard let transform, transform.hasPrefix("scaleX("), let value = Double(transform.dropFirst(7).dropLast()) else { return 1 }
        return value
    }

    /// Under Reduce Motion the bar does not play and stands at the page's static transform (`.link-pending { animation: none; transform: scaleX(0.6) }`).
    private var still: CGFloat? {
        if reduceMotion, case .still(let transform)? = Motion.linkPending.reduced { return scale(transform) }
        return nil
    }

    var body: some View {
        let frames = Motion.linkPending.frames
        Rectangle()
            .fill(Tokens.accent.color)
            // height: 3px, fixed in the page (not scaled with the text size).
            .frame(height: 3)
            .scaleEffect(x: still ?? (grown ? scale(frames.last?.raw["transform"]) : scale(frames.first?.raw["transform"])), anchor: .leading)
            .padding(.top, context.safeTop)
            .ignoresSafeArea(.container, edges: .top)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
            .onAppear {
                if !reduceMotion { withAnimation(Motion.linkPending.animation(reduceMotion: false)) { grown = true } }
            }
    }
}
