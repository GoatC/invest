import LongViewCore
import SwiftUI

/// The dashboard (app/page.tsx) as a native screen: the poster, then the sections in the page's order, each from the screen model.
/// The page is `.page { padding: 1.25rem 1rem 2rem; display: grid; gap: 1.25rem }` with the poster edge to edge (margin 0 -1rem), so
/// every section sits 1.25 rem below the one before, 1 rem in from the sides, and the page ends 2 rem under the last (dump: `div.dash-row`).
///
/// The poster runs under the status bar and the shell's bar (`ignoresSafeArea` at the top); the bars follow this scroll view
/// (NativeLayer.target). Pull to refresh is the scroll view's own; the run itself is `context.refresh()`.
struct DashboardScreen: View {
    let model: DashboardBody
    /// The line under every page (app/layout.tsx), after the content.
    let footer: Say?
    @ObservedObject var context: NativeContext
    @Rem private var rem
    /// The anchor is gone to once, after layout, when the screen goes up.
    @State private var anchored = false

    /// `body` is the screen's model here, as the task names it; a View's own `body` is below.
    init(body model: DashboardBody, footer: Say?, context: NativeContext) {
        self.model = model
        self.footer = footer
        self.context = context
    }

    /// Where the poster's text starts: under the bars (the shell's word for it, else this view's own safe area).
    private func bars(_ box: GeometryProxy) -> CGFloat { context.barInline > 0 ? context.barInline : box.safeAreaInsets.top }

    var body: some View {
        // The outer reader keeps the safe area (its top is the bars' height); the scroll view inside runs up under them.
        GeometryReader { box in
            ScrollViewReader { scroll in
                ScrollView {
                    // The column is the screen's width and its parts the screen's less 1 rem a side; what cannot fit scales (D14: FitText, the poster's
                    // value) or keeps its card's width and runs past its own box inside the card (the rule board's head), never widening the page.
                    VStack(alignment: .leading, spacing: rem * 1.25) {
                        PosterView(poster: model.poster, direction: Direction(model.direction), width: box.size.width, top: bars(box), viewportHeight: box.size.height + box.safeAreaInsets.top)
                        sections.frame(width: box.size.width - rem * 2, alignment: .leading).padding(.leading, rem.px).environment(\.columnWidth, box.size.width - rem * 2)
                        if let footer { SiteFooter(line: footer) }
                    }
                    .frame(width: box.size.width, alignment: .topLeading)
                    .padding(.bottom, (footer == nil ? rem * 2 : 0) + SiteFooter.bodyTail + max(0, context.barBottom - box.safeAreaInsets.bottom))
                    .lookContentSpace()
                    .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { if $0 > 0 { goToAnchor(scroll, box) } }
                }
                .refreshable { await context.refresh() }
                .ignoresSafeArea(.container, edges: .top)
            }
        }
        .background(Tokens.bg.color.ignoresSafeArea())
        .typesettingLanguage(.explicit(.init(languageCode: .chinese, script: .hanTraditional)))
        .environmentObject(context)
    }

    private var sections: some View {
        VStack(alignment: .leading, spacing: rem * 1.25) {
            if let rules = model.rules { RuleBoardSection(rules: rules) }
            RiskSection(section: model.risk)
            WatchlistSection(section: model.watchlist)
            ComingWeekSection(card: model.week)
            DonutSection(card: model.donut)
            WindfallSection(card: model.windfall)
            AgainstPlanSection(section: model.plan)
            UpdatesSection(updates: model.updates)
        }
    }

    /// `/#value-at-risk`: once, when the content first has its height (a layout pass), the card's top scrolls to the top of the screen, under the bars, as the browser puts an anchor (the page's card top sits 1 pt from the screen's top).
    private func goToAnchor(_ scroll: ScrollViewProxy, _ box: GeometryProxy) {
        guard !anchored, context.anchor == RiskSection.anchor else { return }
        anchored = true
        scroll.scrollTo(RiskSection.anchor, anchor: .top)
    }
}

/// The page's footer (`.site-footer`: 0.85 rem `--muted`, 1 rem at the sides, 2 rem under it; the page's own 2 rem padding above it).
struct SiteFooter: View {
    let line: Say
    /// `body.signed-in { padding-bottom: calc(var(--tabbar-space) + 16px) }`: the bar's room is the scroll view's own inset, the 16 CSS px stay.
    static let bodyTail: CGFloat = 16
    @Rem private var rem

    var body: some View {
        zh(line.text).lv(rem.px * 0.85).foregroundStyle(Tokens.muted.color)
            .padding(.horizontal, rem.px).padding(.top, rem * 0.75).padding(.bottom, rem * 2)
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityLabel(line.a11y)
    }
}

/// What the page shows in place of itself when its first read failed (components/data-problem.tsx).
struct DashboardProblemScreen: View {
    let problem: Problem
    let footer: Say?
    let context: NativeContext
    @Rem private var rem

