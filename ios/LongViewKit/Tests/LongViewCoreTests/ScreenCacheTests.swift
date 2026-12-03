import XCTest
@testable import LongViewCore

final class ScreenCacheTests: XCTestCase {
    func testKeepsAModelAsLongAsTheWebAppKeepsAPage() async {
        let cache = ScreenCache()
        let start = Date(timeIntervalSince1970: 1_000_000)
        await cache.put("/", Data("a".utf8), at: start)
        let soon = await cache.get("/", at: start.addingTimeInterval(Timing.keep - 1))
        XCTAssertEqual(soon, Data("a".utf8))
        let late = await cache.get("/", at: start.addingTimeInterval(Timing.keep))
        XCTAssertNil(late)
    }

    func testDropsThePathsASaveTouched() async {
        let cache = ScreenCache()
        let now = Date()
        await cache.put("/", Data("a".utf8), at: now)
        await cache.put("/holdings", Data("b".utf8), at: now)
        await cache.drop(["/holdings"])
        let paths = await cache.paths
        XCTAssertEqual(paths, ["/"])
    }

    func testRefreshesOnReturnAfterTheWebAppsResumeTime() {
        XCTAssertFalse(ScreenCache.refreshOnResume(away: Timing.resume - 1))
        XCTAssertTrue(ScreenCache.refreshOnResume(away: Timing.resume))
    }
}
