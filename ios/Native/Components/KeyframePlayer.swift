import SwiftUI

/// Plays an `LVAnimation`'s keyframes on a view (Generated/Motion.swift; docs/prd/12-native-app.md gate F3): opacity, translate
/// (pt, em or percent of the view's own box), scale, clip from the right, inset, `transform: none`. Delay and curve come from the
/// animation, Reduce Motion from its `reduced` entry. A value a frame leaves out is the element's own (1, 0, no clip).
///
/// `playing` false shows the first frame (CSS fill backwards); true runs to the last and stays there.
///
/// shortcut: one curve over the whole duration, where CSS eases each keyframe interval; exact for two frames, so upgrade when a
/// three-frame animation is drawn natively. `em` is taken as 1rem, and `raw` declarations (a var(), a calc()) are not played.
extension View {
    func keyframes(_ animation: LVAnimation, playing: Bool) -> some View {
        modifier(KeyframePlayer(animation: animation, playing: playing))
    }
}

private struct KeyframePlayer: ViewModifier {
    let animation: LVAnimation
    let playing: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @ScaledMetric(relativeTo: .body) private var rem = Tokens.rootFontPt
    @State private var size = CGSize.zero
    @State private var progress = 0.0

    func body(content: Content) -> some View {
        content
            .background { GeometryReader { box in Color.clear.onChange(of: box.size, initial: true) { size = $1 } } }
            .modifier(Frames(progress: progress, frames: animation.frames, rem: rem, size: size))
            .onChange(of: playing, initial: true) { _, on in
                if on, let curve = animation.animation(reduceMotion: reduceMotion) {
                    withAnimation(curve) { progress = 1 }
                } else {
                    var plain = Transaction(); plain.disablesAnimations = true
                    withTransaction(plain) { progress = on ? 1 : 0 }
                }
            }
    }
}

/// The view at one point of the animation; SwiftUI feeds `progress` frame by frame because it is the animatable data.
private struct Frames: ViewModifier, Animatable {
    var progress: Double
    let frames: [LVFrame]
    let rem: CGFloat
    let size: CGSize
    var animatableData: Double {
        get { progress }
        set { progress = newValue }
    }

    func body(content: Content) -> some View {
        let inset = value(0) { $0.inset }
        let scale = value(1) { $0.identity ? 1 : $0.scale }
        let x = value(0) { $0.identity ? 0 : $0.translateX?.points(fontSize: rem, box: size.width).native }
        let y = value(0) { $0.identity ? 0 : $0.translateY?.points(fontSize: rem, box: size.height).native }
        return clipped(content.padding(-inset))
            .scaleEffect(scale)
            .offset(x: x, y: y)
            .opacity(value(1) { $0.opacity })
    }

    /// Only an animation that clips clips: a view's own overflow (a glow) stays otherwise.
    @ViewBuilder private func clipped(_ view: some View) -> some View {
        if frames.contains(where: { $0.clipRight != nil }) { view.clipShape(RightClip(hidden: value(0) { $0.clipRight })) } else { view }
    }

    /// Linear between the frames that give a value; before the first and after the last it holds the nearest; none given, `none`.
    private func value(_ none: Double, _ read: (LVFrame) -> Double?) -> Double {
        let known = frames.compactMap { frame in read(frame).map { (frame.offset, $0) } }.sorted { $0.0 < $1.0 }
        guard let first = known.first, let last = known.last else { return none }
        if progress <= first.0 { return first.1 }
        if progress >= last.0 { return last.1 }
        let next = known.firstIndex { $0.0 >= progress }!
        let (from, to) = (known[next - 1], known[next])
        return from.1 + (to.1 - from.1) * (progress - from.0) / (to.0 - from.0)
    }
}

/// clip-path: inset(0 <hidden> 0 0): the right `hidden` fraction of the width is cut off.
private struct RightClip: Shape {
    var hidden: Double
    func path(in rect: CGRect) -> Path { Path(CGRect(x: rect.minX, y: rect.minY, width: rect.width * (1 - hidden), height: rect.height)) }
}

private extension CGFloat {
    var native: Double { Double(self) }
}
