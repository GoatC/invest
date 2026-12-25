import XCTest
@testable import LongViewCore

final class NativeLayerRuleTests: XCTestCase {
    private let dashboardOnly = NativeRouter(built: ["dashboard"], screens: [NativeScreenRef(id: "dashboard", pattern: "/")], available: [NativeScreenRef(id: "dashboard", pattern: "/")])
    private let at = "2026-12-03T01:00:00.000Z"

    func testAPathThatIsNotNativeIsTheWebView() {
        XCTAssertEqual(NativeLayerRule.decide(path: "/holdings", router: dashboardOnly, model: .ready(at: at), showing: false), .web)
        XCTAssertEqual(NativeLayerRule.decide(path: "/", router: nil, model: .none, showing: false), .web)
    }

    func testAReadyModelShowsTheScreenWhateverTheFragment() {
        XCTAssertEqual(NativeLayerRule.decide(path: "/", router: dashboardOnly, model: .ready(at: at), showing: false), .show(id: "dashboard", params: [:]))
        XCTAssertEqual(NativeLayerRule.decide(path: "/#value-at-risk", router: dashboardOnly, model: .ready(at: "x"), showing: false), .show(id: "dashboard", params: [:]))
    }

    func testALoadingModelWaitsUnlessTheScreenIsAlreadyUp() {
        XCTAssertEqual(NativeLayerRule.decide(path: "/", router: dashboardOnly, model: .loading, showing: false), .wait(id: "dashboard"))
        XCTAssertEqual(NativeLayerRule.decide(path: "/", router: dashboardOnly, model: .loading, showing: true), .show(id: "dashboard", params: [:]))
    }

    func testAFailedModelIsTheWebViewEvenWhenShowing() {
        XCTAssertEqual(NativeLayerRule.decide(path: "/", router: dashboardOnly, model: .failed, showing: true), .web)
    }

    func testALateModelRisesOnlyOnAStillPage() {
        XCTAssertTrue(NativeLayerRule.canRaiseLate(atTop: true, touching: false, playing: false))
        XCTAssertFalse(NativeLayerRule.canRaiseLate(atTop: false, touching: false, playing: false))
        XCTAssertFalse(NativeLayerRule.canRaiseLate(atTop: true, touching: true, playing: false))
        XCTAssertFalse(NativeLayerRule.canRaiseLate(atTop: true, touching: false, playing: true))
    }

    func testARefetchWhenThePageWasReadAfterTheModel() {
        XCTAssertTrue(NativeLayerRule.refetch(model: .ready(at: at), pageAt: "2026-12-03T01:00:05.000Z"))
        XCTAssertFalse(NativeLayerRule.refetch(model: .ready(at: at), pageAt: at))
        XCTAssertFalse(NativeLayerRule.refetch(model: .ready(at: at), pageAt: "2026-12-03T00:59:59.000Z"))
        XCTAssertFalse(NativeLayerRule.refetch(model: .ready(at: at), pageAt: nil))
        XCTAssertFalse(NativeLayerRule.refetch(model: .loading, pageAt: "2026-12-03T01:00:05.000Z"))
    }

    func testAFailedRefetchKeepsTheModelUnlessThePageIsNewer() {
        let later = "2026-12-03T01:00:05.000Z"
        XCTAssertEqual(NativeLayerRule.afterFailedRefetch(model: .ready(at: at), pageAt: at), .ready(at: at))
        XCTAssertEqual(NativeLayerRule.afterFailedRefetch(model: .ready(at: at), pageAt: nil), .ready(at: at))
        XCTAssertEqual(NativeLayerRule.afterFailedRefetch(model: .ready(at: at), pageAt: later), .failed)
        XCTAssertEqual(NativeLayerRule.afterFailedRefetch(model: .loading, pageAt: at), .failed)
        XCTAssertEqual(NativeLayerRule.afterFailedRefetch(model: .failed, pageAt: at), .failed)
    }

    func testAFailedPathIsFetchedAgainWhenThePageMovesOn() {
        XCTAssertTrue(NativeLayerRule.retry(failedAt: at, pageAt: "2026-12-03T01:00:05.000Z"))
        XCTAssertFalse(NativeLayerRule.retry(failedAt: at, pageAt: at))
        XCTAssertFalse(NativeLayerRule.retry(failedAt: at, pageAt: nil))
        XCTAssertTrue(NativeLayerRule.retry(failedAt: nil, pageAt: at))
        XCTAssertFalse(NativeLayerRule.retry(failedAt: nil, pageAt: nil))
    }

    func testAKeptModelOlderThanThePageWaitsForItsRefetchUnlessTheScreenIsUp() {
        let later = "2026-12-03T01:00:05.000Z"
        XCTAssertEqual(NativeLayerRule.awaiting(.ready(at: at), pageAt: later, showing: false), .loading)
        XCTAssertEqual(NativeLayerRule.decide(path: "/", router: dashboardOnly, model: NativeLayerRule.awaiting(.ready(at: at), pageAt: later, showing: false), showing: false), .wait(id: "dashboard"))
        XCTAssertEqual(NativeLayerRule.awaiting(.ready(at: at), pageAt: later, showing: true), .ready(at: at))
        XCTAssertEqual(NativeLayerRule.awaiting(.ready(at: at), pageAt: at, showing: false), .ready(at: at))
        XCTAssertEqual(NativeLayerRule.awaiting(.ready(at: at), pageAt: nil, showing: false), .ready(at: at))
        XCTAssertEqual(NativeLayerRule.awaiting(.failed, pageAt: later, showing: false), .failed)
        XCTAssertEqual(NativeLayerRule.awaiting(.none, pageAt: later, showing: false), .none)
    }

