import Foundation
import LongViewCore
import UIKit

/// One tab of the bar, as the page names it (lib/shell.ts): the path of its page, or "more".
struct ShellTab: Equatable {
    let key: String
    let title: String

    static let more = "more"

    /// Shown until the page has sent its own list: the same five, so nothing moves when it does.
    static let fallback: [ShellTab] = [
        ShellTab(key: "/holdings", title: "持倉"),
        ShellTab(key: "/performance", title: "績效"),
        ShellTab(key: "/", title: "儀表板"),
        ShellTab(key: "/allocation", title: "配置"),
        ShellTab(key: more, title: "更多"),
    ]

    /// The tab chosen when the app opens: the dashboard, which the site opens on.
    static let home = "/"

    /// The system symbol for a tab. A tab the page adds later gets a plain mark until one is chosen here.
    var symbol: String {
        switch key {
        case "/holdings": return "list.bullet.rectangle"
        case "/performance": return "chart.line.uptrend.xyaxis"
        case "/": return "house"
        case "/allocation": return "chart.pie"
        case ShellTab.more: return "ellipsis"
        default: return "circle"
        }
    }
}

/// A control of the page lent to the navigation bar (lib/shell.ts `ShellAction`).
struct ShellAction: Equatable {
    let key: String
    /// An SF Symbol's name.
    let symbol: String
    let label: String
    /// A page of the site to open in a sheet instead of pressing the page's control (proposal G05).
    let sheet: String?
    /// The page's ⓘ text, shown in a sheet of the shell's own (proposals G02 and G05).
    let info: String?
    /// At the bar's left edge instead of its right (the dashboard's 帳號, Ink design 2026-11-18).
    let leading: Bool
    /// The button opens a menu of these instead (Holdings' ＋, Hugo's choice D02, 2026-11-24).
    let menu: [ShellAction]

    init?(_ action: [String: Any]) {
        guard let key = action["key"] as? String, let symbol = action["symbol"] as? String else { return nil }
        self.key = key
        self.symbol = symbol
        label = action["label"] as? String ?? key
        sheet = action["sheet"] as? String
        info = action["info"] as? String
        leading = (action["placement"] as? String) == "leading"
        menu = (action["menu"] as? [[String: Any]] ?? []).compactMap(ShellAction.init)
    }
}

/// The top of the page, which the navigation bar draws (lib/shell.ts `ShellTop`; proposal G02).
struct ShellTop: Equatable {
    /// The large title; nil on the dashboard, whose poster is the top of the screen.
    let title: String?
    let lightStatusBar: Bool
    let back: Bool
    let actions: [ShellAction]
    /// The page's row of sub-tabs, drawn as a segmented control (proposal G03); empty for none.
    let segments: [String]
    let segment: Int

    init?(_ body: Any?) {
        guard let fields = body as? [String: Any] else { return nil }
        title = (fields["title"] as? String).flatMap { $0.isEmpty ? nil : $0 }
        lightStatusBar = (fields["statusBar"] as? String) == "light"
        back = fields["back"] as? Bool ?? false
        actions = (fields["actions"] as? [[String: Any]] ?? []).compactMap(ShellAction.init)
        let row = fields["segments"] as? [String: Any]
        segments = row?["labels"] as? [String] ?? []
        segment = row?["current"] as? Int ?? 0
    }
}

/// What waits on Hugo (lib/shell.ts `ShellNext`; proposal G04): the first in-app banner.
struct ShellNext: Equatable {
    let text: String
    let href: String
    let more: Int
    let later: Bool
    /// Something to act on, rather than something to know.
    let act: Bool

    init?(_ body: Any?) {
        guard let fields = body as? [String: Any], let text = fields["text"] as? String, let href = fields["href"] as? String else { return nil }
        self.text = text
        self.href = href
        more = fields["more"] as? Int ?? 0
        later = fields["later"] as? Bool ?? false
        act = (fields["tone"] as? String) == "act"
    }
}

/// The data toast while it shows (lib/shell.ts `ShellToast`): its tile as the screen model's alert tile, whether it fades out, and its close button.
struct ShellToast: Equatable {
    let tiles: AlertTiles
    let leaving: Bool
    let closeLabel: String
    let closeA11y: String

    init?(_ value: Any?) {
        guard let fields = value as? [String: Any], let tile = fields["tile"] as? [String: Any], let tone = tile["tone"] as? String,
              let close = fields["close"] as? [String: Any], let closeLabel = close["label"] as? String, let closeA11y = close["a11y"] as? String,
              let data = try? JSONSerialization.data(withJSONObject: ["tone": tone, "items": [tile]]),
              let tiles = try? JSONDecoder().decode(AlertTiles.self, from: data)
        else { return nil }
        self.tiles = tiles
        self.closeLabel = closeLabel
        self.closeA11y = closeA11y
        leaving = fields["leaving"] as? Bool ?? false
    }
}

