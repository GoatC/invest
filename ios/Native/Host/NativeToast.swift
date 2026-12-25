import LongViewCore
import SwiftUI

/// The data toast over a native screen (components/data-toast.tsx, .data-toast in globals.css): the page's tile (the screen model's alert
/// tile, drawn by AlertTilesView as the page's `.alert-tiles` is) that slides down under the bar and away again, its ✕ closing it.
struct NativeToast: View {
    let toast: ShellToast
    let close: () -> Void
    @EnvironmentObject private var context: NativeContext
    @Rem private var rem
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var shown = false

    private var away: Bool { !shown || toast.leaving }
    private var motion: LVAnimation { toast.leaving ? Motion.dataToastLeaving : Motion.dataToast }

    /// The slide as a transform effect driven by one progress, 0 where toast-in starts (and toast-out ends), 1 at rest. Its offset is a calc() of the
    /// toast's own height, read when each frame is drawn (`effectValue` gets the box), so no measuring comes before the first frame.
    private struct Slide: GeometryEffect {
        var progress: Double
        let away: LVFrame?
        let fontSize: CGFloat

        var animatableData: Double {
            get { progress }
            set { progress = newValue }
        }

        func effectValue(size: CGSize) -> ProjectionTransform {
            let from = away?.translateY?.points(fontSize: fontSize, box: size.height) ?? 0
            return ProjectionTransform(CGAffineTransform(translationX: 0, y: from * (1 - progress)))
        }
    }

    var body: some View {
        ZStack(alignment: .topTrailing) {
            AlertTilesView(tiles: toast.tiles)
            // .toast-close: absolute, top and right 0, --tap-min wide (and as high).
            Button(action: close) {
                StatusMark(text: toast.closeLabel, size: rem.px).foregroundStyle(Tokens.text.color).frame(width: Tokens.tapMin, height: Tokens.tapMin)
            }
            .accessibilityLabel(toast.closeA11y)
        }
        // Slides in from the first frame it is drawn: toast-in's first frame, then to rest.
        .onAppear { shown = true }
        // .data-toast: width min(44rem, 100% - 32px), i.e. 16px each side, a fixed length in the page (not scaled with the text size);
        // top: var(--shell-top-inline) + 8px (html[data-shell-top]): the status bar and the bar's line (`barInline`) and 8 more, from the screen's own
        // top edge (the toast ignores the safe area, which the screen's hosting view holds in a different place).
        .frame(maxWidth: 44 * rem)
        .padding(.horizontal, 16)
        // The slide and the fade, on the toast's own box (the percent in toast-in is of its height, not of the room above it).
        .modifier(Slide(progress: away ? 0 : 1, away: Motion.dataToast.frames.first, fontSize: rem.px))
        .opacity(away ? (Motion.dataToast.frames.first?.opacity ?? 0) : (Motion.dataToast.frames.last?.opacity ?? 1))
        .padding(.top, context.barInline + 8)
        .ignoresSafeArea(.container, edges: .top)
        // The page's toast is clipped by its web view, which starts under the bar (the top safe area, `.data-toast` slides "from under the bar"):
        // nothing of it shows above that line.
        .mask { VStack(spacing: 0) { Color.clear.frame(height: context.safeTop); Color.black }.ignoresSafeArea(.container, edges: .top) }
        .animation(motion.animation(reduceMotion: reduceMotion), value: away)
    }
}
