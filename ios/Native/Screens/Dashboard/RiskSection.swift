import LongViewCore
import SwiftUI

/// The Value at Risk card (components/risk-card.tsx, risk-charts.tsx `VarFigure`, risk-details.tsx): the figure with its toggle and line, and
/// everything behind it folded under it, all drawn natively from `risk.details` (the page's own distribution chart is not handed over).
///
/// | selector | value |
/// | section.card#value-at-risk | as Card; a card with an ⓘ has one more row's gap (0.9rem) before its fold: the ⓘ's own empty grid row |
/// | div.form | gap 0.9rem: the tabs, the stat, the note, the chart |
/// | div.stat | gap 0.25rem: the label 0.88rem `--muted`, the figure (`.var-value`: 2rem, 650, line 1.15, proportional digits), the share 1rem |
/// | p | the note, 1rem |
/// | figure.chart-figure | the page's `var` chart, 72 pt tall, then the caption 0.88rem `--muted`; gap 0.5rem |
///
/// The toggle is pressed on the page too (`context.press`, `data-shell-item="var:<key>"`), so the page's next hand-over of `var` is the other horizon's.
///
/// shortcut: the figure's 650 weight is drawn semibold; upgrade with a variable-weight font.
struct RiskSection: View {
    /// The fragment `/risk` redirects to (`/#value-at-risk`): the screen opens scrolled here.
    static let anchor = "value-at-risk"

    let section: ScreenSection<RiskCard>
    @Rem private var rem

    var body: some View {
        switch section {
        case .unavailable(let unavailable): UnavailableBanner(unavailable: unavailable)
        case .shown(let card): RiskCardView(card: card).id(Self.anchor)
        }
    }
}

private struct RiskCardView: View {
    let card: RiskCard
    /// A tab just pressed, until the page's chart says it shows that horizon (`tag`): the choice itself is the page's, never kept here.
    @State private var tapped: Int?
    @EnvironmentObject private var context: NativeContext
    @Rem private var rem

    var body: some View {
        Card(title: card.title, info: card.info.map { ($0.text, $0.a11y, $0.mark) }, a11y: card.a11y) {
            if let notice = card.notice { self.notice(notice) }
            if !card.horizons.isEmpty { figure }
            RiskDetailsView(details: card.details).padding(.top, card.info == nil ? 0 : rem * 0.9)
        }
        .onChange(of: pageTag) { _, _ in tapped = nil }
        .onChange(of: card) { _, _ in tapped = nil }
    }

    @ViewBuilder private func notice(_ notice: RiskCard.Notice) -> some View {
        if notice.tone == "watch" {
            Text(notice.text).lv(rem).foregroundStyle(Tokens.warnText.color)
                .padding(.horizontal, rem * 0.8).padding(.vertical, rem * 0.6)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Tokens.warnBg.color, in: RoundedRectangle(cornerRadius: Tokens.bannerRadius))
                .accessibilityLabel(notice.a11y)
        } else {
            Text(notice.text).lv(rem).foregroundStyle(Tokens.muted.color)
                .padding(.vertical, rem * 0.6).frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityLabel(notice.a11y)
        }
    }

    /// The horizon the page is showing: the tag on the chart it handed over, else the first (the page's own start).
    private var selected: Int {
        if let tapped { return min(tapped, card.horizons.count - 1) }
        guard let tag = context.charts[card.horizons.first?.chart?.chart ?? ""]?.tag else { return 0 }
        return card.horizons.firstIndex { $0.key == tag } ?? 0
    }

    private var pageTag: String? { context.charts[card.horizons.first?.chart?.chart ?? ""]?.tag }

    private var horizon: VarHorizon { card.horizons[min(selected, card.horizons.count - 1)] }

    private var figure: some View {
        VStack(alignment: .leading, spacing: rem * 0.9) {
            TabRow(tabs: card.horizons.map(\.tab), selected: selected, a11y: card.toggle.a11y) { index in
                tapped = index
                context.press("var:" + card.horizons[index].key)
            }
            stat
            Text(horizon.note).lv(rem).foregroundStyle(Tokens.text.color)
            chart
        }
    }

    private var stat: some View {
        VStack(alignment: .leading, spacing: rem * 0.25) {
            Text(horizon.label).lv(rem * 0.88).foregroundStyle(Tokens.muted.color)
            Text(horizon.value).lv(rem * 2, weight: .semibold, lineHeight: 1.15, tabular: false).foregroundStyle(Tokens.text.color).fixedSize(horizontal: true, vertical: false)
            Text(horizon.share).lv(rem).foregroundStyle(Tokens.text.color)
        }
        // The page's `.stat` is a grid whose one column is as wide as the card or its widest unbreakable run, whichever is more (the figure, 529 pt at AX5;
        // `container-type: inline-size` takes the grid's own width out of it): the label and the share lie in that width, past the card's edge at AX5.
        .modifier(WidestRun())
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(horizon.a11y)
    }

    @ViewBuilder private var chart: some View {
        if let ref = horizon.chart {
            VStack(alignment: .leading, spacing: rem * 0.5) {
                ZStack {
                    Color.clear
                    if let spec = context.charts[ref.chart] { NativeChartView(spec: spec) }
                }
                .frame(height: 72)
                .accessibilityElement(children: .ignore)
                .accessibilityLabel(ref.a11y)
                Text(horizon.caption).lv(rem * 0.88).foregroundStyle(Tokens.muted.color)
            }
        } else {
            Text(horizon.caption).lv(rem * 0.88).foregroundStyle(Tokens.muted.color)
        }
    }
}

