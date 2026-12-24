import SwiftUI
import UIKit
import WebKit
import LongViewCore

/// One place in the tab bar. It has no page of its own: the one web view moves into whichever is
/// chosen, so a tab opens from what the page already holds (components/preload.tsx on the web side).
/// Its navigation bar draws the top of the page on screen (proposal G02): the page's title as the
/// large title, which draws in to one line as the page scrolls, the controls the page lends as glass
/// buttons, and a back button on a page reached from inside another.
final class TabHost: UIViewController {
    /// Not `tab`: UIKit has a property of that name on every view controller.
    let place: ShellTab
    /// Called when the room the bars take from this place changes.
    var onInsets: (() -> Void)?
    /// The top last drawn, so the bar is built again only when it changes.
    private var drawn: ShellTop?
    private var drawnBell: Bell?
    /// The bell's first item tapped: open where it is done; 稍後再說: put it off.
    var onNext: (() -> Void)?
    var onLater: (() -> Void)?
    /// White text over the poster's colour (and the launch colour before the page has spoken); the system's own otherwise.
    private var lightStatusBar = true
    /// The page's row of sub-tabs (proposal G03), kept while the row stays the same so a choice slides its lens.
    private var segmented: UISegmentedControl?
    /// Called with the index of the sub-tab chosen in the segmented control.
    var onSegment: ((Int) -> Void)?

    init(tab: ShellTab) {
        self.place = tab
        super.init(nibName: nil, bundle: nil)
        tabBarItem = UITabBarItem(title: tab.title, image: UIImage(systemName: tab.symbol), selectedImage: nil)
        navigationItem.largeTitleDisplayMode = .never
    }

    override var preferredStatusBarStyle: UIStatusBarStyle { lightStatusBar ? .lightContent : .default }

    /// Draws `top` in the navigation bar; `run` answers a button (the page's control, or a sheet), `back`
    /// goes back a page. True when the title changed: a new page.
    @discardableResult
    func draw(_ top: ShellTop?, bell: Bell?, run: @escaping (ShellAction) -> Void, back: @escaping () -> Void) -> Bool {
        guard top != drawn || bell != drawnBell else { return false }
        let newTitle = top?.title != drawn?.title
        drawn = top
        drawnBell = bell
        navigationItem.title = top?.title
        // One line, centred, on every page: no large title under the buttons' row.
        navigationItem.largeTitleDisplayMode = .never
        // The page lists its controls left to right; the bar fills from the right edge in.
        let button = { (action: ShellAction) -> UIBarButtonItem in
            let image = UIImage(systemName: action.symbol)
            let item = action.menu.isEmpty
                ? UIBarButtonItem(image: image, primaryAction: UIAction { _ in run(action) })
                : UIBarButtonItem(image: image, menu: UIMenu(children: action.menu.map { entry in UIAction(title: entry.label, image: UIImage(systemName: entry.symbol)) { _ in run(entry) } }))
            item.accessibilityLabel = action.label
            return item
        }
        let actions = top?.actions ?? []
        // What waits on Hugo rides on the page's own bell (the dashboard's), or on a bell of its own.
        let ringing = { (bell: Bell, settings: ShellAction?) -> UIBarButtonItem in
            var items: [UIMenuElement] = [UIAction(title: bell.text, image: UIImage(systemName: bell.act ? "exclamationmark.circle" : "info.circle"), attributes: bell.tappable ? [] : [.disabled]) { [weak self] _ in self?.onNext?() }]
            if bell.later { items.append(UIAction(title: "稍後再說", image: UIImage(systemName: "clock")) { [weak self] _ in self?.onLater?() }) }
            if let settings = settings { items.append(UIAction(title: String(settings.label.split(separator: " ").first ?? ""), image: UIImage(systemName: "gearshape")) { _ in run(settings) }) }
            let item = UIBarButtonItem(image: UIImage(systemName: "bell"), menu: UIMenu(children: items))
            item.badge = .count(bell.count)
            item.accessibilityLabel = "提醒 \(bell.count) 則 Reminders"
            return item
        }
        var right = actions.filter { !$0.leading }.reversed().map { action in
            bell != nil && action.key == "notifications" ? ringing(bell!, action) : button(action)
        }
        if let bell = bell, !actions.contains(where: { $0.key == "notifications" }) { right.append(ringing(bell, nil)) }
        navigationItem.rightBarButtonItems = right
        if top?.back == true {
            let item = UIBarButtonItem(image: UIImage(systemName: "chevron.backward"), primaryAction: UIAction { _ in back() })
            item.accessibilityLabel = "返回 Back"
            navigationItem.leftBarButtonItems = [item]
        } else {
            // A control the page puts at the left edge (the dashboard's 帳號); a back button takes that place when there is one.
            navigationItem.leftBarButtonItems = actions.filter { $0.leading }.map(button)
        }
        drawSegments(top)
        let light = top?.lightStatusBar ?? true
        if light != lightStatusBar {
            lightStatusBar = light
            setNeedsStatusBarAppearanceUpdate()
        }
        return newTitle
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("not used")
    }

    /// Behind the page: the launch colour until the page has drawn, then the grouped grey of the page's own ground.
    static var ground: UIColor = launchGround

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = TabHost.ground
    }

    /// The row of sub-tabs as iOS's segmented control in the middle of the one-line bar, in place of
    /// the title (as the Phone app's Recents); every sub-tab in one control, Allocation's five too. A
    /// page without sub-tabs shows its title there.
    private func drawSegments(_ top: ShellTop?) {
        guard let top = top, top.segments.count > 1 else {
            segmented = nil
            navigationItem.largeSubtitleView = nil
            navigationItem.titleView = nil
            return
        }
        let labels = (0..<(segmented?.numberOfSegments ?? 0)).map { segmented?.titleForSegment(at: $0) ?? "" }
        let control: UISegmentedControl
        if let kept = segmented, labels == top.segments {
            control = kept
        } else {
            control = UISegmentedControl(items: top.segments)
            control.apportionsSegmentWidthsByContent = true
            control.addAction(UIAction { [weak self, weak control] _ in
                guard let index = control?.selectedSegmentIndex, index >= 0 else { return }
                self?.onSegment?(index)
            }, for: .valueChanged)
            segmented = control
        }
        if control.selectedSegmentIndex != top.segment { control.selectedSegmentIndex = top.segment }
        navigationItem.largeSubtitleView = nil
        navigationItem.titleView = control
    }

    override func viewSafeAreaInsetsDidChange() {
        super.viewSafeAreaInsetsDidChange()
        onInsets?()
    }
}

/// A place's navigation stack: one page deep, its bar of one line drawing the top of the page.
/// The status bar's colour is the place's own (white over the poster, the system's elsewhere).
final class PlaceNavigation: UINavigationController {
    init(host: TabHost) {
        super.init(rootViewController: host)
        navigationBar.prefersLargeTitles = false
        tabBarItem = host.tabBarItem
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("not used")
    }

    override var childForStatusBarStyle: UIViewController? { topViewController }
}

