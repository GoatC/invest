import LongViewCore
import SwiftUI

/// Plays an `LVAnimation`'s keyframes on a view (Generated/Motion.swift; docs/prd/12-native-app.md gate F3). The rules of the page's CSS
/// (resting values, `em`, fill, per-interval easing) live in LongViewCore's `Keyframes`, where KeyframesTests pins each one; this is the
/// thin adapter that feeds it the view's own numbers and the clock.
///
/// Properties: opacity, translate (pt, em of the element's own font size, or percent of its own box), scale, clip from the right,
/// inset (a negative inset grows the box, as CSS), `transform: none`. A property a frame leaves out, or writes as a `var()` / `calc()`
/// (`raw`), rests at `resting` there.
///
/// Three states:
/// - `enabled` false: the animation does not apply at all; the view shows its `resting` values (an intro that is not due today).
/// - `enabled`, `playing` false: armed, waiting to start; the first frame shows when the fill is `backwards` or `both`, else the resting values.
/// - `playing` true: runs the delay and the iterations, then keeps the last frame for a `forwards` or `both` fill, else rests.
/// Reduce Motion turns `reduced: .off` into the first state and `reduced: .timing` into its (shorter) timing.
///
/// shortcut: an animation that repeats for ever repeats its delay too, and `raw` declarations (rotate, scaleX) are not played;
/// upgrade when a native screen draws one. `curve: .css` (a linear() string) is eased linearly.
extension View {
    func keyframes(_ animation: LVAnimation, playing: Bool, enabled: Bool = true, resting: KeyframeResting = KeyframeResting(), fontSize: CGFloat? = nil, origin: Date? = nil) -> some View {
        modifier(KeyframePlayer(animation: animation, playing: playing, enabled: enabled, resting: resting, fontSize: fontSize, origin: origin))
    }
}

/// The element's own values, where an animation does not set them.
struct KeyframeResting {
    var opacity = 1.0
    var scale = 1.0
    var translateX = 0.0
    var translateY = 0.0
    var clipRight = 0.0
    var inset = 0.0
}

private struct KeyframePlayer: ViewModifier {
    let animation: LVAnimation
    let playing: Bool
    let enabled: Bool
    let resting: KeyframeResting
    let fontSize: CGFloat?
    /// The moment the run began where it was not now (the page's own start, told late): the clock starts that far in.
    let origin: Date?
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Rem private var rem
    @State private var size = CGSize.zero
    @State private var clock = KeyframeTiming.armed

    private var timing: KeyframeTiming? {
        var duration = animation.duration, delay = animation.delay
        if reduceMotion, let reduced = animation.reduced {
            guard case .timing(let reducedDuration, let reducedDelay) = reduced else { return nil }
            duration = reducedDuration
            delay = reducedDelay
        }
        return KeyframeTiming(duration: duration, delay: delay, iterations: animation.iterations, fill: animation.fill.core, curve: animation.curve.core)
    }

    func body(content: Content) -> some View {
        content
            .background { GeometryReader { box in Color.clear.onChange(of: box.size, initial: true) { size = $1 } } }
            .modifier(Frames(clock: clock, timing: enabled ? timing : nil, frames: animation.frames, resting: resting, fontSize: Double(fontSize ?? rem.px), size: size))
            .onChange(of: [playing, enabled], initial: true) { _, _ in start() }
    }

    /// Runs when `playing` or `enabled` changes (and once at the start): armed at `KeyframeTiming.armed`, then to the end of the run.
    private func start() {
        guard let timing, enabled else { return }
        if playing {
            let end = timing.total.isFinite ? timing.total : timing.delay + timing.duration
            let skipped = timing.total.isFinite ? min(end, max(0, origin.map { Date().timeIntervalSince($0) } ?? 0)) : 0
            if skipped > 0 {
                var plain = Transaction(); plain.disablesAnimations = true
                withTransaction(plain) { clock = skipped }
            }
            let run = Animation.linear(duration: end - skipped)
            withAnimation(timing.total.isFinite ? run : run.repeatForever(autoreverses: false)) { clock = end }
        } else {
            var plain = Transaction(); plain.disablesAnimations = true
            withTransaction(plain) { clock = KeyframeTiming.armed }
        }
    }
}

/// The view at one moment of the clock; SwiftUI feeds `clock` frame by frame because it is the animatable data (linear: the easing is per keyframe interval).
private struct Frames: ViewModifier, Animatable {
    var clock: Double
    let timing: KeyframeTiming?
    let frames: [LVFrame]
    let resting: KeyframeResting
    let fontSize: Double
    let size: CGSize
    var animatableData: Double {
        get { clock }
        set { clock = newValue }
    }

    func body(content: Content) -> some View {
        let progress = timing?.progress(at: clock)
        let curve = timing?.curve ?? .linear
        func number(_ rest: Double, _ read: (LVFrame) -> Double?) -> Double {
            Keyframes.sample(frames.map { (offset: $0.offset, value: read($0)) }, progress: progress, resting: rest, curve: curve)
        }
        func length(_ rest: Double, box: CGFloat, _ read: (LVFrame) -> LVLength?) -> Double {
            Keyframes.sample(lengths: frames.map { (offset: $0.offset, value: stop($0, read)) }, progress: progress, resting: rest, curve: curve, fontSize: fontSize, box: Double(box))
        }
        let clip = number(resting.clipRight) { $0.clipRight }
        return clipped(content.padding(number(resting.inset) { $0.inset }), hidden: clip)
            .scaleEffect(number(resting.scale) { $0.identity ? 1 : $0.scale })
            .offset(x: length(resting.translateX, box: size.width) { $0.translateX }, y: length(resting.translateY, box: size.height) { $0.translateY })
            .opacity(number(resting.opacity) { $0.opacity })
    }

    private func stop(_ frame: LVFrame, _ read: (LVFrame) -> LVLength?) -> KeyframeLength? {
        frame.identity ? .pt(0) : read(frame)?.core
    }

    /// Only an animation that clips clips: a view's own overflow (a glow) stays otherwise.
    @ViewBuilder private func clipped(_ view: some View, hidden: Double) -> some View {
        if frames.contains(where: { $0.clipRight != nil }) { view.clipShape(RightClip(hidden: hidden)) } else { view }
    }
}

private extension LVFill {
    var core: KeyframeFill {
        switch self {
        case .none: return .none
        case .forwards: return .forwards
        case .backwards: return .backwards
        case .both: return .both
        }
    }
}

private extension LVCurve {
    var core: KeyframeCurve {
        if case .cubic(let x1, let y1, let x2, let y2) = self { return .cubic(x1, y1, x2, y2) }
        return .linear
    }
}

private extension LVLength {
    var core: KeyframeLength {
        switch self {
        case .pt(let value): return .pt(value)
        case .em(let value): return .em(value)
        case .percent(let value, let plusPt): return .percent(value, plusPt: plusPt)
        }
    }
}

/// clip-path: inset(0 <hidden> 0 0): the right `hidden` fraction of the width is cut off.
private struct RightClip: Shape {
    var hidden: Double
    func path(in rect: CGRect) -> Path { Path(CGRect(x: rect.minX, y: rect.minY, width: rect.width * (1 - hidden), height: rect.height)) }
}
