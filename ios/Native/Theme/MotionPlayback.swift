import SwiftUI

// The pieces Generated/Motion.swift is written in (lib/native/motion.ts; docs/prd/12-native-app.md, gate F3),
// and how one use becomes a SwiftUI Animation. A screen takes its durations, delays, curves and
// keyframes only from Motion, never a literal.

enum LVCurve: Equatable, Sendable {
    case cubic(Double, Double, Double, Double)
    case linear
    /// A CSS linear() or steps() curve, kept as written.
    case css(String)
}

enum LVFill: Equatable, Sendable { case none, forwards, backwards, both }

/// What Reduce Motion does to a use: nothing plays (`off`), or it plays with this timing.
enum LVReduced: Equatable, Sendable {
    case off
    /// Does not play, and stands at this static transform (`scaleX(0.6)`).
    case still(transform: String)
    case timing(duration: Double, delay: Double)
}

/// A CSS length in a keyframe: points (px), em of the element's font size, or percent of its own box.
enum LVLength: Equatable, Sendable {
    case pt(Double)
    case em(Double)
    /// `calc(<n>% + <plusPt> px)` when `plusPt` is given.
    case percent(Double, plusPt: Double = 0)

    func points(fontSize: CGFloat, box: CGFloat) -> CGFloat {
        switch self {
        case .pt(let value): return value
        case .em(let value): return value * fontSize
        case .percent(let value, let plusPt): return value / 100 * box + plusPt
        }
    }
}

/// One keyframe; a value left out keeps the element's own (CSS fills a missing frame from the element).
struct LVFrame: Equatable, Sendable {
    var offset: Double
    var opacity: Double? = nil
    var translateX: LVLength? = nil
    var translateY: LVLength? = nil
    var scale: Double? = nil
    /// clip-path: inset(0 <clipRight> 0 0), a fraction of the width hidden at the right.
    var clipRight: Double? = nil
    /// inset: <n>px on every side.
    var inset: Double? = nil
    /// transform: none.
    var identity = false
    /// Declarations not read into the fields above, as written (a var(), a calc()).
    var raw: [String: String] = [:]
}

struct LVAnimation: Equatable, Sendable {
    let keyframes: String
    let duration: Double
    let delay: Double
    let curve: LVCurve
    let iterations: Double
    let fill: LVFill
    let reduced: LVReduced?

    var frames: [LVFrame] { Motion.keyframes[keyframes] ?? [] }

    /// The SwiftUI animation for this use; nil when Reduce Motion turns it off.
    func animation(reduceMotion: Bool) -> Animation? {
        lvAnimation(curve: curve, duration: duration, delay: delay, iterations: iterations, reduced: reduceMotion ? reduced : nil)
    }
}

struct LVTransition: Equatable, Sendable {
    let property: String
    let duration: Double
    let delay: Double
    let curve: LVCurve
    let reduced: LVReduced?

    func animation(reduceMotion: Bool) -> Animation? {
        lvAnimation(curve: curve, duration: duration, delay: delay, iterations: 1, reduced: reduceMotion ? reduced : nil)
    }
}

private func lvAnimation(curve: LVCurve, duration: Double, delay: Double, iterations: Double, reduced: LVReduced?) -> Animation? {
    var duration = duration
    var delay = delay
    switch reduced {
    case .off?, .still?: return nil
    case .timing(let reducedDuration, let reducedDelay)?: duration = reducedDuration; delay = reducedDelay
    case nil: break
    }
    var animation: Animation
    switch curve {
    case .cubic(let x1, let y1, let x2, let y2): animation = .timingCurve(x1, y1, x2, y2, duration: duration)
    case .linear: animation = .linear(duration: duration)
    // shortcut: only the web tab bar's spring uses linear(), and the shell draws its own bar; port the curve if a screen needs it.
    case .css: animation = .linear(duration: duration)
    }
    animation = animation.delay(delay)
    if iterations.isInfinite { return animation.repeatForever(autoreverses: false) }
    return iterations > 1 ? animation.repeatCount(Int(iterations), autoreverses: false) : animation
}
