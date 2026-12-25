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
        // A horizon switch on the page removes its chart and sets it again: the gap between says nothing, so the tap holds until the new tag comes.
        .onChange(of: pageTag) { _, tag in if tag != nil { tapped = nil } }
        .onChange(of: card) { _, _ in tapped = nil }
    }

    @ViewBuilder private func notice(_ notice: RiskCard.Notice) -> some View {
        if notice.tone == "watch" {
            zh(notice.text).lv(rem.px).foregroundStyle(Tokens.warnText.color)
                .padding(.horizontal, rem * 0.8).padding(.vertical, rem * 0.6)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Tokens.warnBg.color, in: RoundedRectangle(cornerRadius: Tokens.bannerRadius))
                .accessibilityLabel(notice.a11y)
        } else {
            zh(notice.text).lv(rem.px).foregroundStyle(Tokens.muted.color)
                .padding(.vertical, rem * 0.6).frame(maxWidth: .infinity, alignment: .leading)
                .accessibilityLabel(notice.a11y)
        }
    }

    /// The horizon the page is showing: the tag on the chart it handed over, else the first (the page's own start).
    private var selected: Int {
        if let tapped { return min(tapped, card.horizons.count - 1) }
        guard let tag = pageTag else { return 0 }
        return card.horizons.firstIndex { $0.key == tag } ?? 0
    }

    /// The tag on the chart the page handed over: every horizon's line goes under the same key, read from whichever horizon has one.
    private var pageTag: String? {
        guard let key = card.horizons.lazy.compactMap({ $0.chart?.chart }).first else { return nil }
        return context.charts[key]?.tag
    }

    private var horizon: VarHorizon { card.horizons[min(selected, card.horizons.count - 1)] }

    private var figure: some View {
        VStack(alignment: .leading, spacing: rem * 0.9) {
            TabRow(tabs: card.horizons.map(\.tab), selected: selected, a11y: card.toggle.a11y) { index in
                tapped = index
                context.press("var:" + card.horizons[index].key)
            }
            stat
            zh(horizon.note).lv(rem.px).foregroundStyle(Tokens.text.color)
            chart
        }
    }

    private var stat: some View {
        VStack(alignment: .leading, spacing: rem * 0.25) {
            zh(horizon.label).lv(rem.px * 0.88).foregroundStyle(Tokens.muted.color)
            // Weight 650 (`.var-value`); D14: the figure stays on one line, scaled down just enough where the card is narrower than it (never at the default size).
            FitText(text: horizon.value, size: rem.px * 2, cssWeight: 0.35, tabular: false, lineHeight: 1.15).foregroundStyle(Tokens.text.color)
            zh(horizon.share).lv(rem.px).foregroundStyle(Tokens.text.color)
        }
        // D12: the page's `.stat` is a grid whose column grows to its widest unbreakable run (the figure, 529 pt at AX5) and runs past the card; here the
        // figure scales to the card (D14), the label and the share wrap.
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
                zh(horizon.caption).lv(rem.px * 0.88).foregroundStyle(Tokens.muted.color)
            }
        } else {
            zh(horizon.caption).lv(rem.px * 0.88).foregroundStyle(Tokens.muted.color)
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
        FoldView(openGap: 0.75, a11y: details.a11y, summary: summary, content: { parts })
            .padding(.top, Hairline.thickness + rem * 0.75) // the 1 pt border above takes room, as a CSS border does
            .accessibilitySortPriority(-1)
            .overlay(alignment: .top) { Hairline() }
    }

    /// `beyond` comes with its join (" · "), as the page prints it.
    private var summary: FoldSummaryText {
        let title = details.summary, beyond = details.beyond
        return FoldSummaryText(weight: .semibold) { size in
            let accent: Text = zhText(title, size: size, weight: .semibold).foregroundStyle(Tokens.accent.color)
            guard let beyond else { return accent.closed }
            return (accent + zhText(beyond, size: size, weight: .semibold).foregroundStyle(Tokens.muted.color)).closed
        }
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
            .padding(.top, Hairline.thickness + rem * 0.9) // the 1 pt border above takes room, as a CSS border does
            .frame(maxWidth: .infinity, alignment: .leading)
            .overlay(alignment: .top) { Hairline() }
    }
}

private struct PartTitle: View {
    let text: String
    @Rem private var rem

    var body: some View {
        zh(text).lv(rem.px, weight: .semibold).foregroundStyle(Tokens.text.color).accessibilityAddTraits(.isHeader)
    }
}

/// `details.info` inside a part: ⓘ and its name, its text folded under it.
private struct InfoFold<Content: View>: View {
    let summary: String
    let a11y: String
    @ViewBuilder let content: Content
    @Rem private var rem

    var body: some View {
        FoldView(openGap: 0.5, markerColor: Tokens.muted, markerEm: 0.85, a11y: a11y, summary: FoldSummaryText(em: 0.85) { zhText(summary, size: $0).foregroundStyle(Tokens.muted.color).closed }, content: { content })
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
            if let standIns = inputs.standIns { zh(standIns.text).lv(rem.px * 0.88).foregroundStyle(Tokens.muted.color).accessibilityLabel(standIns.a11y) }
            FoldView(fold: inputs.correlations) { ScreenTableView(table: $0) }
        }
    }
}

private struct FormulaPart: View {
    let formula: RiskDetails.Formula
    @Rem private var rem

    var body: some View {
        RiskPart {
            InfoFold(summary: formula.label, a11y: formula.a11y) { BulletList(items: formula.lines, size: rem.px * 0.9, color: Tokens.muted, gap: rem * 0.35) }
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
                FoldView(openGap: 0.3, a11y: method.a11y, summary: FoldSummaryText { zhText(method.summary, size: $0).foregroundStyle(Tokens.accent.color).closed }, content: { BulletList(items: method.notes, size: rem.px, runsWhole: true) })
                Button { context.open(method.link.href) } label: {
                    zh(method.link.label).underlined().lv(rem.px * 0.88).foregroundStyle(Tokens.accent.color).frame(minHeight: Tokens.tapMin)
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
    @Environment(\.columnWidth) private var column

    /// `details.info > .info-body` is a grid, and a grid item is never narrower than its min-content: the widest run no line may be split inside (`（2.6%）`, kinsoku held: 201.05 pt
    /// at AX5 in a 190.3 column). The page breaks the text at that width and lets the lines run past the column, inside the card (D12); here the lines are broken at it too.
    var body: some View {
        let width = max(column, MinContent.kinsokuWidth(say.text, size: rem.px * 0.9, weight: .regular))
        zh(say.text).lv(rem.px * 0.9).foregroundStyle(Tokens.muted.color)
            .frame(width: width.isFinite ? width : nil, alignment: .leading)
            .frame(width: column.isFinite ? column : nil, alignment: .leading) // the column's own width: what runs past it does not widen the card
            .frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityLabel(say.a11y)
    }
}
