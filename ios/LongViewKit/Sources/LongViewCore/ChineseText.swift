import Foundation

extension Unicode.Scalar {
    /// Chinese: the ideographs, the CJK and full-width punctuation around them, the ellipsis. The one definition of "Chinese" in the screens: line breaking,
    /// the kern, and a table cell's min-content.
    public var isChinese: Bool { (0x2E80...0x9FFF).contains(value) || (0xF900...0xFAFF).contains(value) || (0xFF00...0xFFEF).contains(value) || value == 0x2026 }
}

extension String {
    /// The same text with a zero-width space between the Han characters a line may be split at. WebKit breaks between any two Han characters; SwiftUI breaks
    /// Chinese by word (`…黃燈，|覆蓋` where the page breaks `…黃燈，覆蓋|`). Kinsoku holds: no break before a closing mark (`。，、：）`), none after an opening
    /// bracket; a word joiner before a closing mark keeps it with what precedes it, a space or a Latin word included (`INTC：` is never split, which SwiftUI would after the Latin word).
    public var hanWrapped: String { hanWrapped(after: nil) }

    /// `hanWrapped` of a run that follows another: `previous` is the last character of what comes before it, so a closing mark that opens this run is joined to it too.
    public func hanWrapped(after before: Character?) -> String {
        let chars = (before.map { [$0] } ?? []) + Array(self)
        guard chars.count > 1 else { return self }
        var out = before == nil ? String(chars[0]) : ""
        for index in 1..<chars.count {
            let previous = chars[index - 1], next = chars[index]
            if Self.closing.contains(next) {
                out.append("\u{2060}")
            } else if Self.breakable(previous), Self.breakable(next), !Self.opening.contains(previous) {
                out.append("\u{200B}")
            }
            out.append(next)
        }
        return out
    }

    /// The runs WebKit never breaks inside, in order: a word of Latin letters, digits and symbols (`1.645`, `config`), a Han character with the closing marks that stay with it
    /// (`價），`), an opening bracket with what follows it. `space` is whether a space stood before it.
    private var runUnits: [(text: String, space: Bool)] {
        var units: [(text: String, space: Bool)] = [], run = "", last: Character?, glued = false, space = false, runSpace = false
        for character in hanWrapped {
            switch character {
            case " ", "\u{200B}":
                if !run.isEmpty { units.append((run, runSpace)) }
                run = ""; last = nil; space = space || character == " "
            case "\u{2060}": glued = true
            default:
                // A Han character and a word may be split from each other (except after an opening bracket, and before the closing mark `hanWrapped` joined).
                if let before = last, !glued, !Self.opening.contains(before), Self.breakable(before) != Self.breakable(character) { units.append((run, runSpace)); run = ""; space = false }
                if run.isEmpty { runSpace = space && !units.isEmpty; space = false }
                run.append(character); last = character; glued = false
            }
        }
        if !run.isEmpty { units.append((run, runSpace)) }
        return units
    }

    /// The lines WebKit makes of a text in a line room of `room`, greedily: a run goes on the line while the line with it, as `width` measures that whole string, is no wider than
    /// `room`; one that does not goes down whole, and a run wider than a line of its own stands alone and runs past the room (`1.645`, `config`), never broken.
    public func wordLines(room: CGFloat, width: (String) -> CGFloat) -> [String] {
        var lines: [String] = [], line = ""
        for unit in runUnits {
            let candidate = line.isEmpty ? unit.text : line + (unit.space ? " " : "") + unit.text
            if line.isEmpty || width(candidate) <= room { line = candidate } else { lines.append(line); line = unit.text }
        }
        if !line.isEmpty { lines.append(line) }
        return lines
    }

    /// The text's first stretch WebKit never breaks inside: up to the first space or Han character, and the closing marks right after it (`INTC：` of `INTC：尚無…`, whose
    /// colon may not start a line). Empty when the text starts with a space or a Han character.
    public var firstUnit: String {
        var unit = "", closed = false
        for character in self {
            let closing = Self.closing.contains(character)
            if character.isWhitespace || (closed && !closing) || (!closing && Self.breakable(character)) { break }
            closed = closing && !unit.isEmpty
            if closing && unit.isEmpty { break }
            unit.append(character)
        }
        return unit
    }

    /// The lines WebKit makes of a text under `overflow-wrap: anywhere`, greedily: a unit (a Latin word, or a Han character with the closing marks that stay with it, as
    /// `hanWrapped` joins them) goes on the line while the line with it, as `width` measures that whole string, is no wider than `room`; one that does not goes down whole, and a
    /// unit wider than a line of its own is broken at any character. `lead` is what already stands on the first line (the text before a note): a unit that does not fit
    /// beside it goes to the next line and the first stays empty.
    public func anywhereLines(room: CGFloat, lead: CGFloat = 0, width: (String) -> CGFloat) -> [String] {
        var units: [(text: String, space: Bool)] = []
        var space = false, split = false, glue = false
        for character in hanWrapped {
            switch character {
            case " ": space = true
            case "\u{200B}": split = true
            case "\u{2060}": glue = true
            default:
                if units.isEmpty || (!glue && (split || space)) { units.append((String(character), space && !units.isEmpty)) }
                else { units[units.count - 1].text += (space ? " " : "") + String(character) }
                space = false; split = false; glue = false
            }
        }
        var lines: [String] = [], line = "", beside = lead
        func fits(_ candidate: String) -> Bool { beside + width(candidate) <= room }
        for unit in units {
            let candidate = line.isEmpty ? unit.text : line + (unit.space ? " " : "") + unit.text
            if fits(candidate) { line = candidate; continue }
            if !line.isEmpty || beside > 0 { lines.append(line); line = ""; beside = 0 }
            if fits(unit.text) { line = unit.text; continue }
            for character in unit.text {
                let more = line + String(character)
                if line.isEmpty || fits(more) { line = more } else { lines.append(line); line = String(character) }
            }
        }
        lines.append(line)
        return lines
    }

    private static let closing: Set<Character> = ["）", "」", "』", "〉", "》", "】", "〕", "］", "｝", "，", "。", "、", "；", "：", "！", "？", "．", "・", "…", "”", "’"]
    private static let opening: Set<Character> = ["（", "「", "『", "〈", "《", "【", "〔", "［", "｛", "“", "‘"]

    private static func breakable(_ c: Character) -> Bool { c.unicodeScalars.first?.isChinese ?? false }
}