    var body: some View {
        GeometryReader { box in
            ScrollView {
                VStack(alignment: .leading, spacing: rem * 1.25) {
                    ProblemTile(problem: problem).padding(.horizontal, rem.px)
                    if let footer { SiteFooter(line: footer) }
                }
                .padding(.top, box.safeAreaInsets.top + rem * 0.15)
                .padding(.bottom, SiteFooter.bodyTail)
            }
            .refreshable { await context.refresh() }
            .ignoresSafeArea(.container, edges: .top)
        }
        .background(Tokens.bg.color.ignoresSafeArea())
        .typesettingLanguage(.explicit(.init(languageCode: .chinese, script: .hanTraditional)))
        .environmentObject(context)
    }
}

// MARK: - Pieces the sections share

/// A section the page could not read (app/page.tsx `Unavailable`: `p.banner.info`): outside a card a tinted box (`.banner.info`).
struct UnavailableBanner: View {
    let unavailable: Unavailable
    @Rem private var rem

    var body: some View {
        zh(unavailable.text).lv(rem.px).foregroundStyle(Tokens.infoText.color)
            .padding(.horizontal, rem * 0.8).padding(.vertical, rem * 0.6)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Tokens.infoBg.color, in: RoundedRectangle(cornerRadius: Tokens.bannerRadius))
            .accessibilityLabel(unavailable.a11y)
    }
}

/// A row of choices (`.segmented` > `button.tab`): one line that slides sideways, the chosen one in the accent.
///
/// | selector | value |
/// | .segmented | gap 0.4rem, padding 0.25rem and margin -0.25rem on the sides, so its tabs start at the content edge |
/// | button.tab | 0.9rem, padding 0.6rem 0.9rem, at least 44 pt tall, capsule, 1 pt `--border-strong` on `--surface`; chosen: `--accent` fill and border, `--accent-text` |
struct TabRow: View {
    let tabs: [Named]
    let selected: Int
    let a11y: String
    let choose: (Int) -> Void
    @Rem private var rem

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: rem * 0.4) {
                ForEach(Array(tabs.enumerated()), id: \.offset) { index, tab in button(tab, index) }
            }
            // The page's `role=group` with an aria-label (`Horizon 期間`): the group is inside the scroll view, which would otherwise take its place.
            .accessibilityElement(children: .contain)
            .accessibilityLabel(a11y)
            .padding(rem * 0.25)
        }
        .padding(.horizontal, -rem * 0.25)
    }

    private func button(_ tab: Named, _ index: Int) -> some View {
        let on = index == selected
        return Button { choose(index) } label: {
            zh(tab.label).lv(rem.px * 0.9).lineLimit(1)
                .foregroundStyle((on ? Tokens.accentText : Tokens.text).color)
                .padding(.horizontal, rem * 0.9 + 1).padding(.vertical, rem * 0.6) // the 1 pt border is outside the padding, as CSS's
                .frame(minHeight: Tokens.tapMin)
                .background((on ? Tokens.accent : Tokens.surface).color, in: Capsule())
                .overlay(Capsule().strokeBorder((on ? Tokens.accent : Tokens.borderStrong).color, lineWidth: 1))
        }
        .buttonStyle(.plain)
        .lookID("look-tab")
        .accessibilityLabel(tab.a11y)
        .accessibilityAddTraits(on ? .isSelected : [])
    }
}

/// A line of text with links in it, as the page's `<a>` inside a sentence: underlined, in the accent.
struct InlineText: View {
    struct Run {
        var text: String
        var href: String?
        var color: LVColor?
        var bold = false
        /// A link's accessible name where it is not its words (the page's `Rules 規則` for the link shown as `規則`).
        var a11y: String?
        /// Extra advance after the run's last character, in points (a space the page's inline box makes wider).
        var kern: CGFloat = 0
    }

    let runs: [Run]
    var size: CGFloat
    var color: LVColor = Tokens.text
    /// What the line's surroundings take of the column (a list item's bullet).
    var inset: CGFloat = 0
    @Environment(\.columnWidth) private var column
    @EnvironmentObject private var context: NativeContext
    @Environment(\.displayScale) private var scale

    var body: some View {
        lines.lv(size).textRenderer(WebUnderline(size: size, color: Tokens.accent.color, scale: scale)).foregroundStyle(color.color).tint(Tokens.accent.color)
            // The text's name is its words without the layout spaces (U+2005); each link is its own element, reached as the page's links are.
            .accessibilityElement(children: .ignore)
            .accessibilityChildren {
                Text(runs.filter { $0.href == nil }.map(\.text).joined().replacingOccurrences(of: "\u{2005}", with: "").trimmingCharacters(in: .whitespaces))
                ForEach(Array(runs.filter { $0.href != nil }.enumerated()), id: \.offset) { _, run in
                    Button(run.a11y ?? run.text) { context.open(run.href ?? "") }.accessibilityAddTraits(.isLink)
                }
            }
            .environment(\.openURL, OpenURLAction { url in
                context.open(url.relativeString)
                return .handled
            })
    }

