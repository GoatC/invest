import Foundation

// CSS keyframe animation as plain numbers (docs/prd/12-native-app.md, gate F3): which part of an animation a moment of the clock is
// in (delay, iterations, fill), and the value of one property there (resting values, per-interval easing). The app's KeyframePlayer
// reads it; Generated/Motion.swift's frames feed it. Pure, so each rule is pinned by a test against the page's CSS.

public enum KeyframeFill: Equatable, Sendable { case none, forwards, backwards, both }

public enum KeyframeCurve: Equatable, Sendable {
    case cubic(Double, Double, Double, Double)
    case linear

    /// The curve's output for an input in 0...1 (a cubic Bezier from (0,0) to (1,1), as CSS `cubic-bezier()`).
    public func ease(_ x: Double) -> Double {
        guard case .cubic(let x1, let y1, let x2, let y2) = self else { return x }
        if x <= 0 { return 0 }
        if x >= 1 { return 1 }
        func at(_ t: Double, _ a: Double, _ b: Double) -> Double { 3 * a * t * (1 - t) * (1 - t) + 3 * b * t * t * (1 - t) + t * t * t }
        // Solve x(t) = x by bisection: monotonic for the curves CSS allows, and exact enough for a frame.
        var low = 0.0, high = 1.0
        for _ in 0..<40 {
            let mid = (low + high) / 2
            if at(mid, x1, x2) < x { low = mid } else { high = mid }
        }
        return at((low + high) / 2, y1, y2)
    }
}

public struct KeyframeTiming: Equatable, Sendable {
    public let duration: Double
    public let delay: Double
    public let iterations: Double
    public let fill: KeyframeFill
    public let curve: KeyframeCurve

    public init(duration: Double, delay: Double, iterations: Double, fill: KeyframeFill, curve: KeyframeCurve) {
        self.duration = duration
        self.delay = delay
        self.iterations = iterations
        self.fill = fill
        self.curve = curve
    }

    /// The clock of an animation that is armed but not started: a hair before 0, so a zero delay still counts as "before the start".
    public static let armed = -1e-6

    /// The clock at which the animation has run all its iterations (infinite for an animation that repeats for ever).
    public var total: Double { delay + duration * iterations }

    /// Where in the keyframes (0...1) the animation is `clock` seconds after it was started; nil where it does not apply, so the
    /// element shows its own resting values: before the delay without a backwards fill, after the last iteration without a forwards fill.
    public func progress(at clock: Double) -> Double? {
        let active = clock - delay
        if active < 0 { return fill == .backwards || fill == .both ? 0 : nil }
        if active < duration * iterations {
            return (active / duration).truncatingRemainder(dividingBy: 1)
        }
        guard fill == .forwards || fill == .both else { return nil }
        let rest = iterations.truncatingRemainder(dividingBy: 1)
        return rest == 0 ? 1 : rest
    }
}

public enum KeyframeLength: Equatable, Sendable {
    case pt(Double)
    /// `em` is the element's own font size.
    case em(Double)
    /// `calc(<n>% + <plusPt> px)` of the element's own box.
    case percent(Double, plusPt: Double = 0)

    public func points(fontSize: Double, box: Double) -> Double {
        switch self {
        case .pt(let value): return value
        case .em(let value): return value * fontSize
        case .percent(let value, let plusPt): return value / 100 * box + plusPt
        }
    }
}

public enum Keyframes {
    /// One property at `progress` (nil: the animation does not apply, so `resting`). `stops` are the frames that declare it; a frame that
    /// leaves it out, or writes it as a `var()` / `calc()`, is not a stop. Before the first stop and after the last the element's own
    /// `resting` value stands in (CSS fills a missing 0% and 100% from the element), and `curve` eases each interval between two stops.
    public static func sample(_ stops: [(offset: Double, value: Double?)], progress: Double?, resting: Double, curve: KeyframeCurve) -> Double {
        guard let progress else { return resting }
        var known = stops.compactMap { stop in stop.value.map { (offset: stop.offset, value: $0) } }.sorted { $0.offset < $1.offset }
        if known.first.map({ $0.offset > 0 }) ?? true { known.insert((0, resting), at: 0) }
        if known.last.map({ $0.offset < 1 }) ?? true { known.append((1, resting)) }
        if progress <= known[0].offset { return known[0].value }
        guard let next = known.firstIndex(where: { $0.offset >= progress }) else { return known[known.count - 1].value }
        let (from, to) = (known[next - 1], known[next])
        return from.value + (to.value - from.value) * curve.ease((progress - from.offset) / (to.offset - from.offset))
    }

    /// A length property: each stop's length in points for the element's font size and box, then `sample`.
    public static func sample(lengths stops: [(offset: Double, value: KeyframeLength?)], progress: Double?, resting: Double, curve: KeyframeCurve, fontSize: Double, box: Double) -> Double {
        sample(stops.map { ($0.offset, $0.value?.points(fontSize: fontSize, box: box)) }, progress: progress, resting: resting, curve: curve)
    }
}
