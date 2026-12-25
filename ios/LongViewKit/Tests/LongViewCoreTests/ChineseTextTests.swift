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

    /// A monospaced measure: ten points a character, so a room of 55 holds five.
    private func lines(_ text: String, room: CGFloat = 55, lead: CGFloat = 0) -> [String] { text.anywhereLines(room: room, lead: lead) { CGFloat($0.count) * 10 } }

    func testAnywhereKeepsAWordThatFitsOnItsLine() {
        XCTAssertEqual(lines("AB CD"), ["AB CD"])
        XCTAssertEqual(lines("ABCDE"), ["ABCDE"])
    }

    func testAnywhereMovesAWordThatDoesNotFitDownWhole() {
        XCTAssertEqual(lines("AB CDEF"), ["AB", "CDEF"])
        XCTAssertEqual(lines("AB CD EFG"), ["AB CD", "EFG"])
    }

    func testAnywhereBreaksAWordWiderThanALineAtAnyCharacter() {
        XCTAssertEqual(lines("AB CDEFGHIJKL"), ["AB", "CDEFG", "HIJKL"])
        XCTAssertEqual(lines("QQQQQQQ"), ["QQQQQ", "QQ"])
    }

    func testAnywhereBreaksBetweenHanCharactersAndKeepsAClosingMarkWithItsCharacter() {
        XCTAssertEqual(lines("風險值很高嗎"), ["風險值很高", "嗎"])
        XCTAssertEqual(lines("風險值很很，高"), ["風險值很", "很，高"])
    }

    /// A measure that is not additive: the pair `A,` is kerned 3 closer, the pair `QQ` 3 apart. WebKit tests the width of the whole line, so `0A,` fits where its letters' sum does not,
    /// and `QQ` breaks where the sum fits.
    func testAnywhereMeasuresTheWholeLineNotTheSumOfItsCharacters() {
        func kerned(_ text: String) -> CGFloat { CGFloat(text.count) * 10 - (text.contains("A,") ? 3 : 0) + (text.contains("QQ") ? 3 : 0) }
        XCTAssertEqual("0A,".anywhereLines(room: 28, width: kerned), ["0A,"])
        XCTAssertEqual("QQ".anywhereLines(room: 22, width: kerned), ["Q", "Q"])
    }

    func testAnywhereLeavesTheFirstLineEmptyWhenAUnitDoesNotFitBesideTheLead() {
        XCTAssertEqual(lines("AB", lead: 30), ["AB"])
        XCTAssertEqual(lines("ABCD", lead: 30), ["", "ABCD"])
    }

    func testAWordWiderThanTheRoomRunsPastItWholeAndNoLineStartsWithAClosingMark() {
        XCTAssertEqual("取 12345 倍".wordLines(room: 35) { CGFloat($0.count) * 10 }, ["取", "12345", "倍"])
        XCTAssertEqual("取價），股".wordLines(room: 25) { CGFloat($0.count) * 10 }, ["取", "價），", "股"])
        XCTAssertEqual("取 AB CD".wordLines(room: 55) { CGFloat($0.count) * 10 }, ["取 AB", "CD"])
        XCTAssertEqual("取1.645倍config".wordLines(room: 25) { CGFloat($0.count) * 10 }, ["取", "1.645", "倍", "config"])
        XCTAssertEqual("（2.6%）".wordLines(room: 10) { CGFloat($0.count) * 10 }, ["（2.6%）"])
    }
}