/// What the page tells the shell each time it changes (lib/shell.ts `ShellState`, version 1).
struct ShellState: Equatable {
    let signedIn: Bool
    let path: String
    /// The tab the page belongs to; nil on a page of none (the bar keeps its choice).
    let tab: String?
    let tabs: [ShellTab]
    /// Nil from a page that does not send it yet: the navigation bar stays empty.
    let top: ShellTop?
    /// Nil when nothing waits, or from a page that does not send it yet.
    let next: ShellNext?
    /// False while the app is still opening (every page one tap away being fetched): the launch cover
    /// stays over everything until then. Nil from a page that does not say.
    let opened: Bool?
    /// While the app opens, how far it is, 0 to 1: the cover grows the mark's line with it. Nil once opened,
    /// or from a page that does not say.
    let progress: Double?
    /// The appearance chosen on 帳號: "light", "dark" or "auto" (lib/theme.ts). Nil from a page that does not say.
    let theme: String?
    /// The instant the server rendered the page on screen (ISO); the native layer fetches its model again when it advances. Nil from a page that does not say.
    let at: String?
    /// The data toast while it shows; nil when none does.
    let toast: ShellToast?
    /// The one-time motions the page decided to play ("intro", "milestone"); empty when none or not said.
    let play: [String]
    /// A one-time motion is running on the poster now (not merely decided); false when not said.
    let playing: Bool
    /// The moment (epoch milliseconds) the opening screen began to leave: the page's one-time motions are released then, and the native intro's timeline starts at it. Nil until it has, or when not said.
    let leavingAt: Double?
    /// The page shows its tapped-link bar (`.link-pending`); the native screen over it draws the same.
    let pending: Bool

    /// Reads the body of a script message; nil for anything that is not a version 1 state.
    init?(message body: Any) {
        guard let fields = body as? [String: Any],
              (fields["v"] as? Int) == 1,
              let signedIn = fields["signedIn"] as? Bool,
              let path = fields["path"] as? String
        else { return nil }
        self.signedIn = signedIn
        self.path = path
        self.tab = fields["tab"] as? String
        let listed = (fields["tabs"] as? [[String: Any]] ?? []).compactMap { tab -> ShellTab? in
            guard let key = tab["key"] as? String, let title = tab["title"] as? String else { return nil }
            return ShellTab(key: key, title: title)
        }
        self.tabs = listed.isEmpty ? ShellTab.fallback : listed
        self.top = ShellTop(fields["top"])
        self.next = ShellNext(fields["next"])
        self.opened = fields["opened"] as? Bool
        self.progress = (fields["progress"] as? NSNumber)?.doubleValue
        self.theme = fields["theme"] as? String
        self.at = fields["at"] as? String
        self.toast = ShellToast(fields["toast"])
        self.play = fields["play"] as? [String] ?? []
        self.playing = fields["playing"] as? Bool ?? false
        self.leavingAt = (fields["leavingAt"] as? NSNumber)?.doubleValue
        self.pending = fields["pending"] as? Bool ?? false
    }
}

/// The appearance chosen in the app (lib/theme.ts), kept for the next launch so the bars are right from
/// the start: 淺色 unless 深色 or 自動 (the phone's own) was chosen.
enum Appearance {
    static let key = "longview.theme"

    static func style(_ choice: String?) -> UIUserInterfaceStyle {
        switch choice {
        case "dark": return .dark
        case "auto": return .unspecified
        default: return .light
        }
    }

    /// The style kept from the last time the page said, 淺色 before it ever has.
    static var stored: UIUserInterfaceStyle { style(UserDefaults.standard.string(forKey: key)) }
}

/// Where the site is: the host named in ios/Local.xcconfig (SITE_HOST), which is not in git.
enum Site {
    /// nil until Local.xcconfig names a host (docs/ios-app.md).
    static let root: URL? = {
        guard let host = (Bundle.main.object(forInfoDictionaryKey: "SiteHost") as? String)?.trimmingCharacters(in: .whitespaces),
              !host.isEmpty
        else { return nil }
        // A local server while developing; the site itself is always HTTPS.
        let scheme = host.hasPrefix("localhost") || host.hasPrefix("127.0.0.1") ? "http" : "https"
        return URL(string: "\(scheme)://\(host)/")
    }()

    /// Whether `url` is a page of the site (same host and port): those stay in the app.
    static func holds(_ url: URL) -> Bool {
        guard let root = root else { return false }
        return url.host == root.host && url.port == root.port && (url.scheme == root.scheme)
    }

    /// The address of a tab's page.
    static func page(_ path: String) -> URL? {
        guard let root = root else { return nil }
        return URL(string: path, relativeTo: root)?.absoluteURL
    }
}
