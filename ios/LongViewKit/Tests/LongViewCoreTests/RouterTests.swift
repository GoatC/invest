import XCTest
@testable import LongViewCore

final class RouterTests: XCTestCase {
    private struct RouteCase: Decodable { let pattern: String; let path: String; let params: [String: String]? }

    func testMatchesEveryCaseAsTypeScriptDoes() throws {
        let cases = try JSONDecoder().decode([RouteCase].self, from: fixture("routes"))
        XCTAssertGreaterThan(cases.count, 5)
        for item in cases {
            XCTAssertEqual(matchPattern(item.pattern, item.path), item.params, "\(item.pattern) \(item.path)")
        }
    }

    private let screens = [NativeScreenRef(id: "dashboard", pattern: "/"), NativeScreenRef(id: "holding", pattern: "/holdings/[id]")]
    private let available = [NativeScreenRef(id: "dashboard", pattern: "/"), NativeScreenRef(id: "holding", pattern: "/holdings/[id]"), NativeScreenRef(id: "holdings", pattern: "/holdings")]

    func testDrawsNativelyOnlyWhatIsBuiltAndSwitchedOn() {
        let router = NativeRouter(built: ["dashboard"], screens: screens, available: available)
        XCTAssertEqual(router.screen(for: "/?via=push")?.id, "dashboard")
        XCTAssertNil(router.screen(for: "/holdings/7"), "switched on but not in this build")
        XCTAssertNil(router.screen(for: "/holdings"), "built nowhere, switched on nowhere")
    }

    func testGivesTheParams() {
        let router = NativeRouter(built: ["dashboard", "holding"], screens: screens, available: available)
        XCTAssertEqual(router.screen(for: "/holdings/7")?.params, ["id": "7"])
    }

    func testDebugOverrides() {
        XCTAssertNil(NativeRouter(built: ["dashboard"], screens: screens, available: available, override: .web).screen(for: "/"))
        XCTAssertEqual(NativeRouter(built: ["holdings"], screens: [], available: available, override: .all).screen(for: "/holdings")?.id, "holdings")
        XCTAssertNil(NativeRouter(built: ["dashboard", "holding"], screens: screens, available: available, override: .only(["holding"])).screen(for: "/"))
    }

    func testReadsTheOverrideFromItsLaunchArgument() {
        XCTAssertEqual(NativeRouter.Override(argument: nil), .config)
        XCTAssertEqual(NativeRouter.Override(argument: "all"), .all)
        XCTAssertEqual(NativeRouter.Override(argument: "web"), .web)
        XCTAssertEqual(NativeRouter.Override(argument: "dashboard,holding"), .only(["dashboard", "holding"]))
    }
}
