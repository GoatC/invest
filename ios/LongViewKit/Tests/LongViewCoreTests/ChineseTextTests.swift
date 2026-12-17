import XCTest
@testable import LongViewCore

final class ChineseTextTests: XCTestCase {
    private let zwsp = "\u{200B}", joiner = "\u{2060}"

    func testABreakOpportunityBetweenEveryTwoHanCharacters() {
        XCTAssertEqual("觀察清單".hanWrapped, "觀\(zwsp)察\(zwsp)清\(zwsp)單")
        XCTAssertEqual("abc".hanWrapped, "abc")
        XCTAssertEqual("A".hanWrapped, "A")
    }

    func testNoBreakAfterAnOpeningBracketAndNoneBeforeAClosingMark() {
        // （整 and 合） stay whole; the closing mark is joined to what precedes it.
        // A break may fall before the bracket, never inside `（整`.
        XCTAssertEqual("值（整個合）".hanWrapped, "值\(zwsp)（整\(zwsp)個\(zwsp)合\(joiner)）")
        XCTAssertEqual("，".hanWrapped, "，")
    }

    func testALatinWordKeepsItsColon() {
        // `INTC：` on a line of its own, never `INTC` then `：…` (the watchlist at AX5).
        XCTAssertEqual("INTC：尚無".hanWrapped, "INTC\(joiner)：\(zwsp)尚\(zwsp)無")
        // After a space too: WebKit allows no break before a closing mark whatever comes before it (a break after the space would leave `：尚` to start a line).
        XCTAssertEqual("A ：".hanWrapped, "A \(joiner)：")
    }

    func testAClosingMarkAtTheStartOfARunIsJoinedToTheRunBefore() {
        // The watchlist's runs: the ticker, a space, then `：尚無…`; each run is wrapped alone, so the mark that opens one is joined to the last character of the one before.
        XCTAssertEqual("：尚無".hanWrapped(after: " "), "\(joiner)：\(zwsp)尚\(zwsp)無")
        XCTAssertEqual("：尚無".hanWrapped(after: nil), "：\(zwsp)尚\(zwsp)無")
        XCTAssertEqual("尚無".hanWrapped(after: "："), "\(zwsp)尚\(zwsp)無") // the seam is a break opportunity, as inside a run
    }

    func testTheFirstUnitIsTheWordWithItsClosingMarks() {
        XCTAssertEqual("INTC：尚無".firstUnit, "INTC：")
        XCTAssertEqual("INTC 尚無".firstUnit, "INTC")
        XCTAssertEqual("尚無".firstUnit, "")
        XCTAssertEqual("：尚".firstUnit, "")
        XCTAssertEqual("AB）」C".firstUnit, "AB）」")
    }

    func testTheBreakCharactersAreNotInThePlainText() {
        XCTAssertEqual("週三".hanWrapped.replacingOccurrences(of: zwsp, with: "").replacingOccurrences(of: joiner, with: ""), "週三")
    }
}