/// The whole app: the system's tab bar (Liquid Glass, drawn by iOS) over one web view showing the
/// site. The page says which tab it belongs to and which tabs there are (lib/shell.ts); a tap on a
/// tab asks the page to open it (components/shell-bridge.tsx).
final class ShellViewController: UITabBarController {
    private var hosts: [TabHost] = []
    /// What the page last said.
    private var state: ShellState?
    /// The last main-frame page asked for, to try again after a failure.
    private var asked: URL?
    /// The room at the foot last told to the page, in points; -1 when a new page has not been told.
    private var saidBottom: CGFloat = -1
    /// The room the navigation bar takes with its large title, last told to the page (--shell-top); -1 when not yet told.
    private var saidTop: CGFloat = -1
    /// Where the thing waiting on the bell is done (a path of the site); nil while nothing waits there to be tapped.
    private var nextPath: String?
    /// What the bar's bell shows (proposal G01); nil while nothing waits.
    private var bell: Bell?
    /// A new page whose large title waits for the page to be back at its top (the page scrolls there just after it says it is new).
    private var titleWaits = false
    /// While the page is pulled a point to bring the large title out (expandIfDrawnIn).
    private var expanding = false
    private var scrollWatch: NSKeyValueObservation?
    private let cover = CoverView()
    /// The native screens over the web view (docs/prd/12-native-app.md); nil until the site's host is known.
    private let native: NativeLayer? = Site.root.map { root in
        #if DEBUG
        let override = NativeRouter.Override(argument: UserDefaults.standard.string(forKey: "LVNative"))
        #else
        let override = NativeRouter.Override.config
        #endif
        return NativeLayer(root: root, override: override)
    }
    /// When the app last went to the background, to know how long it was away.
    private var leftAt: Date?
    private let notice = NoticeView()
    /// Scheduling the reminders, one list after another, so an older list never lands over a newer one.
    private var scheduling: Task<Void, Never>?
    private weak var popup: UIViewController?
    private weak var popupWeb: WKWebView?
    /// The page a glass button opened in a sheet (proposal G05); it stays there until it is done.
    private weak var sheetWeb: WKWebView?