    /// The text as one paragraph, except where its first word (with the closing mark after it: `INTC：`) is wider than the column: WebKit never breaks before the mark, so
    /// that word stands alone on the first line and runs past the column (inside the card, as D12 allows), and the rest starts on the next line; SwiftUI would break the word.
    @ViewBuilder private var lines: some View {
        if let first = runs.first, first.href == nil, case let unit = first.text.firstUnit, !unit.isEmpty,
           LVFont.width(unit, size: size, weight: first.bold ? .bold : .regular) > column - inset + 0.5 {
            VStack(alignment: .leading, spacing: 0) {
                text([Run(text: unit, color: first.color, bold: first.bold)]).fixedSize(horizontal: true, vertical: false)
                    .frame(width: column - inset, alignment: .leading) // the line keeps the column's width; the word runs past it
                text([Run(text: String(first.text.dropFirst(unit.count)), color: first.color, bold: first.bold, kern: first.kern)] + runs.dropFirst(), after: unit.last)
            }
        } else {
            text(runs)
        }
    }

    /// The runs as one Text; a link's runs carry the mark `WebUnderline` draws the page's underline under.
    private func text(_ runs: [Run], after: Character? = nil) -> Text {
        var all = Text("")
        var before = after
        for run in runs {
            var part = LVFont.attributed(run.text, size: size, weight: run.bold ? .bold : .regular, after: before)
            if let href = run.href, let url = URL(string: href) {
                part.link = url
                part.foregroundColor = Tokens.accent.color
            } else if let color = run.color {
                part.foregroundColor = color.color
            }
            if run.bold { part.inlinePresentationIntent = .stronglyEmphasized }
            if run.kern != 0 { part.kern = (part.kern ?? 0) + run.kern }
            all = all + (run.href == nil ? Text(part) : Text(part).customAttribute(WebUnderlineRun()))
            before = run.text.last ?? before
        }
        return all.closed
    }
}

/// A list item's text. The page breaks it at the line room and lets a run it never breaks (`1.645`, `價），`) that is wider run past the column, inside the card (D12); SwiftUI would
/// break the run, so once the room is measured the lines are made here (`String.wordLines`) and drawn as they are.
private struct BulletText: View {
    let item: Say
    let size: CGFloat
    @State private var room: CGFloat?

    var body: some View {
        let text = room.map { room in item.text.wordLines(room: room) { LVFont.width($0, size: size, weight: .regular) }.joined(separator: "\n") } ?? item.text
        zh(text).lv(size).fixedSize(horizontal: room != nil, vertical: false).frame(width: room, alignment: .leading)
            .frame(maxWidth: .infinity, alignment: .leading)
            .onGeometryChange(for: CGFloat.self) { $0.size.width } action: { room = $0 }
            .onChange(of: size) { room = nil }
            .accessibilityLabel(item.a11y)
    }
}

/// The disc of a list item (`::marker`): 0.355em across (6.33 pt at 17.85 pt), 0.657em before the text, its centre 0.32em above the baseline (measured: light-large-1).
struct Bullet: View {
    var size: CGFloat
    @Rem private var rem

    var body: some View {
        Circle().frame(width: size * 0.355, height: size * 0.355)
            .alignmentGuide(.firstTextBaseline) { $0.height + size * 0.14 }
            .padding(.leading, size * 0.1305)
            .frame(width: rem * 1.2, alignment: .leading)
            .accessibilityHidden(true)
    }
}

/// A bulleted list (`ul` with `padding-left: 1.2rem`).
struct BulletList: View {
    let items: [Say]
    var size: CGFloat
    var color: LVColor = Tokens.text
    var gap: CGFloat = 0
    /// The page lets a run it never breaks that is wider than the line run past the column (the method notes); where it is false the run is broken at the line's end (`.formula`).
    var runsWhole = false
    @Rem private var rem

    var body: some View {
        VStack(alignment: .leading, spacing: gap) {
            ForEach(Array(items.enumerated()), id: \.offset) { _, item in
                HStack(alignment: .firstTextBaseline, spacing: 0) {
                    Bullet(size: size)
                    if runsWhole { BulletText(item: item, size: size) }
                    else { zh(item.text).lv(size).frame(maxWidth: .infinity, alignment: .leading).accessibilityLabel(item.a11y) }
                }
                .foregroundStyle(color.color)
            }
        }
    }
}

/// A hairline of one pixel in `--border` (a `1px` border or a table rule).
struct Hairline: View {
    /// A CSS border of 1px is 1 pt tall, and takes that room in its box.
    static let thickness: CGFloat = 1
    var body: some View { Rectangle().fill(Tokens.border.color).frame(height: Self.thickness) }
}