/// Lays its one child out at the offered width or the child's narrowest width (its unbreakable runs), whichever is more, but is itself only as
/// wide as it is offered: the child runs past the card's edge, the card stays the page's width (a `fixedSize` would widen the card and everything in it).
private struct WidestRun: ViewModifier {
    func body(content: Content) -> some View { RunLayout { content } }

    private struct RunLayout: Layout {
        private func inner(_ proposal: ProposedViewSize, _ subviews: Subviews) -> CGSize {
            let narrowest = subviews[0].sizeThatFits(ProposedViewSize(width: 0, height: nil)).width
            let width = max(proposal.width ?? 0, narrowest)
            return subviews[0].sizeThatFits(ProposedViewSize(width: width, height: nil))
        }

        func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
            let size = inner(proposal, subviews)
            return CGSize(width: proposal.width ?? size.width, height: size.height)
        }

        func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
            subviews[0].place(at: bounds.origin, anchor: .topLeading, proposal: ProposedViewSize(inner(proposal, subviews)))
        }
    }
}

// MARK: - Behind the figure

/// `details.risk-details`: folded under the figure; opened, its parts one under the other (D10 of the phase plan: all native).
///
/// | selector | value |
/// | details.risk-details | a 1 pt `--border` rule above, 0.75rem padding above the summary; summary 600 `--accent`, then ` · ` and the share beyond in `--muted`; 0.75rem under it when open |
/// | div.risk-part | a 1 pt `--border` rule above, 0.9rem padding above; parts 0.9rem apart; its own parts 0.9rem apart |
/// | h3 | 1rem, 600 |
/// | details.info > summary | ⓘ and its name, 0.85rem `--muted`, its triangle first; the body 0.5rem under it, 0.9rem `--muted`, gap 0.5rem |
/// | details (a table) | its summary in `--accent`, the table right under it |
/// | the method's list | bulleted, 0.3rem under its summary, 1rem; then 0.88rem above, a 44 pt link in 0.88rem `--accent` |
private struct RiskDetailsView: View {
    let details: RiskDetails
    @Rem private var rem

    var body: some View {
        FoldView(openGap: 0.75, a11y: details.a11y, label: { summary }, content: { parts })
            .padding(.top, rem * 0.75)
            .overlay(alignment: .top) { Hairline() }
    }

    private var summary: some View {
        // `beyond` comes with its join (" · "), as the page prints it.
        let accent: Text = Text(details.summary).foregroundStyle(Tokens.accent.color)
        let beyond: Text = Text(details.beyond ?? "").foregroundStyle(Tokens.muted.color)
        return (details.beyond == nil ? accent : accent + beyond).lv(rem, weight: .semibold)
    }