    private lazy var web: WKWebView = {
        let configuration = WKWebViewConfiguration()
        // Cookies kept on the phone: signed in once, the session lasts through restarts and through
        // installing the app again over itself each week.
        configuration.websiteDataStore = .default()
        configuration.defaultWebpagePreferences.preferredContentMode = .mobile
        let content = WKUserContentController()
        // The mark the page's style sheet reads (globals.css `html[data-shell]`), set before the page is read.
        // `data-shell-top`: this shell draws the top of the page itself (proposal G02), so the page draws no header of its own;
        // `data-shell-next`: it shows what waits above the tab bar (G04), so the page shows no banner;
        // `data-shell-segmented`: it draws the page's row of sub-tabs as a segmented control (G03);
        // `data-shell-info`: it shows the ⓘ beside the page's title as a glass button and its text in a sheet (G02, G05).
        content.addUserScript(WKUserScript(source: "document.documentElement.setAttribute('data-shell','ios');document.documentElement.setAttribute('data-shell-top','1');document.documentElement.setAttribute('data-shell-next','1');document.documentElement.setAttribute('data-shell-segmented','1');document.documentElement.setAttribute('data-shell-info','1');", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        #if DEBUG
        // The fidelity run's launch input (ios/tests/fidelity.sh): the appearance the page keeps in localStorage `theme`
        // (it ignores the phone's own), and, for a recorded launch, the one-time motions not yet played. Nothing is added without it.
        let launchEnv = ProcessInfo.processInfo.environment
        var prefs = ""
        if let theme = launchEnv["LOOK_THEME"], ["light", "dark"].contains(theme) { prefs += "localStorage.setItem('theme','\(theme)');" }
        if launchEnv["LOOK_FRESH"] == "1" { prefs += "localStorage.removeItem('longview.intro.date');localStorage.removeItem('longview.milestone.played');" }
        if !prefs.isEmpty { content.addUserScript(WKUserScript(source: "try{\(prefs)}catch(e){}", injectionTime: .atDocumentStart, forMainFrameOnly: true)) }
        // The page's own moment the opening screen starts to leave (`#splash.leaving`), stamped beside the native intro's (LookStamp), in look runs only (the observer adds some cost to the page it times, so the stamp has some bias).
        if launchEnv["LOOK_SCRIPT"] != nil { content.addUserScript(WKUserScript(source: "new MutationObserver(function(){var s=document.getElementById('splash');if(s&&s.classList.contains('leaving')){this.disconnect();webkit.messageHandlers.lookstamp.postMessage(Date.now())}}).observe(document,{subtree:true,attributes:true,attributeFilter:['class'],childList:true})", injectionTime: .atDocumentStart, forMainFrameOnly: true)) }
        content.add(self, name: "lookstamp")
        #endif
        content.add(self, name: "shell")
        content.add(self, name: "reminders")
        content.add(self, name: "haptic")
        // Charts the page hands over to be drawn with Swift Charts (NativeCharts.swift, components/native-charts.ts).
        content.add(self, name: "chart")
        configuration.userContentController = content

        let web = WKWebView(frame: .zero, configuration: configuration)
        web.navigationDelegate = self
        web.uiDelegate = self
        // The page runs to every edge and keeps clear of the bars itself (--shell-top, --shell-bottom).
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.allowsBackForwardNavigationGestures = true
        web.allowsLinkPreview = false
        // The launch colour until the page has drawn, not a white flash.
        web.isOpaque = false
        web.backgroundColor = launchGround
        web.scrollView.backgroundColor = launchGround
        #if DEBUG
        web.isInspectable = true
        #endif
        return web
    }()

    /// The charts the page handed over, drawn natively in its scrolling content.
    private lazy var charts: NativeCharts = {
        let charts = NativeCharts(scroll: web.scrollView)
        charts.onReport = { [weak self] json in self?.web.evaluateJavaScript("window.__shellReport=\(json)", completionHandler: nil) }
        charts.onSet = { [weak self] id, spec in self?.native?.chart(id, spec) }
        return charts
    }()

    /// White text over the launch colour, until a place's page says otherwise (PlaceNavigation).
    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    /// While the opening cover shows, the status bar stays white on its ink (opening screen B): the page
    /// behind may already have asked for dark text. Once it lifts, the place's page decides again.
    override var childForStatusBarStyle: UIViewController? { cover.superview == nil ? selectedViewController : nil }

    /// The place on screen.
    private var selectedHost: TabHost? { (selectedViewController as? UINavigationController)?.viewControllers.first as? TabHost }

    override func viewDidLoad() {
        super.viewDidLoad()
        delegate = self
        view.backgroundColor = launchGround
        // Scrolling down draws the bar in to its icons, as the web tab bar does.
        tabBarMinimizeBehavior = .onScrollDown
        show(tabs: ShellTab.fallback, choose: ShellTab.home)
        // No tabs on the login page: the bar comes once the page says it is signed in.
        setTabBarHidden(true, animated: false)

        for layer in [notice, cover] as [UIView] {
            layer.frame = view.bounds
            layer.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            view.addSubview(layer)
        }
        notice.isHidden = true
        cover.onGone = { [weak self] in
            self?.setNeedsStatusBarAppearanceUpdate()
            self?.native?.coverGone()
        }
        wireNative()
        Router.shell = self
        // A pull down at the top of the page reads it again (proposal G06); the page says when it is on screen.
        let refresh = UIRefreshControl()
        refresh.addAction(UIAction { [weak self] _ in self?.pullToRefresh() }, for: .valueChanged)
        web.scrollView.refreshControl = refresh
        scrollWatch = web.scrollView.observe(\.contentOffset, options: [.new]) { [weak self] scroll, _ in
            let y = scroll.contentOffset.y
            MainActor.assumeIsolated { self?.scrolled(to: y) }
        }
        open()
        #if DEBUG
        runLookScript()
        #endif
    }

    override func viewDidLayoutSubviews() {
        super.viewDidLayoutSubviews()
        // The bar is laid out over what was added before it; these two cover it while they show.
        if !notice.isHidden { view.bringSubviewToFront(notice) }
        if cover.superview != nil { view.bringSubviewToFront(cover) }
        sayBottom()
        sayTop()
    }

    /// The native layer's hands into the shell, and its boot; it also learns when the app was away.
    private func wireNative() {
        guard let native = native else { return }
        native.context.wire(
            open: { [weak self] in self?.open(path: $0) },
            info: { [weak self] in self?.presentInfo($0) },
            press: { [weak self] in self?.press($0) },
            closeToast: { [weak self] in self?.web.evaluateJavaScript("window.longview&&window.longview.closeToast()", completionHandler: nil) },
            refreshPage: { [weak self] in
                _ = try? await self?.web.callAsyncJavaScript("if (window.longview && window.longview.refresh) { await window.longview.refresh() }", arguments: [:], in: nil, contentWorld: .page)
            })
        native.onReady = { [weak self] in self?.liftCoverIfReady() }
        Task { await native.boot() }
        let center = NotificationCenter.default
        center.addObserver(forName: UIApplication.didEnterBackgroundNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.leftAt = Date() }
        }
        center.addObserver(forName: UIApplication.willEnterForegroundNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated {
                guard let self, let left = self.leftAt else { return }
                self.leftAt = nil
                self.native?.resumed(away: Date().timeIntervalSince(left))
            }
        }
    }

    /// The cover lifts once the app has opened and the screen on its way up is there (or there is none).
    private func liftCoverIfReady() {
        guard let state = state, state.opened != false, native?.ready(for: state.path) ?? true else { return }
        cover.lift()
    }

    // MARK: Opening the site

    private func open() {
        guard let root = Site.root else {
            notice.show(title: "尚未設定網站", detail: "請依 docs/ios-app.md 建立 ios/Local.xcconfig（執行 ios/setup.sh），再重新建置。", retry: nil)
            notice.isHidden = false
            cover.lift()
            return
        }
        // A page asked for before the app was open (a tapped reminder, a `longview://` address), or the dashboard.
        let first = Router.pending.flatMap(Site.page) ?? root
        Router.pending = nil
        load(first)
        // Whatever happens, the launch screen does not stay for good.
        // The page's opening waits 8 s at most for the pages one tap away (components/preload.tsx).
        DispatchQueue.main.asyncAfter(deadline: .now() + 12) { [weak self] in self?.cover.lift() }
    }

    private func load(_ url: URL) {
        notice.isHidden = true
        asked = url
        web.load(URLRequest(url: url))
    }

    private func failed(_ error: Error) {
        notice.show(title: "連不上網站", detail: error.localizedDescription, retry: { [weak self] in
            guard let self = self, let url = self.asked ?? Site.root else { return }
            self.load(url)
        })
        notice.isHidden = false
        view.bringSubviewToFront(notice)
        cover.lift()
    }

    // MARK: Tabs

    /// Shows `tabs` in the bar (built again only when the list itself changes) and chooses `key`, if it is one of them.
    private func show(tabs: [ShellTab], choose key: String?) {
        if hosts.map(\.place) != tabs {
            let kept = key ?? selectedHost?.place.key
            hosts = tabs.map { tab in
                let host = TabHost(tab: tab)
                host.onSegment = { [weak self] index in
                    UISelectionFeedbackGenerator().selectionChanged()
                    self?.web.evaluateJavaScript("window.longview&&window.longview.segment(\(index))", completionHandler: nil)
                }
                host.onInsets = { [weak self] in
                    self?.sayBottom()
                    self?.sayTop()
                }
                host.onNext = { [weak self] in
                    guard let self = self, let path = self.nextPath else { return }
                    self.open(path: path)
                }
                host.onLater = { [weak self] in self?.web.evaluateJavaScript("window.longview&&window.longview.later()", completionHandler: nil) }
                return host
            }
            setViewControllers(hosts.map { PlaceNavigation(host: $0) }, animated: false)
            if let kept = kept, let index = hosts.firstIndex(where: { $0.place.key == kept }) { selectedIndex = index }
        } else if let key = key, let index = hosts.firstIndex(where: { $0.place.key == key }), selectedIndex != index {
            selectedIndex = index
        }
        if let host = selectedHost { attach(to: host) }
    }

    /// Moves the web view into the chosen tab's place; the bar follows its scrolling from there.
    /// The other places let go of it first: a bar still holding the one scroll view keeps tracking it,
    /// and the bar of the place on screen then never learns where it is, so its large title and the
    /// row under it stay out of sight (seen in the simulator, ios/tests/look.sh).
    private func attach(to host: TabHost) {
        host.loadViewIfNeeded()
        for other in hosts where other !== host && other.isViewLoaded {
            other.setContentScrollView(nil)
        }
        if web.superview !== host.view {
            web.frame = host.view.bounds
            web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
            host.view.addSubview(web)
            host.setContentScrollView(nil)
        }
        if let native = native {
            native.target(host, over: web, force: true)
            if let state = state { native.follow(state: state, in: host, over: web) }
        } else {
            host.setContentScrollView(web.scrollView)
        }
    }

    /// Tells the page how much of the foot of the screen the bar takes (--shell-bottom), so its own
    /// floating parts (the "+", the foot of a page) stay clear of it. The largest seen while the bar
    /// shows is kept: the page does not jump when the bar draws in on scrolling.
    private func sayBottom() {
        guard isViewLoaded else { return }
        let device = view.safeAreaInsets.bottom
        var bottom = device
        if !isTabBarHidden {
            let host = selectedHost?.view.safeAreaInsets.bottom ?? 0
            // The place's own safe area covers the bar; should a system version not say so, a usual bar's height.
            bottom = host >= device + 30 ? host : device + 62
            bottom = max(bottom, saidBottom)
        }
        bottom = bottom.rounded()
        guard bottom != saidBottom else { return }
        saidBottom = bottom
        native?.context.barBottom = bottom
        web.evaluateJavaScript("document.documentElement.style.setProperty('--shell-bottom','\(Int(bottom))px')", completionHandler: nil)
    }

    /// Tells the page how much of the top of the screen the navigation bar takes (--shell-top, where a
    /// page starts below its large title) and how much once drawn in to one line (--shell-top-inline,
    /// where a row of the page sticks). Measured only while the page rests at its very top, with the
    /// large title out, so the bar drawing in on scrolling or stretching on a pull never moves the page.
    private func sayTop() {
        // Only with the page resting at its very top: pulled down past it (the rubber band, a pull to
        // refresh) the large title's bar stretches, and that height once kept left the page a band
        // lower than the bar for good (Hugo's phone, 2026-11-16).
        let scroll = web.scrollView
        guard isViewLoaded, let bar = selectedHost?.navigationController?.navigationBar, abs(scroll.contentOffset.y) < 0.5,
              !scroll.isDragging, !scroll.isDecelerating, scroll.refreshControl?.isRefreshing != true
        else { return }
        let top = bar.convert(bar.bounds, to: view).maxY.rounded()
        guard top != saidTop else { return }
        saidTop = top
        let inline = (view.safeAreaInsets.top + 44).rounded()
        web.evaluateJavaScript("document.documentElement.style.setProperty('--shell-top','\(Int(top))px');document.documentElement.style.setProperty('--shell-top-inline','\(Int(inline))px')", completionHandler: nil)
    }

    /// A pull down at the top: the page reads itself again from the server (not the nightly job, which
    /// the refresh button runs); a page that cannot is loaded again whole.
    private func pullToRefresh() {
        let refresh = web.scrollView.refreshControl
        web.callAsyncJavaScript("if (window.longview && window.longview.refresh) { await window.longview.refresh(); return true } return false", arguments: [:], in: nil, in: .page) { [weak self] result in
            if case .success(let done) = result, (done as? Bool) == true {
                refresh?.endRefreshing()
            } else {
                refresh?.endRefreshing()
                self?.web.reload()
            }
        }
    }

    /// Draws the top the page sent in the place on screen: its title, its controls, a back button.
    /// A new page at its top shows its large title again, though the page before had drawn it in.
    private func drawTop(_ top: ShellTop?) {
        guard let host = selectedHost else { return }
        let newPage = host.draw(top, bell: bell, run: { [weak self] in self?.perform($0) }, back: { [weak self] in self?.goBack() })
        // The spinner in white over the poster, in the system's colour over the grey ground.
        web.scrollView.refreshControl?.tintColor = top?.lightStatusBar ?? true ? .white : nil
        if newPage {
            titleWaits = true
            scrolled(to: web.scrollView.contentOffset.y)
        }
        sayTop()
        // The bar may settle its height after this pass; measure it again then.
        DispatchQueue.main.async { [weak self] in self?.sayTop() }
    }

    /// A tap on a glass button of the bar: the page's ⓘ in a sheet of the shell's, a page of the site in a sheet, or the page's own control pressed.
    private func perform(_ action: ShellAction) {
        if let text = action.info {
            presentInfo(text)
        } else if let path = action.sheet {
            presentSheet(path, title: action.label)
        } else {
            press(action.key)
        }
    }

    /// What waits on Hugo, on the bar's bell (proposal G01, in place of G04's accessory); with nothing
    /// waiting, the day before this build runs out, the reminder to install it again; else no badge.
    private func showNext(_ next: ShellNext?, signedIn: Bool) {
        bell = nil
        nextPath = next?.href
        if let next = next {
            bell = Bell(count: 1 + next.more, text: next.text, act: next.act, later: next.later, tappable: true)
        } else if signedIn, let expiry = Reminders.expiry, expiry > Date(), expiry.timeIntervalSinceNow < 24 * 60 * 60 {
            let format = DateFormatter()
            format.locale = Locale(identifier: "zh_Hant_TW")
            format.dateFormat = "M 月 d 日 HH:mm"
            bell = Bell(count: 1, text: "這版 App 將於 \(format.string(from: expiry)) 到期，記得重裝", act: true, later: false, tappable: false)
        }
        // One light tap the first time a warning to act on appears (Ink design, docs/design-handoff/03-ios-shell.md);
        // never again for the same warning, across launches too, so it never nags while it stands.
        if let bell = bell, bell.act, bell.tappable, UserDefaults.standard.string(forKey: Self.buzzedKey) != bell.text {
            UserDefaults.standard.set(bell.text, forKey: Self.buzzedKey)
            UIImpactFeedbackGenerator(style: .light).impactOccurred()
        }
    }

    /// The warning text the light tap was last given for.
    private static let buzzedKey = "next.buzzed"


    /// The page at its top again after a new page: the large title comes out, and the bar's room is measured.
    private func scrolled(to y: CGFloat) {
        expandIfDrawnIn(y)
        guard titleWaits, y <= 0, let bar = selectedHost?.navigationController?.navigationBar else { return }
        titleWaits = false
        // The bar grows to its large title only when asked: a place whose page has just gained a title
        // (it was the dashboard's, with none) keeps its one-line bar otherwise (seen in the simulator).
        bar.sizeToFit()
        view.layoutIfNeeded()
        // A new page is measured afresh: one with no row of sub-tabs under its title starts higher
        // than one with, rather than below the tallest bar any page has had.
        saidTop = -1
        sayTop()
    }

    /// A page with a large title back at its top while its bar is still drawn in to one line (it was
    /// scrolled down, or another page left it so): iOS brings the large title out again only on a
    /// pull past the top, so the page is pulled one point and let go. Seen in the simulator: without
    /// it, the bar stayed on one line at the top, the row of sub-tabs out of sight.
    private func expandIfDrawnIn(_ y: CGFloat) {
        guard !expanding, y <= 0, !web.scrollView.isDragging, let host = selectedHost, host.navigationItem.title != nil,
              host.navigationItem.largeTitleDisplayMode == .always, let bar = host.navigationController?.navigationBar,
              bar.frame.height < 60
        else { return }
        expanding = true
        web.scrollView.setContentOffset(CGPoint(x: 0, y: -1), animated: false)
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            self.web.scrollView.setContentOffset(.zero, animated: false)
            bar.sizeToFit()
            self.view.layoutIfNeeded()
            self.expanding = false
            self.sayTop()
        }
    }

