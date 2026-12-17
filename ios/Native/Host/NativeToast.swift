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
    @State private var height: CGFloat = 0

    private var away: Bool { !shown || toast.leaving }
    private var motion: LVAnimation { toast.leaving ? Motion.dataToastLeaving : Motion.dataToast }

    /// toast-in's first frame is where it starts and toast-out's last is where it leaves to: translateY (a calc() of its own height).
    private var frames: (away: LVFrame?, shown: LVFrame?) { (Motion.dataToast.frames.first, Motion.dataToast.frames.last) }

    var body: some View {
        ZStack(alignment: .topTrailing) {
            AlertTilesView(tiles: toast.tiles)
            // .toast-close: absolute, top and right 0, --tap-min wide (and as high).
            Button(action: close) {
                StatusMark(text: "✕", size: rem.px).foregroundStyle(Tokens.text.color).frame(width: Tokens.tapMin, height: Tokens.tapMin)
            }
            .accessibilityLabel("關閉 Close")
        }
        .onGeometryChange(for: CGFloat.self) { $0.size.height } action: {
            height = $0
            // Slides in once its own height is known: the first frame's offset is a calc() of it.
            shown = true
        }
        // .data-toast: width min(44rem, 100% - 32px), i.e. 16px each side, a fixed length in the page (not scaled with the text size);
        // top: var(--shell-top-inline) + 8px (html[data-shell-top]): the status bar and the bar's line (`barInline`) and 8 more, from the screen's own
        // top edge (the toast ignores the safe area, which the screen's hosting view holds in a different place).
        .frame(maxWidth: 44 * rem)
        .padding(.horizontal, 16)
        .padding(.top, context.barInline + 8)
        .ignoresSafeArea(.container, edges: .top)
        .offset(y: away ? (frames.away?.translateY?.points(fontSize: rem.px, box: height) ?? 0) : 0)
        .opacity(away ? (frames.away?.opacity ?? 0) : (frames.shown?.opacity ?? 1))
        .animation(motion.animation(reduceMotion: reduceMotion), value: away)
    }
}
