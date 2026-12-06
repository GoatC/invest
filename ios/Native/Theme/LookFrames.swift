import SwiftUI

/// DEBUG only: where each marked part of a native screen sits, so ios/tests/fidelity.sh can set the frames against the web page's dump.
/// A part is marked `.lookFrame("card")`; its frame (pt, in the coordinates of the scroll content, which the screen names `lookContent`
/// with `.lookContentSpace()`, the same as the web dump's document coordinates) is kept while the part is on screen and written by the
/// look run's `dump` step as `frames-N.json`. In Release `lookFrame` is a no-op and nothing else here exists.
///
/// | kind | the web dump's `sel` |
/// | card | `section.card` |
/// | head | `section.card > h2` (the card's head row) |
/// | text | a text box: its leaf element with `text` (matched by position, the model's strings are not kept here) |
/// | row | `tr` of a row-card table |
/// | cell | `td` / `th` of a plain table (the cell's whole box, padding and rule included); kept after it scrolls away, the run scrolls the whole page |
/// | poster | `section.hero`; poster-texts: `div.hero-body`; poster-chart: `div.hero-chart` |
#if DEBUG
@MainActor
final class LookFrames {
    static let shared = LookFrames()
    struct Entry { let kind: String; let frame: CGRect }
    private var entries: [UUID: Entry] = [:]

    func set(_ id: UUID, _ kind: String, _ frame: CGRect) { entries[id] = Entry(kind: kind, frame: frame) }
    func remove(_ id: UUID) { entries[id] = nil }

    /// The marked parts, top to bottom, as JSON, with the screen's content height (fidelity.sh reads how many screens the native page runs to).
    func json(contentHeight: CGFloat) -> Data? {
        let rows = entries.values.sorted { ($0.frame.minY, $0.frame.minX) < ($1.frame.minY, $1.frame.minX) }.map {
            ["kind": $0.kind, "x": $0.frame.minX, "y": $0.frame.minY, "w": $0.frame.width, "h": $0.frame.height] as [String: Any]
        }
        return try? JSONSerialization.data(withJSONObject: ["frames": rows, "contentHeight": contentHeight], options: [.sortedKeys])
    }
}

/// The fidelity run's timestamps (Documents/look/stamps.log: `<name> <epoch milliseconds>`): the page's own and the native screen's, in one launch.
enum LookStamp {
    static func note(_ name: String, at ms: Double? = nil) {
        let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("look")
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let line = Data("\(name) \(Int(ms ?? Date().timeIntervalSince1970 * 1000))\n".utf8)
        let url = folder.appendingPathComponent("stamps.log")
        if let handle = try? FileHandle(forWritingTo: url) {
            handle.seekToEndOfFile()
            handle.write(line)
            try? handle.close()
        } else {
            try? line.write(to: url)
        }
    }
}

private struct LookFrame: ViewModifier {
    let kind: String
    @State private var id = UUID()

    func body(content: Content) -> some View {
        content
            .onGeometryChange(for: CGRect.self) { $0.frame(in: .named("lookContent")) } action: { LookFrames.shared.set(id, kind, $0) }
            .onDisappear { if kind != "cell" { LookFrames.shared.remove(id) } }
    }
}

extension View {
    /// The look script's `tapax` presses only controls marked `look-fold` or `look-tab` (ShellViewController.axPressable).
    func lookID(_ id: String) -> some View { accessibilityIdentifier(id) }
    func lookFrame(_ kind: String) -> some View { modifier(LookFrame(kind: kind)) }
    func lookContentSpace() -> some View { coordinateSpace(.named("lookContent")) }
}
#else
extension View {
    func lookID(_ id: String) -> some View { self }
    func lookFrame(_ kind: String) -> some View { self }
    func lookContentSpace() -> some View { self }
}
#endif
