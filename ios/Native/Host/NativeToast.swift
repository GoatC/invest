import SwiftUI

/// The data toast over a native screen (components/data-toast.tsx, .data-toast in globals.css): the page's
/// text on a banner that slides down under the bar and away again, its ✕ closing it.
struct NativeToast: View {
    let toast: ShellToast
    let close: () -> Void
    @ScaledMetric(relativeTo: .body) private var rem = Tokens.rootFontPt
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var shown = false
    @State private var height: CGFloat = 0

    private var away: Bool { !shown || toast.leaving }
    private var motion: LVAnimation { toast.leaving ? Motion.dataToastLeaving : Motion.dataToast }

    /// toast-in's first frame: translate(-50%, calc(-100% - 24px)), opacity 0.
    private var travel: CGFloat {
        let raw = Motion.dataToast.frames.first?.raw["transform"] ?? ""
        let gap = raw.split(separator: "-").last.flatMap { Double($0.filter { $0.isNumber || $0 == "." }) } ?? 0
        return height + CGFloat(gap)
    }

    var body: some View {
        ZStack(alignment: .topTrailing) {
            // shortcut: the page sends the toast's text only, not its tone (.banner.ok / .warn): the info tone, until the bridge says.
            Text(toast.text)
                .lv(rem)
                .foregroundStyle(Tokens.infoText.color)
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(.vertical, 0.75 * rem)
                .padding(.leading, rem)
                .padding(.trailing, 3 * rem)
            Button(action: close) {
                Text("✕").lv(rem).foregroundStyle(Tokens.infoText.color).frame(width: Tokens.tapMin, height: Tokens.tapMin)
            }
            .accessibilityLabel("關閉 Close")
        }
        .background(Tokens.infoBg.color, in: RoundedRectangle(cornerRadius: Tokens.radius))
        .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { height = $0 }
        .frame(maxWidth: 44 * rem)
        .padding(.horizontal, 16)
        .padding(.top, 8)
        .offset(y: away ? -travel : 0)
        .opacity(away ? 0 : 1)
        .animation(motion.animation(reduceMotion: reduceMotion), value: away)
        .onAppear { shown = true }
    }
}
