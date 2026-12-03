import XCTest
@testable import LongViewCore

final class ContractTests: XCTestCase {
    func testBootDecodesAsTheServerWritesIt() throws {
        let boot = try JSONDecoder().decode(NativeBoot.self, from: fixture("boot"))
        XCTAssertEqual(boot.v, 1)
        XCTAssertEqual(boot.tabs.map(\.key), ["/holdings", "/performance", "/", "/allocation", "more"])
        XCTAssertEqual(boot.screens, [NativeScreenRef(id: "dashboard", pattern: "/"), NativeScreenRef(id: "holding", pattern: "/holdings/[id]")])
        XCTAssertEqual(boot.available.map(\.id), ["dashboard", "holding"])
    }

    func testAScreenModelDecodesWithEveryPartOfTheShell() throws {
        struct Tile: Decodable, Equatable, Sendable { let id, label, value, tone: String }
        struct Body: Decodable, Equatable, Sendable { let title: String; let a11y: String; let tiles: [Tile]; let note: String? }
        let model = try JSONDecoder().decode(ScreenEnvelope<Body>.self, from: fixture("screen-sample"))
        XCTAssertEqual(model.screen, "dashboard")
        XCTAssertEqual(model.shell.tab, "/")
        XCTAssertNil(model.shell.top.title)
        XCTAssertEqual(model.shell.top.statusBar, "light")
        XCTAssertEqual(model.shell.top.actions.first?.placement, "leading")
        XCTAssertEqual(model.shell.top.actions.first?.sheet, "/account?sheet=account")
        XCTAssertEqual(model.shell.top.actions[1].menu?.first?.key, "trade")
        XCTAssertEqual(model.shell.top.actions[2].info, "說明文字")
        XCTAssertEqual(model.shell.top.segments, NativeSegments(labels: ["本週", "波動"], current: 0))
        XCTAssertEqual(model.shell.next?.more, 1)
        XCTAssertEqual(model.shell.next?.tone, "act")
        XCTAssertEqual(model.body.tiles, [Tile(id: "week", label: "本週", value: "+NT$1,234", tone: "up")])
        XCTAssertNil(model.body.note)
    }
}
