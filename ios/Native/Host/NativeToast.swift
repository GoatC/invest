import SwiftUI

/// The data toast over a native screen (components/data-toast.tsx, .data-toast in globals.css): the page's
/// text on the tile that slides down under the bar and away again, its ✕ closing it.
struct NativeToast: View {
    let toast: ShellToast
    let close: () -> Void
    @ScaledMetric(relativeTo: .body) private var rem = Tokens.rootFontPt
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var shown = false
    @State private var height: CGFloat = 0

    private var away: Bool { !shown || toast.leaving }
    private var motion: LVAnimation { toast.leaving ? Motion.dataToastLeaving : Motion.dataToast }

    /// toast-in's first frame is where it starts and toast-out's last is where it leaves to: translateY (a calc() of its own height).
    private var frames: (away: LVFrame?, shown: LVFrame?) { (Motion.dataToast.frames.first, Motion.dataToast.frames.last) }

    var body: some View {
        ZStack(alignment: .topTrailing) {
            // shortcut: the tile is drawn as its text on the shell's surface; the tone (toast.tone) is carried for
            // AlertTilesView (icon, title, figure in the tone's colour, chips), which replaces this in Phase 1 Task 5.
            Text(toast.text)
                .lv(rem)
                .foregroundStyle(Tokens.text.color)
                .frame(maxWidth: .infinity, alignment: .leading)
                // html[data-shell] .alert-tile: padding 0.75rem 1rem; the ✕ takes --tap-min at the right.
                .padding(.vertical, 0.75 * rem)
                .padding(.leading, rem)
                .padding(.trailing, Tokens.tapMin)
            Button(action: close) {
                Text("✕").lv(rem).foregroundStyle(Tokens.text.color).frame(width: Tokens.tapMin, height: Tokens.tapMin)
            }
            .accessibilityLabel("關閉 Close")
        }
        .background(Tokens.surface.color, in: RoundedRectangle(cornerRadius: Tokens.radiusLg))
        .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { height = $0 }
        // .data-toast: width min(44rem, 100% - 32px), i.e. 16px each side, a fixed length in the page (not scaled with the text size);
        // top: var(--shell-top-inline) + 8px, the 8 below the bar the safe area already holds.
        .frame(maxWidth: 44 * rem)
        .padding(.horizontal, 16)
        .padding(.top, 8)
        .offset(y: away ? (frames.away?.translateY?.points(fontSize: rem, box: height) ?? 0) : 0)
        .opacity(away ? (frames.away?.opacity ?? 0) : (frames.shown?.opacity ?? 1))
        .animation(motion.animation(reduceMotion: reduceMotion), value: away)
        .onAppear { shown = true }
    }
}