    /// Once the page has drawn, the grey of its ground shows behind and around it (and through the
    /// bars' glass), not the launch colour.
    private func settleGround() {
        guard TabHost.ground != .systemGroupedBackground else { return }
        TabHost.ground = .systemGroupedBackground
        web.backgroundColor = .systemGroupedBackground
        web.scrollView.backgroundColor = .systemGroupedBackground
        for host in hosts where host.isViewLoaded { host.view.backgroundColor = .systemGroupedBackground }
    }

    /// A page of the site in a sheet over the page on screen (proposal G05): half the screen, pulled up
    /// to all of it, swiped down or cancelled to leave. Its page draws no header of its own; the sheet's
    /// bar carries the name of the button that opened it.
    private func presentSheet(_ path: String, title: String) {
        guard let url = Site.page(path), presentedViewController == nil else { return }
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.defaultWebpagePreferences.preferredContentMode = .mobile
        let content = WKUserContentController()
        content.addUserScript(WKUserScript(source: "document.documentElement.setAttribute('data-shell','ios');document.documentElement.setAttribute('data-shell-top','1');", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        configuration.userContentController = content
        let page = WKWebView(frame: .zero, configuration: configuration)
        page.navigationDelegate = self
        page.uiDelegate = self
        page.isOpaque = false
        page.backgroundColor = .systemGroupedBackground
        page.scrollView.backgroundColor = .systemGroupedBackground
        let holder = UIViewController()
        holder.view = page
        // The button's name says what it opens, e.g. 新增交易 (the label is Chinese first, then English).
        holder.navigationItem.title = title.split(separator: " ").first.map(String.init) ?? title
        let cancel = UIBarButtonItem(systemItem: .close, primaryAction: UIAction { [weak self] _ in self?.closeSheet() })
        cancel.accessibilityLabel = "取消 Cancel"
        holder.navigationItem.leftBarButtonItem = cancel
        let sheet = UINavigationController(rootViewController: holder)
        if let presentation = sheet.sheetPresentationController {
            presentation.detents = [.medium(), .large()]
            presentation.prefersGrabberVisible = true
        }
        // A swipe down closes it too: the page behind then shows any appearance chosen in it.
        sheet.presentationController?.delegate = self
        sheetWeb = page
        page.load(URLRequest(url: url))
        present(sheet, animated: true)
    }

    /// The ⓘ beside the page's title, in a sheet over the page (proposals G02 and G05): its text at the
    /// phone's text size, half the screen, pulled up to all of it, swiped down to leave.
    private func presentInfo(_ text: String) {
        guard presentedViewController == nil else { return }
        let reader = UITextView()
        reader.text = text
        reader.isEditable = false
        reader.font = .preferredFont(forTextStyle: .body)
        reader.adjustsFontForContentSizeCategory = true
        reader.textColor = .label
        reader.backgroundColor = .systemGroupedBackground
        reader.textContainerInset = UIEdgeInsets(top: 12, left: 16, bottom: 24, right: 16)
        let holder = UIViewController()
        holder.view = reader
        holder.navigationItem.title = "說明"
        let close = UIBarButtonItem(systemItem: .close, primaryAction: UIAction { [weak self] _ in self?.dismiss(animated: true) })
        close.accessibilityLabel = "關閉 Close"
        holder.navigationItem.rightBarButtonItem = close
        let sheet = UINavigationController(rootViewController: holder)
        if let presentation = sheet.sheetPresentationController {
            presentation.detents = [.medium(), .large()]
            presentation.prefersGrabberVisible = true
        }
        present(sheet, animated: true)
    }

    private func closeSheet() {
        guard sheetWeb != nil else { return }
        sheetWeb = nil
        dismiss(animated: true) { [weak self] in self?.retheme() }
    }

    /// The appearance the page chose (lib/theme.ts): the window's style, so the bars, sheets and Swift
    /// Charts follow it (自動: the phone's own), kept for the next launch (SceneDelegate reads it).
    private func theme(_ choice: String?) {
        guard let choice else { return }
        if UserDefaults.standard.string(forKey: Appearance.key) != choice {
            UserDefaults.standard.set(choice, forKey: Appearance.key)
        }
        let style = Appearance.style(choice)
        if view.window?.overrideUserInterfaceStyle != style { view.window?.overrideUserInterfaceStyle = style }
    }

    /// 帳號 opens in a sheet, a web view of its own on the same storage: once it closes, the page behind
    /// shows the appearance chosen there, and its next state message brings the bars along.
    private func retheme() {
        web.evaluateJavaScript("window.longview&&window.longview.theme&&window.longview.theme()", completionHandler: nil)
    }

    /// Whether a page belongs in the sheet: the sheet's own page (`sheet=` in its address), or adding a
    /// security on the way. Anything else (Holdings after a save) closes the sheet and opens behind it.
    private static func staysInSheet(_ url: URL) -> Bool {
        (url.query ?? "").contains("sheet=") || url.path.hasPrefix("/securities/")
    }

    /// A tap on a glass button: the page presses its own control that lent it (components/shell-bridge.tsx).
    private func press(_ key: String) {
        guard let argument = try? JSONSerialization.data(withJSONObject: [key]), let list = String(data: argument, encoding: .utf8) else { return }
        web.evaluateJavaScript("window.longview&&window.longview.action(\(list)[0])", completionHandler: nil)
    }

    /// Back a page, as the edge swipe does; with nothing behind, the place's own page.
    private func goBack() {
        if web.canGoBack {
            web.goBack()
        } else if let key = state?.tab, let url = Site.page(key) {
            load(url)
        }
    }

    private func heard(_ new: ShellState) {
        // Signed in after being signed out: the server answers boot for the session now.
        if state?.signedIn == false, new.signedIn, let native = native { Task { await native.boot() } }
        state = new
        theme(new.theme)
        settleGround()
        show(tabs: new.tabs, choose: new.tab)
        showNext(new.signedIn ? new.next : nil, signedIn: new.signedIn)
        drawTop(new.top)
        if let host = selectedHost { native?.follow(state: new, in: host, over: web) }
        if isTabBarHidden == new.signedIn {
            saidBottom = -1
            setTabBarHidden(!new.signedIn, animated: true)
        }
        notice.isHidden = true
        // Nothing shows, nor scrolls, until the app has opened: the cover stays over the bars too.
        if new.opened != false { if native?.ready(for: new.path) ?? true { cover.lift() } } else if let progress = new.progress { cover.show(progress: progress) }
        sayBottom()
    }

    /// Opens a page of the site: through the page itself when it is there (from what it holds), else fetched whole.
    func open(path: String) {
        guard let url = Site.page(path) else { return }
        closePopup()
        guard state != nil, let argument = try? JSONSerialization.data(withJSONObject: [path]), let list = String(data: argument, encoding: .utf8) else {
            load(url)
            return
        }
        let script = "(function(p){if(window.longview&&window.longview.open){window.longview.open(p);return true}return false})(\(list)[0])"
        web.evaluateJavaScript(script) { [weak self] result, _ in
            if (result as? Bool) != true { self?.load(url) }
        }
    }

    /// Schedules the list the page handed over, then tells the page how it went (components/shell-reminders.tsx shows it).
    private func schedule(_ items: [Reminder], expiryWanted: Bool) {
        let previous = scheduling
        scheduling = Task { [weak self] in
            _ = await previous?.value
            let status = await Reminders.schedule(items, expiryWanted: expiryWanted)
            self?.tell(status)
        }
    }

    private func tell(_ status: Reminders.Status) {
        var detail: [String: Any] = ["allowed": status.allowed, "scheduled": status.scheduled]
        detail["expires"] = status.expires.map { ISO8601DateFormatter().string(from: $0) } ?? NSNull()
        guard let data = try? JSONSerialization.data(withJSONObject: detail), let json = String(data: data, encoding: .utf8) else { return }
        web.evaluateJavaScript("window.longview&&window.longview.remindersStatus(\(json))", completionHandler: nil)
    }

    private func closePopup() {
        popup?.dismiss(animated: true)
        popup = nil
        popupWeb = nil
    }

    private func confirm(_ message: String, cancel: Bool, answer: @escaping (Bool) -> Void) {
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        if cancel { alert.addAction(UIAlertAction(title: "取消", style: .cancel) { _ in answer(false) }) }
        alert.addAction(UIAlertAction(title: "確定", style: .default) { _ in answer(true) })
        (presentedViewController ?? self).present(alert, animated: true)
    }
}

// MARK: - A tap on a tab

extension ShellViewController: UITabBarControllerDelegate {
    func tabBarController(_ tabBarController: UITabBarController, didSelect viewController: UIViewController) {
        guard let host = (viewController as? UINavigationController)?.viewControllers.first as? TabHost else { return }
        UISelectionFeedbackGenerator().selectionChanged()
        attach(to: host)
        let key = host.place.key
        guard let argument = try? JSONSerialization.data(withJSONObject: [key]), let list = String(data: argument, encoding: .utf8) else { return }
        // The page opens the tab from what it holds. A page that is not there to ask (still loading,
        // an error page) is passed over: the tab's page is fetched whole, and "More" goes back.
        let script = "(function(k){if(window.longview){window.longview.select(k);return true}return false})(\(list)[0])"
        web.evaluateJavaScript(script) { [weak self] result, _ in
            guard let self = self, (result as? Bool) != true else { return }
            if key != ShellTab.more, let url = Site.page(key) {
                self.load(url)
            } else {
                self.show(tabs: self.hosts.map(\.place), choose: self.state?.tab)
            }
        }
    }
}

#if DEBUG
extension ShellViewController {
    /// For ios/tests/look.sh in the simulator (debug builds only): `LOOK_SCRIPT`, steps such as
    /// `tap /holdings; js scrollTo(0,500)`: a tap on a tab, as a finger gives it, or a line of script
    /// run in the page. Before the first step and after each, the app waits for the page to settle,
    /// leaves `look/ready-N` in its Documents folder, and goes on once the script has taken its
    /// screenshot and left `look/shot-N`, so each screenshot shows exactly that step.
    func runLookScript() {
        guard let script = ProcessInfo.processInfo.environment["LOOK_SCRIPT"] else { return }
        let steps = [""] + script.split(separator: ";").map { $0.trimmingCharacters(in: .whitespaces) }
        let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("look")
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        Task { @MainActor [weak self] in
            try? await Task.sleep(for: .seconds(12))
            for (index, step) in steps.enumerated() {
                let parts = step.split(separator: " ", maxSplits: 1).map(String.init)
                if parts.count == 2, parts[0] == "tap" { self?.debugTap(parts[1]) }
                if step == "widget" { self?.showWidgetLook() }
                if parts.count == 2, parts[0] == "js" { self?.web.evaluateJavaScript(parts[1], completionHandler: nil) }
                if parts.count == 2, parts[0] == "open" { self?.open(path: parts[1]) }
                // `details <selector>`: opens every <details> the selector matches (fidelity.sh FOLDS), so the dump holds their boxes.
                if parts.count == 2, parts[0] == "details", let data = try? JSONSerialization.data(withJSONObject: [parts[1]]), let selector = String(data: data, encoding: .utf8) {
                    self?.web.evaluateJavaScript("document.querySelectorAll(\(selector)[0]).forEach(d => { d.open = true })", completionHandler: nil)
                }
                if parts.count == 2, parts[0] == "scroll", let y = Double(parts[1]) { self?.lookScroll(to: y) }
                if parts.count == 2, parts[0] == "wait", let seconds = Double(parts[1]) { try? await Task.sleep(for: .seconds(seconds)) }
                // `resume <seconds>`: the app back after that long away; `pullrefresh`: the native screen's pull down (the page read again, then the model).
                if parts.count == 2, parts[0] == "resume", let seconds = Double(parts[1]) { self?.native?.resumed(away: seconds) }
                if step == "pullrefresh" { await self?.native?.context.refresh() }
                if let self { await self.lookAct(step, parts) }
                if step == "still" { await self?.lookStill() }
                if step == "dump" { await self?.lookDump(folder, index) }
                if step == "axdump" { await self?.lookAXDump(folder, index) }
                if step == "axwindow" { await self?.lookAXWindow(folder, index) }
                // A pull down past the top and let go, as a finger gives it (the rubber band).
                if parts.count == 2, parts[0] == "pull", let depth = Double(parts[1]), let scroll = self?.web.scrollView {
                    scroll.setContentOffset(CGPoint(x: 0, y: -depth), animated: false)
                    self?.view.layoutIfNeeded()
                    try? await Task.sleep(for: .milliseconds(400))
                    scroll.setContentOffset(.zero, animated: true)
                }
                try? await Task.sleep(for: .seconds(3))
                FileManager.default.createFile(atPath: folder.appendingPathComponent("ready-\(index)").path, contents: nil)
                let shot = folder.appendingPathComponent("shot-\(index)").path
                for _ in 0..<300 where !FileManager.default.fileExists(atPath: shot) {
                    try? await Task.sleep(for: .milliseconds(200))
                }
            }
        }
    }

    /// The native screen's scroll view when one is up, else the page.
    func lookScroll(to y: Double) {
        if let scroll = native?.scrollView {
            // Not past the end of the content, as the web view's own scroll stops there (so a page's last screens compare with the page's).
            let most = scroll.contentSize.height - scroll.bounds.height + scroll.adjustedContentInset.bottom
            scroll.setContentOffset(CGPoint(x: 0, y: max(-scroll.adjustedContentInset.top, min(y - scroll.adjustedContentInset.top, most))), animated: false)
        } else {
            web.evaluateJavaScript("window.scrollTo(0,\(y))", completionHandler: nil)
        }
    }

    /// Waits for a still screen, the same wait for the page and a native screen: the cover lifted, the data
    /// toast gone, the page's animations finished and its parts arrived (SpecDump.still, which also hides
    /// Next's dev indicator), and a native screen's own motion.
    func lookStill() async {
        for _ in 0..<150 where cover.superview != nil || state?.toast != nil { try? await Task.sleep(for: .milliseconds(200)) }
        _ = try? await web.callAsyncJavaScript(SpecDump.still, contentWorld: .page)
        // The screen says when its own one-time motions end (NativeContext.motionEnds), as the page's animations say it.
        if let native, native.scrollView != nil { while native.motionRunning { try? await Task.sleep(for: .milliseconds(100)) } }
    }

    /// Writes the screen model it shows (`model-N.json`) when a native screen is up, else the page's spec
    /// (`dump-N.json`), after a still wait. Dump and model are told apart by the file's name.
    func lookDump(_ folder: URL, _ index: Int) async {
        await lookStill()
        let name = { (kind: String) in folder.appendingPathComponent("\(kind)-\(index).json") }
        if let native, native.scrollView != nil, let model = await native.shownModel() {
            try? model.write(to: name("model"))
            try? LookFrames.shared.json(contentHeight: native.scrollView?.contentSize.height ?? 0)?.write(to: name("frames"))
        } else if let json = try? await web.callAsyncJavaScript(SpecDump.script, contentWorld: .page) as? String {
            try? json.write(to: name("dump"), atomically: true, encoding: .utf8)
        }
    }

    /// The home-screen widget (ios/Widget) at its medium size on a grey ground, with invented figures,
    /// for the look test: the widget itself cannot be placed on a simulator's home screen by a script.
    func showWidgetLook() {
        let card = ZStack {
            Color(uiColor: .systemGroupedBackground).ignoresSafeArea()
            VStack(spacing: 20) {
                ForEach([WidgetState.figures(.demo, offline: false), .figures(.demoFall, offline: false), .noKey], id: \.self) { state in
                    FiguresView(state: state)
                        .padding(16)
                        .frame(width: 364, height: 170)
                        .background(GlowGround(state: state))
                        .clipShape(RoundedRectangle(cornerRadius: 22, style: .continuous))
                }
            }
        }
        let host = UIHostingController(rootView: card)
        host.modalPresentationStyle = .fullScreen
        present(host, animated: false)
    }

    /// The look script's steps for the behaviours (docs/superpowers/plans/2026-12-03-native-phase-1-dashboard.md, F6), each the same on the page and on
    /// the native screen where both have the thing:
    /// - `fake <401|500|offline|off>`: the screen's model fetch answers so from now on, then is fetched again (nobody is signed out);
    /// - `openfolds`: opens every fold (the page's `details.rule-fold, details.risk-details, details.risk-details details:not(.info)`);
    /// - `toast`, `toastleave`, `toastclose`: a data toast injected into the page (the native one follows the bridge), fading out, its ✕ pressed;
    /// - `ring`: stages the milestone ring (the page: a ring span and `data-milestone`; native: the poster shows its ring too), test-only;
    /// - `bar <account|search|bell|closesheet>`: a tap on that bar button, the bell's first line (its page opens, nothing is pressed there), or the sheet's ✕; nothing else (an allow-list);
    /// - `tapax <text>`: activates a fold header or a tab / segment choice whose accessible name holds the text; nothing else; `axdump`: writes `ax-<N>.json`, the accessible names in order.
    func lookAct(_ step: String, _ parts: [String]) async {
        let arg = parts.count == 2 ? parts[1] : ""
        switch parts.first ?? "" {
        case "fake":
            guard let native else { return }
            switch arg {
            case "401": native.debugFailure = APIError.signedOut
            case "500": native.debugFailure = APIError.server(500)
            case "offline": native.debugFailure = URLError(.notConnectedToInternet)
            default: native.debugFailure = nil
            }
            await native.context.reload?()
        case "openfolds":
            if native?.scrollView != nil {
                // Nested folds exist only once their parent is open: post again as they appear.
                for _ in 0..<4 {
                    NotificationCenter.default.post(name: .lookOpenFolds, object: nil)
                    try? await Task.sleep(for: .milliseconds(300))
                }
            } else {
                web.evaluateJavaScript("document.querySelectorAll('details.rule-fold, details.risk-details, details.risk-details details:not(.info)').forEach(d => { d.open = true })", completionHandler: nil)
            }
        case "toast":
            web.evaluateJavaScript(Self.toastScript, completionHandler: nil)
        case "toastleave":
            // As the page's DataToast: the class, then the unmount when its 250 ms are done.
            web.evaluateJavaScript("(() => { const t = document.querySelector('.data-toast'); if (t) { t.classList.add('leaving'); setTimeout(() => t.remove(), 250) } })()", completionHandler: nil)
        case "toastclose":
            // The ✕, pressed: the native toast's button calls the page's, which removes the injected toast as the page's unmounts it.
            if native?.scrollView != nil { native?.context.closeToast() } else { web.evaluateJavaScript("document.querySelector('.data-toast .toast-close')?.click()", completionHandler: nil) }
        case "ring":
            native?.context.debugRing = true
            web.evaluateJavaScript("(() => { const h = document.querySelector('.page > .hero'), v = h && h.querySelector('.hero-value'); if (!v) return; if (!v.querySelector('.hero-ring')) { const r = document.createElement('span'); r.className = 'hero-ring'; r.setAttribute('aria-hidden', 'true'); v.appendChild(r) } h.setAttribute('data-milestone', '') })()", completionHandler: nil)
        case "bar":
            // An allow-list: only these reach the bar, and none of them writes. The bell opens the page its first line leads to, never 稍後再說.
            switch arg {
            case "bell": if let path = nextPath { open(path: path) }
            case "closesheet": closeSheet()
            case "account", "search": if let action = state?.top?.actions.first(where: { $0.key == arg }) { perform(action) }
            default: refuse(step)
            }
        case "tapax":
            // An allow-list too: only a fold's header or a tab or segment choice is pressed (a button that calls a server action, 更新最新資料, 稍後再說, 略過, 登出,
            // is none of them, whatever its name says).
            if native?.scrollView != nil {
                await Self.enableAX()
                if let element = Self.axRows(native?.rootView).first(where: { ($0.object.accessibilityLabel ?? "").contains(arg) && Self.axPressable($0.object) })?.object {
                    element.accessibilityActivate()
                } else {
                    refuse(step)
                }
                Self.setAX(false)
            } else if let data = try? JSONSerialization.data(withJSONObject: [arg]), let list = String(data: data, encoding: .utf8) {
                let pressed = try? await web.callAsyncJavaScript("const t = \(list)[0]; const name = (e) => e.getAttribute('aria-label') || e.textContent || ''; const hit = [...document.querySelectorAll('main summary, main [role=tab], main .segmented button')].find((e) => name(e).includes(t)); if (hit) hit.click(); return !!hit", contentWorld: .page) as? Bool
                if pressed != true { refuse(step) }
            }
        default: break
        }
    }

    /// The accessible names of the screen in reading order, the page's from its DOM and the native screen's from its accessibility tree, and whether
    /// Reduce Motion is on as each side sees it (the phone's setting, `prefers-reduced-motion` in the page).
    func lookAXDump(_ folder: URL, _ index: Int) async {
        var rows: [[String: Any]]
        var reduce = UIAccessibility.isReduceMotionEnabled
        if native?.scrollView != nil {
            await Self.enableAX()
            rows = Self.axRows(native?.rootView).map { ["label": $0.object.accessibilityLabel ?? "", "value": $0.object.accessibilityValue ?? "", "y": $0.object.accessibilityFrame.minY, "h": $0.object.accessibilityFrame.height] }
            Self.setAX(false)
        } else {
            let script = """
            const out = []; const skip = (e) => !!e.closest('[aria-hidden=true]');
            for (const e of document.querySelectorAll('main h1, main h2, main h3, main a, main button, main summary, main [role=tab], main [role=img], main [aria-label]')) {
              if (skip(e)) continue;
              const clone = e.cloneNode(true); clone.querySelectorAll('[aria-hidden=true]').forEach((n) => n.remove());
              const name = (e.getAttribute('aria-label') || clone.textContent || '').replace(/\\s+/g, ' ').trim();
              if (name) out.push({ label: name, y: e.getBoundingClientRect().y + window.scrollY, h: e.getBoundingClientRect().height });
            }
            return JSON.stringify({ rows: out, reduce: matchMedia('(prefers-reduced-motion: reduce)').matches })
            """
            let json = (try? await web.callAsyncJavaScript(script, contentWorld: .page)) as? String
            let read = (json?.data(using: .utf8)).flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [String: Any]
            rows = read?["rows"] as? [[String: Any]] ?? []
            reduce = read?["reduce"] as? Bool ?? false
        }
        if let data = try? JSONSerialization.data(withJSONObject: ["elements": rows, "reduceMotion": reduce], options: [.sortedKeys]) { try? data.write(to: folder.appendingPathComponent("ax-\(index).json")) }
    }

    /// `axwindow`: writes `axwindow-<N>.json`, the accessible names of the whole window (the page, the screen and the bars) in order, as VoiceOver would reach them.
    func lookAXWindow(_ folder: URL, _ index: Int) async {
        await Self.enableAX()
        let rows = Self.axRows(view.window).map { ["label": $0.object.accessibilityLabel ?? "", "value": $0.object.accessibilityValue ?? ""] }
        Self.setAX(false)
        if let data = try? JSONSerialization.data(withJSONObject: ["elements": rows], options: [.sortedKeys]) { try? data.write(to: folder.appendingPathComponent("axwindow-\(index).json")) }
    }

    /// A SwiftUI screen builds its accessibility tree only while an assistive technology runs: the automation switch (what UI tests turn on)
    /// stands in for it, and the tree is given a moment to appear. A step turns it off again when it is done (`setAX(false)`).
    static func enableAX() async {
        setAX(true)
        try? await Task.sleep(for: .milliseconds(800))
    }

    static func setAX(_ on: Bool) {
        guard let handle = dlopen("/usr/lib/libAccessibility.dylib", RTLD_NOW) else { return }
        for name in ["AXSSetAutomationEnabled", "AXSApplicationAccessibilitySetEnabled"] {
            if let symbol = dlsym(handle, name) { unsafeBitCast(symbol, to: (@convention(c) (Bool) -> Void).self)(on) }
        }
    }

    /// A native control `tapax` may press: one a screen marked (`lookID`) as a fold's header or a tab choice. An element whose mark cannot be read is not.
    static func axPressable(_ object: NSObject) -> Bool {
        guard object.responds(to: Selector(("accessibilityIdentifier"))), let id = object.value(forKey: "accessibilityIdentifier") as? String else { return false }
        return id == "look-fold" || id == "look-tab"
    }

    /// A step that is not on an allow-list presses nothing: `refused` in the look folder says which, and fidelity.sh stops the run on it.
    func refuse(_ step: String) {
        let folder = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("look")
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try? "refused: \(step)\n".write(to: folder.appendingPathComponent("refused"), atomically: true, encoding: .utf8)
    }

    /// The accessibility elements under `root` in order, a named group before its elements.
    static func axRows(_ root: UIView?) -> [(object: NSObject, depth: Int)] {
        var rows: [(NSObject, Int)] = []
        func walk(_ object: NSObject, _ depth: Int) {
            if let view = object as? UIView, view.isHidden || view.accessibilityElementsHidden { return }
            if object.isAccessibilityElement { rows.append((object, depth)); return }
            let count = object.accessibilityElementCount()
            if count != NSNotFound, count > 0 {
                // A named group (the page's `role=group` with an aria-label: `Horizon 期間`) is read before what is in it, so it is a row too.
                if let label = object.accessibilityLabel, !label.isEmpty { rows.append((object, depth)) }
                for i in 0..<count { if let child = object.accessibilityElement(at: i) as? NSObject { walk(child, depth + 1) } }
            } else if let view = object as? UIView {
                for child in view.subviews { walk(child, depth + 1) }
            }
        }
        if let root { walk(root, 0) }
        return rows
    }

    private static let toastScript = """
    document.body.insertAdjacentHTML('beforeend', `<div class="data-toast" data-tile='{"key":"nightly","tone":"info","icon":"i","code":null,"title":"每夜價格","a11y":"Nightly prices","value":"…","gauge":null,"chips":[{"label":"尚未執行","a11y":"Not run yet","value":"＊＝交易價格"}],"link":{"label":"每夜價格","a11y":"Nightly prices","href":"/data"}}'><div class="alert-group info" role="status"><ul class="alert-tiles"><li class="alert-tile info"><a class="alert-link" href="/data"><span class="alert-top"><span class="alert-icon info" aria-hidden="true">i</span> <span class="alert-title">每夜價格</span> <strong class="alert-value">…</strong></span> <span class="alert-chips"><span class="alert-chip">尚未執行 <b>＊＝交易價格</b></span></span></a></li></ul></div><button type="button" class="toast-close" aria-label="關閉 Close" onclick="this.parentNode.remove()">✕</button></div>`)
    """

    /// A tap on the tab `key`, as a finger gives it (the bar chooses it, then tells its delegate).
    func debugTap(_ key: String) {
        guard let controllers = viewControllers,
              let index = controllers.firstIndex(where: { (($0 as? UINavigationController)?.viewControllers.first as? TabHost)?.place.key == key })
        else { return }
        selectedIndex = index
        tabBarController(self, didSelect: controllers[index])
    }
}
#endif

// MARK: - What the page says

extension ShellViewController: WKScriptMessageHandler {
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        // Only the site's own page in the main web view is listened to.
        guard message.webView === web, message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.host == Site.root?.host else { return }
        if message.name == "lookstamp" {
            #if DEBUG
            LookStamp.note("page splash leaving", at: (message.body as? NSNumber)?.doubleValue)
            #endif
        } else if message.name == "chart" {
            charts.handle(message.body)
        } else if message.name == "reminders" {
            if let list = Reminder.message(message.body) { schedule(list.items, expiryWanted: list.expiry) }
        } else if message.name == "haptic" {
            // A save confirmed, or something refused (components/shell-bridge.tsx).
            switch message.body as? String {
            case "success": UINotificationFeedbackGenerator().notificationOccurred(.success)
            case "warning": UINotificationFeedbackGenerator().notificationOccurred(.warning)
            default: break
            }
        } else if let new = ShellState(message: message.body) {
            heard(new)
        }
    }
}

// MARK: - Where a link may go

extension ShellViewController: WKNavigationDelegate {
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction) async -> WKNavigationActionPolicy {
        guard let url = navigationAction.request.url else { return .cancel }
        let mainFrame = navigationAction.targetFrame?.isMainFrame ?? true
        if !mainFrame || url.scheme == "about" { return .allow }
        if Site.holds(url) {
            if webView === sheetWeb, sheetWeb != nil, !Self.staysInSheet(url) {
                // Done in the sheet (a trade saved): close it and show where the form sent Hugo behind it.
                var path = url.path
                if let query = url.query { path += "?\(query)" }
                if let fragment = url.fragment { path += "#\(fragment)" }
                closeSheet()
                open(path: path)
                return .cancel
            }
            if webView === web { asked = url }
            return .allow
        }
        // Another site (a source, a news story): Safari opens it; the app stays on its page.
        if ["http", "https", "mailto", "tel"].contains(url.scheme ?? "") {
            UIApplication.shared.open(url, options: [:], completionHandler: nil)
        }
        return .cancel
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        guard webView === web else { return }
        // A new page has not been told the room at its foot, nor at its top, and has handed over no chart yet.
        charts.clear()
        saidBottom = -1
        saidTop = -1
        sayBottom()
        sayTop()
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard webView === web else { return }
        // A page that never reports (a server's error page) still gets shown.
        DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in
            if self?.state == nil { self?.cover.lift() }
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        guard webView === web else { return }
        let code = (error as NSError).code
        // Not failures: a load given up for a newer one, or one handed to Safari.
        if code == NSURLErrorCancelled || code == 102 { return }
        failed(error)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        // iOS took the page's memory back while the app was away.
        webView.reload()
    }
}

