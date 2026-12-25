import LongViewCore
import SwiftUI

/// Warnings as tiles (components/alert-tiles.tsx), as html[data-shell] draws them: one white group of rows with a hairline
/// between, the status badge first (dump: `section.card > details.rule-fold > div.alert-group > ul.alert-tiles`).
///
/// | selector | value |
/// | ul.alert-tiles | `--surface`, radius 22 (--radius-lg), rows one column, no gap |
/// | li.alert-tile | padding 0.75rem 1rem (0.75rem 0 inside an ordinary card: `inCard`); gap 0.3rem; hairline of one device pixel (0.333 pt measured) `--border` above all but the first |
/// | span.alert-top | 0.85rem, gap 0.35rem |
/// | span.alert-icon | 1.4rem circle, 0.8rem, 800; alert `--status-critical`, watch `--warn-badge` (ink `--warn-badge-ink`), ok `--ok-text`, info `--info-text`; ink `--surface` |
/// | span.alert-code | 0.75rem, 800, padding 0 0.35rem, 2 pt border and text in the status colour (alert `--danger-text`, watch `--warn-text`, ok `--ok-text`, else `--accent`), radius 6 |
/// | span.alert-title | 0.85rem, `--muted` |
/// | strong.alert-value | 1.1rem, 700, right; alert `--danger-text`, watch `--warn-text` |
/// | span.alert-gauge | height 6, radius 3, `--border`; fill `--ok-text` (`--danger-text` past the limit); ticks 2 × 12 pt, the limit `--text`, the target `--ok-text`; the bar runs to 1.15 × the largest figure |
/// | span.alert-chip | 0.75rem, padding 0.05rem 0.45rem, capsule, `--bg`, `--muted`; its figure 700 `--text`; gap 0.25rem |
///
/// The top row wraps as the page's flex-wrap does (FlowLayout): at the largest text sizes the icon, the title and the value sit on lines of
/// their own, the value at the trailing edge (`margin-left: auto`).
struct AlertTilesView: View {
    let tiles: AlertTiles
    var inCard = false
    @EnvironmentObject private var context: NativeContext
    @Environment(\.displayScale) private var displayScale
    @Rem private var rem

    var body: some View {
        VStack(spacing: 0) {
            ForEach(Array(tiles.items.enumerated()), id: \.element.key) { index, tile in
                if index > 0 { Rectangle().fill(Tokens.border.color).frame(height: 1 / displayScale) }
                row(tile)
            }
        }
        .background(Tokens.surface.color)
        .clipShape(RoundedRectangle(cornerRadius: Tokens.radiusLg, style: .continuous))
    }

    @ViewBuilder private func row(_ tile: AlertTile) -> some View {
        let content = tileBody(tile)
        if let link = tile.link {
            Button { context.open(link.href) } label: { content.contentShape(Rectangle()) }
                .buttonStyle(.plain)
                .accessibilityLabel(tile.a11y)
                .accessibilityHint(link.a11y)
        } else {
            content.accessibilityElement(children: .combine).accessibilityLabel(tile.a11y)
        }
    }

