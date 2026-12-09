import Foundation

extension Unicode.Scalar {
    /// Chinese: the ideographs, the CJK and full-width punctuation around them, the ellipsis. The one definition of "Chinese" in the screens: line breaking,
    /// the kern, and a table cell's min-content.
    public var isChinese: Bool { (0x2E80...0x9FFF).contains(value) || (0xF900...0xFAFF).contains(value) || (0xFF00...0xFFEF).contains(value) || value == 0x2026 }
}

extension String {
    /// The same text with a zero-width space between the Han characters a line may be split at. WebKit breaks between any two Han characters; SwiftUI breaks
    /// Chinese by word (`…黃燈，|覆蓋` where the page breaks `…黃燈，覆蓋|`). Kinsoku holds: no break before a closing mark (`。，、：）`), none after an opening
    /// bracket; a word joiner before a closing mark keeps it with what precedes it (`INTC：` is never split, which SwiftUI would after the Latin word).
    public var hanWrapped: String {
        let chars = Array(self)
        guard chars.count > 1 else { return self }
        var out = String(chars[0])
        for index in 1..<chars.count {
            let previous = chars[index - 1], next = chars[index]
            if Self.closing.contains(next) {
                if !previous.isWhitespace { out.append("\u{2060}") }
            } else if Self.breakable(previous), Self.breakable(next), !Self.opening.contains(previous) {
                out.append("\u{200B}")
            }
            out.append(next)
        }
        return out
    }

    private static let closing: Set<Character> = ["）", "」", "』", "〉", "》", "】", "〕", "］", "｝", "，", "。", "、", "；", "：", "！", "？", "．", "・", "…", "”", "’"]
    private static let opening: Set<Character> = ["（", "「", "『", "〈", "《", "【", "〔", "［", "｛", "“", "‘"]

    private static func breakable(_ c: Character) -> Bool { c.unicodeScalars.first?.isChinese ?? false }
}