    func testASignedOutRefetchLowersTheScreenWhateverThePageIs() {
        XCTAssertEqual(NativeLayerRule.afterFailedRefetch(model: .ready(at: at), pageAt: at, signedOut: true), .failed)
        XCTAssertEqual(NativeLayerRule.afterFailedRefetch(model: .ready(at: at), pageAt: at, signedOut: false), .ready(at: at))
    }

    func testTheColdLaunchIntroFollowsThePagesOwnClock() {
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        let leaving = Date(timeIntervalSince1970: 1_799_999_999.85)
        let heard = Date(timeIntervalSince1970: 1_799_999_999.0)
        // `leavingAt` known: that moment, whether or not `opened` was heard.
        XCTAssertEqual(NativeLayerRule.coldIntroOrigin(screenUp: true, started: false, leavingAt: 1_799_999_999_850, openedHeardAt: nil), leaving)
        XCTAssertEqual(NativeLayerRule.coldIntroOrigin(screenUp: true, started: false, leavingAt: 1_799_999_999_850, openedHeardAt: heard), leaving)
        // `opened` heard without a `leavingAt`: that moment less the page's leaving-to-opened time.
        XCTAssertEqual(NativeLayerRule.coldIntroOrigin(screenUp: true, started: false, leavingAt: nil, openedHeardAt: heard), heard.addingTimeInterval(-Timing.leave))
        // The cover lifted at the failsafe, the page not opened, no `leavingAt`: no origin (the value waits, as the page's does).
        XCTAssertNil(NativeLayerRule.coldIntroOrigin(screenUp: true, started: false, leavingAt: nil, openedHeardAt: nil))
        // Then `leavingAt` arrives: that is the origin.
        XCTAssertEqual(NativeLayerRule.coldIntroOrigin(screenUp: true, started: false, leavingAt: 1_799_999_999_850, openedHeardAt: nil), leaving)
        // The screen not up yet: nothing, however the page stands.
        XCTAssertNil(NativeLayerRule.coldIntroOrigin(screenUp: false, started: false, leavingAt: 1_799_999_999_850, openedHeardAt: heard))
        // Once started, a later message (a `leavingAt`, an `opened`) moves nothing.
        XCTAssertNil(NativeLayerRule.coldIntroOrigin(screenUp: true, started: true, leavingAt: 1_799_999_990_000, openedHeardAt: now))
    }

    func testAnInAppIntroNeedsANewDataDateWhileTheScreenShows() {
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        // A new data date and `play` gaining `intro` on a screen that is up: now.
        XCTAssertEqual(NativeLayerRule.inAppIntroOrigin(allowed: true, wasPlaying: false, nowPlaying: true, dateChanged: true, now: now), now)
        // The cold launch's own `play` arriving late (the date has not changed): no new intro, whatever the timing.
        XCTAssertNil(NativeLayerRule.inAppIntroOrigin(allowed: true, wasPlaying: false, nowPlaying: true, dateChanged: false, now: now))
        // The same line handed over again, `play` unchanged: no new intro.
        XCTAssertNil(NativeLayerRule.inAppIntroOrigin(allowed: true, wasPlaying: true, nowPlaying: true, dateChanged: true, now: now))
        // Before the launch's intro has started.
        XCTAssertNil(NativeLayerRule.inAppIntroOrigin(allowed: false, wasPlaying: false, nowPlaying: true, dateChanged: true, now: now))
    }

    func testAPageWithoutARenderInstantKeepsTheDashboardsLast() {
        // The dashboard at A, then Holdings (no `at`), then the dashboard rendered anew at B: B is new.
        let away = NativeLayerRule.renderChanged(last: "A", now: nil)
        XCTAssertFalse(away.changed)
        XCTAssertEqual(away.keep, "A")
        let back = NativeLayerRule.renderChanged(last: away.keep, now: "B")
        XCTAssertTrue(back.changed)
        XCTAssertEqual(back.keep, "B")
        // The same render handed over again, and the first one heard: not new.
        XCTAssertFalse(NativeLayerRule.renderChanged(last: "B", now: "B").changed)
        XCTAssertFalse(NativeLayerRule.renderChanged(last: nil, now: "A").changed)
    }

    func testTheIntroStartsWhereThePageLeavesItsOpeningScreenNotWhereTheMessageArrives() {
        let now = Date(timeIntervalSince1970: 1_800_000_000)
        // The page said when its opening screen began to leave, 0.15 s before the message came: that is the origin.
        XCTAssertEqual(NativeLayerRule.introOrigin(opened: false, leavingAt: 1_799_999_999_850, now: now), Date(timeIntervalSince1970: 1_799_999_999.85))
        XCTAssertEqual(NativeLayerRule.introOrigin(opened: true, leavingAt: 1_799_999_999_850, now: now), Date(timeIntervalSince1970: 1_799_999_999.85))
        // Opened without a `leavingAt` (a page from before, or no opening screen): now. Still opening: not yet.
        XCTAssertEqual(NativeLayerRule.introOrigin(opened: true, leavingAt: nil, now: now), now)
        XCTAssertEqual(NativeLayerRule.introOrigin(opened: nil, leavingAt: nil, now: now), now)
        XCTAssertNil(NativeLayerRule.introOrigin(opened: false, leavingAt: nil, now: now))
    }
}
