import XCTest
@testable import LongViewCore

/// Each case is a rule of the page's CSS (app/globals.css @keyframes and the `animation` shorthands of the poster's intro).
final class KeyframesTests: XCTestCase {
    private let ease = KeyframeCurve.cubic(0.25, 0.1, 0.25, 1)
    private let hero = KeyframeCurve.cubic(0.2, 0.7, 0.2, 1)

    func testTheCurveIsCSSEase() {
        XCTAssertEqual(ease.ease(0.5), 0.8024, accuracy: 0.0005)
        XCTAssertEqual(ease.ease(0), 0)
        XCTAssertEqual(ease.ease(1), 1)
        XCTAssertEqual(KeyframeCurve.linear.ease(0.3), 0.3)
    }

    /// lvGlow: `from { opacity: 0 } to { opacity: var(--glow-k, 1) }`: the `to` frame is no stop, so the glow ends at the element's own opacity.
    func testARawFrameEndsAtTheElementsRestingValue() {
        let stops: [(offset: Double, value: Double?)] = [(0, 0), (1, nil)]
        XCTAssertEqual(Keyframes.sample(stops, progress: 0, resting: 1, curve: hero), 0)
        XCTAssertEqual(Keyframes.sample(stops, progress: 1, resting: 1, curve: hero), 1)
        XCTAssertEqual(Keyframes.sample(stops, progress: 1, resting: 0.6, curve: hero), 0.6, "the glow's own strength")
        XCTAssertEqual(Keyframes.sample(stops, progress: 0.5, resting: 1, curve: hero), hero.ease(0.5), accuracy: 1e-9)
    }

    /// lvRise: `translateY(0.45em)` on the value is 0.45 of the VALUE's font size, not of 1rem (47.18 px on .hero-value, 31.88 on .hero-decimals).
    func testEmIsTheElementsOwnFontSize() {
        let stops: [(offset: Double, value: KeyframeLength?)] = [(0, .em(0.45)), (1, .pt(0))]
        func rise(_ fontSize: Double) -> Double { Keyframes.sample(lengths: stops, progress: 0, resting: 0, curve: hero, fontSize: fontSize, box: 100) }
        XCTAssertEqual(rise(47.18), 21.231, accuracy: 0.001)
        XCTAssertEqual(rise(31.88), 14.346, accuracy: 0.001)
        XCTAssertEqual(Keyframes.sample(lengths: [(0, .percent(-100, plusPt: 8)), (1, .pt(0))], progress: 0, resting: 0, curve: .linear, fontSize: 17, box: 50), -42)
    }

    /// lvRipple: `inset: 0` to `inset: -17px`: the value runs negative (the ring grows), and the property has no resting stop in between.
    func testInsetRunsFromZeroToMinusSeventeen() {
        let stops: [(offset: Double, value: Double?)] = [(0, 0), (1, -17)]
        XCTAssertEqual(Keyframes.sample(stops, progress: 1, resting: 0, curve: hero), -17)
        XCTAssertLessThan(Keyframes.sample(stops, progress: 0.5, resting: 0, curve: hero), -8.5, "eased past the middle")
    }

    /// A property only some frames declare keeps its resting value in the others: lvRing sets opacity and scale at both ends, lvRise only translate in 0%.
    func testAFrameThatLeavesAPropertyOutRestsThere() {
        XCTAssertEqual(Keyframes.sample([(0, 0.45)], progress: 1, resting: 0, curve: .linear), 0)
        XCTAssertEqual(Keyframes.sample([(0, 0.45)], progress: 0.5, resting: 0, curve: .linear), 0.225, accuracy: 1e-9)
        XCTAssertEqual(Keyframes.sample([], progress: 0.5, resting: 7, curve: .linear), 7)
    }

