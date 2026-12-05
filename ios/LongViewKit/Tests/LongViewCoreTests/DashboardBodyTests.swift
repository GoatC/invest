import XCTest
@testable import LongViewCore

private struct Unread: Decodable, Sendable {}

final class DashboardBodyTests: XCTestCase {
    func testTheFixtureDecodesAsTheServerWritesIt() throws {
        let model = try JSONDecoder().decode(ScreenEnvelope<DashboardBody>.self, from: fixture("screen-dashboard"))
        XCTAssertEqual(model.shell.top.statusBar, "dark")
        XCTAssertEqual(model.shell.top.segments?.labels, ["本週", "波動警報"])
        XCTAssertEqual(model.shell.top.segments?.current, 0)
        let body = model.body
        XCTAssertEqual(body.poster.label, "總市值")
        XCTAssertEqual(body.poster.chart?.chart, "poster")
        XCTAssertEqual(body.rules?.tiles.items.first?.gauge, AlertGauge(value: 0.2, limit: 0.05, target: nil))
        XCTAssertEqual(body.donut.figure?.lenses.items.count, 3)
        XCTAssertEqual(body.donut.figure?.lenses.items.first?.slices.first?.card.holdings.first?.ticker, "VT")
        guard case .shown(let risk) = body.risk else { return XCTFail("risk should be shown") }
        XCTAssertFalse(risk.horizons.isEmpty)
        XCTAssertNotNil(risk.details.distribution?.histogram.bins.first)
        // A row's title cell the page writes as a <th> carries `header` (the correlations table); an ordinary cell does not.
        let correlations = risk.details.inputs?.correlations.content
        XCTAssertEqual(correlations?.rows.first?.cells.first?.header, true)
        XCTAssertEqual(correlations?.rows.first?.cells.dropFirst().first?.header, false)
        guard case .shown(let plan) = body.windfall.plan else { return XCTFail("windfall plan should be shown") }
        XCTAssertEqual(plan.text, "計畫 2/4 · 依排程進行 · 下一批 2027-03-01")
        XCTAssertFalse(plan.muted)
        XCTAssertEqual(body.direction, "redUp")
        XCTAssertEqual(body.donut.figure?.lenses.items.first?.slices.first?.color, "chart4")
        XCTAssertEqual(risk.info?.mark, "ⓘ")
        XCTAssertEqual(model.footer?.text, "本 App 用於輔助 Hugo 自己的決策，不構成投資建議。")
    }

    func testAnEnvelopeWithoutAFooterDecodes() throws {
        let model = try JSONDecoder().decode(ScreenEnvelope<Unread>.self, from: fixture("screen-sample"))
        XCTAssertNil(model.footer)
    }

    func testASectionDecodesByThePresenceOfUnavailable() throws {
        let json = #"{"unavailable":{"text":"示範無法讀取","a11y":"Demo unavailable"}}"#
        let section = try JSONDecoder().decode(ScreenSection<Say>.self, from: Data(json.utf8))
        XCTAssertEqual(section, .unavailable(Unavailable(text: "示範無法讀取", a11y: "Demo unavailable")))
        let shown = try JSONDecoder().decode(ScreenSection<Say>.self, from: Data(#"{"text":"文","a11y":"a"}"#.utf8))
        XCTAssertEqual(shown, .shown(Say(text: "文", a11y: "a")))
    }

    func testABodyIsTheDashboardOrTheProblem() throws {
        let json = #"{"problem":{"text":"示範讀取失敗","a11y":"Demo read failed","hint":{"text":"稍後再試","a11y":"Try later"}}}"#
        let body = try JSONDecoder().decode(DashboardScreen.self, from: Data(json.utf8))
        XCTAssertEqual(body, .problem(Problem(text: "示範讀取失敗", a11y: "Demo read failed", hint: Say(text: "稍後再試", a11y: "Try later"))))
        let model = try JSONDecoder().decode(ScreenEnvelope<DashboardScreen>.self, from: fixture("screen-dashboard"))
        guard case .dashboard(let dashboard) = model.body else { return XCTFail("fixture is a dashboard") }
        XCTAssertEqual(dashboard.poster.label, "總市值")
    }
}