    private var parts: some View {
        VStack(alignment: .leading, spacing: rem * 0.9) {
            if let distribution = details.distribution { DistributionPart(distribution: distribution) }
            if let inputs = details.inputs { InputsPart(inputs: inputs) }
            if let formula = details.formula { FormulaPart(formula: formula) }
            if let weekly = details.weekly { RiskPart { FoldView(fold: weekly) { ScreenTableView(table: $0) } } }
            MethodPart(method: details.method)
        }
    }
}

private struct RiskPart<Content: View>: View {
    @ViewBuilder let content: Content
    @Rem private var rem

    var body: some View {
        VStack(alignment: .leading, spacing: rem * 0.9) { content }
            .padding(.top, rem * 0.9)
            .frame(maxWidth: .infinity, alignment: .leading)
            .overlay(alignment: .top) { Hairline() }
    }
}

private struct PartTitle: View {
    let text: String
    @Rem private var rem

    var body: some View {
        Text(text).lv(rem, weight: .semibold).foregroundStyle(Tokens.text.color).accessibilityAddTraits(.isHeader)
    }
}

/// `details.info` inside a part: ⓘ and its name, its text folded under it.
private struct InfoFold<Content: View>: View {
    let summary: String
    let a11y: String
    @ViewBuilder let content: Content
    @Rem private var rem

    var body: some View {
        FoldView(openGap: 0.5, a11y: a11y, label: { Text(summary).lv(rem * 0.85).foregroundStyle(Tokens.muted.color) }, content: { content })
    }
}

private struct DistributionPart: View {
    let distribution: RiskDetails.Distribution

    var body: some View {
        RiskPart {
            PartTitle(text: distribution.title)
            FactsView(facts: distribution.facts)
            InfoFold(summary: distribution.info.summary, a11y: distribution.info.a11y) { SayText(say: distribution.info.content) }
            HistogramView(histogram: distribution.histogram)
            FoldView(fold: distribution.returns) { ScreenTableView(table: $0) }
        }
    }
}

private struct InputsPart: View {
    let inputs: RiskDetails.Inputs
    @Rem private var rem

    var body: some View {
        RiskPart {
            PartTitle(text: inputs.title)
            InfoFold(summary: inputs.info.summary, a11y: inputs.info.a11y) { SayText(say: inputs.info.content) }
            ScreenTableView(table: inputs.table)
            if let standIns = inputs.standIns { Text(standIns.text).lv(rem * 0.88).foregroundStyle(Tokens.muted.color).accessibilityLabel(standIns.a11y) }
            FoldView(fold: inputs.correlations) { ScreenTableView(table: $0) }
        }
    }
}

private struct FormulaPart: View {
    let formula: RiskDetails.Formula
    @Rem private var rem

    var body: some View {
        RiskPart {
            InfoFold(summary: formula.label, a11y: formula.a11y) { BulletList(items: formula.lines, size: rem * 0.9, color: Tokens.muted, gap: rem * 0.35) }
        }
    }
}

private struct MethodPart: View {
    let method: RiskDetails.Method
    @EnvironmentObject private var context: NativeContext
    @Rem private var rem

    var body: some View {
        RiskPart {
            VStack(alignment: .leading, spacing: 0) {
                FoldView(openGap: 0.3, a11y: method.a11y, label: { FoldSummary(text: method.summary, weight: .regular) }, content: { BulletList(items: method.notes, size: rem) })
                Button { context.open(method.link.href) } label: {
                    Text(method.link.label).lv(rem * 0.88).foregroundStyle(Tokens.accent.color).frame(minHeight: Tokens.tapMin)
                }
                .buttonStyle(.plain)
                .accessibilityLabel(method.link.a11y)
                .padding(.vertical, rem * 0.88)
            }
        }
    }
}

/// A fold's body text (`.info-body`): 0.9rem, `--muted`.
private struct SayText: View {
    let say: Say
    @Rem private var rem

    var body: some View {
        Text(say.text).lv(rem * 0.9).foregroundStyle(Tokens.muted.color).frame(maxWidth: .infinity, alignment: .leading).accessibilityLabel(say.a11y)
    }
}