    /// The CSS timing function applies to each interval between keyframes, not to the whole animation.
    func testEachIntervalIsEasedOnItsOwn() {
        let stops: [(offset: Double, value: Double?)] = [(0, 0), (0.5, 10), (1, 0)]
        XCTAssertEqual(Keyframes.sample(stops, progress: 0.25, resting: 0, curve: ease), 10 * ease.ease(0.5), accuracy: 1e-9)
        XCTAssertEqual(Keyframes.sample(stops, progress: 0.5, resting: 0, curve: ease), 10, accuracy: 1e-9)
        XCTAssertEqual(Keyframes.sample(stops, progress: 0.75, resting: 0, curve: ease), 10 - 10 * ease.ease(0.5), accuracy: 1e-9)
    }

    /// `animation-fill-mode`: heroValue is `both` (hidden during the delay, kept after), heroDotAfter and heroRing `forwards` ("nothing shows before it starts" is the page's own resting opacity 0).
    func testFillDecidesWhatShowsBeforeAndAfter() {
        let both = KeyframeTiming(duration: 0.56, delay: 0.14, iterations: 1, fill: .both, curve: hero)
        XCTAssertEqual(both.progress(at: 0), 0, "the first frame during the delay")
        XCTAssertEqual(both.progress(at: 0.14 + 0.28) ?? -1, 0.5, accuracy: 1e-9)
        XCTAssertEqual(both.progress(at: 5), 1, "the last frame afterwards")
        let forwards = KeyframeTiming(duration: 1.2, delay: 1.15, iterations: 1, fill: .forwards, curve: hero)
        XCTAssertNil(forwards.progress(at: 0.5), "the element's own value during the delay")
        XCTAssertEqual(forwards.progress(at: 3), 1)
        let none = KeyframeTiming(duration: 1, delay: 0, iterations: 1, fill: .none, curve: .linear)
        XCTAssertNil(none.progress(at: 2), "back to the resting value when it ends")
        let backwards = KeyframeTiming(duration: 1, delay: 1, iterations: 1, fill: .backwards, curve: .linear)
        XCTAssertEqual(backwards.progress(at: 0), 0)
        XCTAssertNil(backwards.progress(at: 3))
    }

    /// Armed, not started: a zero delay with no backwards fill rests (not frame 0); with one it shows the first frame.
    func testAnArmedAnimationShowsItsFirstFrameOnlyWithABackwardsFill() {
        for fill in [KeyframeFill.none, .forwards] {
            XCTAssertNil(KeyframeTiming(duration: 1, delay: 0, iterations: 1, fill: fill, curve: .linear).progress(at: KeyframeTiming.armed), "\(fill)")
        }
        for fill in [KeyframeFill.backwards, .both] {
            XCTAssertEqual(KeyframeTiming(duration: 1, delay: 0, iterations: 1, fill: fill, curve: .linear).progress(at: KeyframeTiming.armed), 0, "\(fill)")
        }
        XCTAssertEqual(KeyframeTiming(duration: 1, delay: 0, iterations: 1, fill: .none, curve: .linear).progress(at: 0), 0, "started at once")
    }

    func testIterationsRepeatTheKeyframes() {
        let twice = KeyframeTiming(duration: 1, delay: 0, iterations: 2, fill: .forwards, curve: .linear)
        XCTAssertEqual(twice.progress(at: 1.25) ?? -1, 0.25, accuracy: 1e-9)
        XCTAssertEqual(twice.progress(at: 2), 1)
        XCTAssertEqual(twice.total, 2)
        let forever = KeyframeTiming(duration: 2, delay: 0, iterations: .infinity, fill: .none, curve: .linear)
        XCTAssertEqual(forever.progress(at: 5) ?? -1, 0.5, accuracy: 1e-9)
    }

    /// A moment where the animation does not apply shows the resting value of every property.
    func testNoProgressIsTheRestingValue() {
        XCTAssertEqual(Keyframes.sample([(0, 0), (1, 5)], progress: nil, resting: 1, curve: .linear), 1)
    }
}
