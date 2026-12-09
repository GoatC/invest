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
        // After a space the mark is left alone.
        XCTAssertEqual("A ：".hanWrapped, "A ：")
    }

    func testTheBreakCharactersAreNotInThePlainText() {
        XCTAssertEqual("週三".hanWrapped.replacingOccurrences(of: zwsp, with: "").replacingOccurrences(of: joiner, with: ""), "週三")
    }
}