// MARK: - Dialogs and new windows

extension ShellViewController: UIAdaptivePresentationControllerDelegate {
    func presentationControllerDidDismiss(_ presentationController: UIPresentationController) {
        sheetWeb = nil
        retheme()
    }
}

extension ShellViewController: WKUIDelegate {
    /// `window.confirm` (deleting a row): without this a web view answers "no" without asking.
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async -> Bool {
        await withCheckedContinuation { continuation in
            confirm(message, cancel: true) { continuation.resume(returning: $0) }
        }
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo) async {
        await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
            confirm(message, cancel: false) { _ in continuation.resume() }
        }
    }

    /// A link that asks for a new window: another site goes to Safari; a page of the site (the
    /// import page's "add this security") opens as a sheet over the page, which keeps what was typed.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard let url = navigationAction.request.url else { return nil }
        guard Site.holds(url) else {
            UIApplication.shared.open(url, options: [:], completionHandler: nil)
            return nil
        }
        let page = WKWebView(frame: .zero, configuration: configuration)
        page.navigationDelegate = self
        page.uiDelegate = self
        let holder = UIViewController()
        holder.view = page
        holder.navigationItem.rightBarButtonItem = UIBarButtonItem(systemItem: .done, primaryAction: UIAction { [weak self] _ in self?.closePopup() })
        let sheet = UINavigationController(rootViewController: holder)
        popup = sheet
        popupWeb = page
        present(sheet, animated: true)
        return page
    }

    func webViewDidClose(_ webView: WKWebView) {
        if webView === popupWeb { closePopup() }
    }
}
