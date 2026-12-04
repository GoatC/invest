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
}