    private func tileBody(_ tile: AlertTile) -> some View {
        VStack(alignment: .leading, spacing: rem * 0.3) {
            topRow(tile)
            if let gauge = tile.gauge { AlertGaugeBar(gauge: gauge) }
            if !tile.chips.isEmpty { chips(tile.chips) }
        }
        .padding(.vertical, rem * 0.75)
        .padding(.horizontal, inCard ? 0 : rem * 1)
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    private func topRow(_ tile: AlertTile) -> some View {
        FlowLayout(column: rem * 0.35, row: rem * 0.35, alignment: .firstTextBaseline) {
            badge(tile)
            if let code = tile.code { codeBox(code, tone: tile.tone) }
            zh(tile.title).lv(rem.px * 0.85).foregroundStyle(Tokens.muted.color)
            if let value = tile.value {
                zh(value).lv(rem.px * 1.1, weight: .bold).foregroundStyle(ToneStyle.value(tile.tone).color).flowTrailing()
            }
        }
    }

    private func badge(_ tile: AlertTile) -> some View {
        StatusMark(text: tile.icon, size: rem.px * 0.8, weight: .heavy).foregroundStyle(ToneStyle.badgeInk(tile.tone).color)
            .frame(width: rem * 1.4, height: rem * 1.4)
            .background(ToneStyle.badge(tile.tone).color, in: Circle())
    }

    private func codeBox(_ code: String, tone: String) -> some View {
        let status = ToneStyle.status(tone).color
        let frame = RoundedRectangle(cornerRadius: Tokens.alertCodeRadius).strokeBorder(status, lineWidth: 2)
        return zh(code).lv(rem.px * 0.75, weight: .heavy).foregroundStyle(status).padding(.horizontal, rem * 0.35).overlay(frame)
    }

    private func chips(_ chips: [AlertChip]) -> some View {
        FlowLayout(column: rem * 0.25, row: rem * 0.25) {
            ForEach(chips, id: \.label) { chip in self.chip(chip) }
        }
    }

    private func chip(_ chip: AlertChip) -> some View {
        let figure: Text = Text(chip.value).fontWeight(.bold).foregroundStyle(Tokens.text.color)
        let line: Text = (zhText(chip.label, size: rem.px * 0.75) + Text(" ") + figure).closed
        return line.lv(rem.px * 0.75).foregroundStyle(Tokens.muted.color)
            .padding(.horizontal, rem * 0.45).padding(.vertical, rem * 0.05)
            .background(Tokens.bg.color, in: Capsule())
            .accessibilityLabel(chip.a11y)
    }
}

private struct AlertGaugeBar: View {
    let gauge: AlertGauge

    var body: some View {
        GeometryReader { box in
            let top = max(gauge.value, gauge.limit, gauge.target ?? 0) * 1.15
            let at = { (value: Double) -> CGFloat in top > 0 ? CGFloat(min(1, max(0, value / top))) * box.size.width : 0 }
            let fill: Color = (gauge.value > gauge.limit ? Tokens.dangerText : Tokens.okText).color
            // The track and the fill are 6 pt high; only the ticks (12 pt, 3 pt above and below) stand out of them.
            ZStack(alignment: .topLeading) {
                RoundedRectangle(cornerRadius: Tokens.alertGaugeRadius).fill(Tokens.border.color).frame(height: 6)
                RoundedRectangle(cornerRadius: Tokens.alertGaugeRadius).fill(fill).frame(width: at(gauge.value), height: 6)
                if let target = gauge.target { tick(Tokens.okText).offset(x: at(target), y: -3) }
                tick(Tokens.text).offset(x: at(gauge.limit), y: -3)
            }
        }
        .frame(height: 6)
        .accessibilityHidden(true)
    }

    private func tick(_ color: LVColor) -> some View { Rectangle().fill(color.color).frame(width: 2, height: 12) }
}

/// The colours a tone names (app/globals.css `.alert-*`, `.status-icon`): the model says `alert`, `watch`, `info`, `ok`, never a hex.
enum ToneStyle {
    static func badge(_ tone: String) -> LVColor {
        switch tone {
        case "alert": return Tokens.statusCritical
        case "watch": return Tokens.warnBadge
        case "ok": return Tokens.okText
        default: return Tokens.infoText
        }
    }
    static func badgeInk(_ tone: String) -> LVColor { tone == "watch" ? Tokens.warnBadgeInk : Tokens.surface }
    static func status(_ tone: String) -> LVColor {
        switch tone {
        case "alert": return Tokens.dangerText
        case "watch": return Tokens.warnText
        case "ok": return Tokens.okText
        default: return Tokens.accent
        }
    }
    static func value(_ tone: String) -> LVColor { tone == "alert" || tone == "watch" ? status(tone) : Tokens.text }
}
