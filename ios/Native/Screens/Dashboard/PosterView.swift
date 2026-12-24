import LongViewCore
import SwiftUI

/// The poster (app/page.tsx `Hero`; app/globals.css `.hero`, html[data-shell-top]; dump: `section.hero`), edge to edge from the top of
/// the screen, under the status bar and the shell's bar. Its ground is `--surface`; the one glow comes from the top-right corner.
///
/// | selector | value |
/// | section.hero | padding-top = the bars' height + 0.4rem (the shell's `--shell-top-inline`: the safe area's top); a 1 pt `--border` rule under it; 60vh of the same ground above it, for a pull down |
/// | div.hero-body | padding 0 1rem 0.4rem; gap 0.2rem |
/// | span.hero-date | 0.85rem, `--muted` |
/// | h1 | 1.35rem, 600; 0.5rem above |
/// | strong.hero-value | min(2.875rem, content width / 7.8), 700, SF Rounded, line height 1, tracking -0.02em; 0.35rem above; one line (D14: at the largest sizes the three runs scale together to fit the screen) |
/// | span.hero-currency | 1.125rem, `--muted`, 0.2rem to its right, no tracking |
/// | span.hero-decimals | 1.875rem, `--muted`, the value's tracking (-0.944 pt at the default size: an absolute length inherited) |
/// | span.hero-move | 0.95rem, 700 (its last span 600), gap 0.4rem, padding 0 0.8rem, at least 2rem tall, `Tokens.radiusCapsule`; 0.75rem above; the tone's soft fill and its on-soft ink |
/// | div.hero-chart | 148 pt tall (phone), the page's chart handed over (`data-native-chart="poster"`) |
/// | .hero-glow | radial-gradient(78% 92% at 100% 0%, core 0%, edge 46%, transparent 100%) at the model's `glow.k` |
///
/// Motion: the intro (`play` holds `intro`) runs when `introAllowed` turns true: glow, value and decimals rise. The chart's reveal is the page's, played under
/// the cover when the page hands the line over, so at the lift the line is drawn (as today's shell shows it); a line handed over with `reveal` while the screen
/// shows (a new data date) draws in, as the shell's does, and a line set again in place keeps its drawing. The page's dot and its ripple (`.hero-dot`, `Motion.heroDot`, `heroDotAfter`) are `display: none` inside
/// the shell once the chart is native (`.hero-chart.native-drawn .hero-dot`), so there is nothing of theirs to play; the chart draws the dot itself.
/// The ring (`play` holds `milestone`) runs around the value, `inset: -0.3em -0.4em`, 2 pt `--flat`. The haptic is the page's.
///
/// shortcut: the grain (`.hero-grain`, 6% overlay noise that only stops the glow banding) is not drawn; add it if the glow bands on a device.
struct PosterView: View {
    let poster: Poster
    /// The colour convention the model names (config sectors, as the layout marks the page).
    let direction: Direction
    let width: CGFloat
    /// The safe area's top: the status bar and the shell's bar.
    let top: CGFloat
    /// The screen's height: the ground runs on above the poster for 60vh (`.page > .hero::before`).
    let viewportHeight: CGFloat
    @EnvironmentObject private var context: NativeContext
    @Rem private var rem

    private var intro: Bool { context.play.contains("intro") }
    private var introPlaying: Bool { intro && context.introAllowed }
    #if DEBUG
    private var hasRing: Bool { poster.ring != nil || context.debugRing }
    #else
    private var hasRing: Bool { poster.ring != nil }
    #endif
    private var ring: Bool { hasRing && context.play.contains("milestone") }
    private var ringPlaying: Bool { ring && context.introAllowed }
    private var valueSize: CGFloat { min(rem.px * 2.875, (width - rem * 2) / 7.8) }

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            texts.lookFrame("poster-texts")
            chart.lookFrame("poster-chart")
            Rectangle().fill(Tokens.border.color).frame(height: 1)
        }
        .frame(width: width, alignment: .topLeading)
        .lookFrame("poster")
        .background(alignment: .top) { ground }
        .onChange(of: introPlaying, initial: true) { _, _ in noteMotion() }
        .onChange(of: ringPlaying) { _, _ in noteMotion() }
    }

    /// The date, the label, the value and the week capsule.
    private var texts: some View {
        VStack(alignment: .leading, spacing: rem * 0.2) {
            zh(poster.date).lv(rem.px * 0.85).foregroundStyle(Tokens.muted.color).fixedSize(horizontal: false, vertical: true)
            zh(poster.label).lv(rem.px * 1.35, weight: .semibold).foregroundStyle(Tokens.text.color)
                .accessibilityLabel(poster.a11y).accessibilityAddTraits(.isHeader).padding(.top, rem * 0.5)
            value.padding(.top, rem * 0.35)
            if let week = poster.week { capsule(week).padding(.top, rem * 0.75) }
        }
        .environment(\.columnWidth, width - rem * 2)
        .padding(.horizontal, rem.px)
        .padding(.top, top + rem * 0.4)
        .padding(.bottom, rem * 0.4)
        .frame(width: width, alignment: .leading)
    }

    // MARK: The value

    private var value: some View {
        let size = valueSize, line = max(size, rem.px * 1.875)
        // D14: the page's figure cannot break and runs past the screen at the largest sizes; here the whole value (currency, figure and decimals) scales
        // down together just enough to fit, and never at a size where it fits.
        let natural = naturalWidth(size)
        let k = min(1, (width - rem * 2) / natural)
        return HStack(alignment: .lastTextBaseline, spacing: 0) {
            Text(poster.value.currency).font(rounded(rem.px * 1.125)).foregroundStyle(Tokens.muted.color).padding(.trailing, rem * 0.2)
            Text(poster.value.whole).font(rounded(size)).tracking(-0.02 * size).foregroundStyle(Tokens.text.color)
            Text(poster.value.decimals).font(rounded(rem.px * 1.875)).tracking(-0.02 * size).foregroundStyle(Tokens.muted.color)
                .keyframes(Motion.heroDecimals, playing: introPlaying, enabled: intro, fontSize: rem.px * 1.875, origin: context.introOrigin)
        }
        .fixedSize()
        // The line box is the tallest of its runs at line height 1: at the largest text sizes the decimals' (1.875rem) is taller than the value.
        .frame(height: line)
        .overlay { ringMark(size) }
        .keyframes(Motion.heroValue, playing: introPlaying, enabled: intro, fontSize: size, origin: context.introOrigin)
        .scaleEffect(k, anchor: .topLeading)
        .frame(width: natural * k, height: line * k, alignment: .topLeading)
        .lookFrame("value")
        .frame(width: width - rem * 2, alignment: .leading)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(poster.value.a11y)
    }

    /// The value's width at full size (the three runs and the currency's gap), measured with the fonts it is drawn in.
    private func naturalWidth(_ size: CGFloat) -> CGFloat {
        // The currency draws with no letter-spacing; the figure and the decimals with the value's (-0.02 em of its size).
        func run(_ text: String, _ pt: CGFloat, kern: CGFloat) -> CGFloat {
            var font = UIFont.systemFont(ofSize: pt, weight: .bold)
            if let d = font.fontDescriptor.withDesign(.rounded)?.addingAttributes([.featureSettings: [[UIFontDescriptor.FeatureKey.type: 6, UIFontDescriptor.FeatureKey.selector: 0]]]) { font = UIFont(descriptor: d, size: pt) }
            return (text as NSString).size(withAttributes: [.font: font, .kern: kern]).width
        }
        return run(poster.value.currency, rem.px * 1.125, kern: 0) + rem * 0.2 + run(poster.value.whole, size, kern: -0.02 * size) + run(poster.value.decimals, rem.px * 1.875, kern: -0.02 * size)
    }

    private func rounded(_ size: CGFloat) -> Font {
        .system(size: size, weight: .bold, design: .rounded).monospacedDigit()
    }

    /// The milestone ring: out from the value, then gone.
    private func ringMark(_ size: CGFloat) -> some View {
        Capsule().strokeBorder(Tokens.flat.color, lineWidth: 2)
            .padding(EdgeInsets(top: -0.3 * size, leading: -0.4 * size, bottom: -0.3 * size, trailing: -0.4 * size))
            .keyframes(Motion.heroRing, playing: ringPlaying, enabled: ring, resting: KeyframeResting(opacity: 0), fontSize: size)
            .accessibilityHidden(true)
    }

    // MARK: The week

    private func capsule(_ week: Poster.Week) -> some View {
        let fill = weekFill(week.tone), ink = weekInk(week.tone)
        // D14: one line where it fits, as the page's; where it does not, the parts wrap onto further lines and the figure (a word that is a number)
        // is never split: it stays whole, scaled down just enough where it is wider than the line.
        // The one line is decided here, against the column, and not by ViewThatFits: that compares the line's ideal width with the width the capsule is then placed at, which
        // the layout has rounded to the device pixel, and a line that fits to the hundredth went to the wrapping branch.
        // shortcut: the middle dot is measured untrimmed (the drawn one is narrower), so a line within a point of the column wraps; fine while the page's is 258 of 340 wide.
        let size = rem.px * 0.95
        let line = [week.mark, week.change ?? ""].filter { !$0.isEmpty }.map { LVFont.width($0, size: size, weight: .bold) } + [LVFont.width(week.text, size: size, weight: .semibold)]
        let oneLine = line.reduce(0, +) + rem * 0.4 * CGFloat(line.count - 1) <= width - rem * 2 - rem * 0.8 * 2
        return Group {
            if oneLine {
                HStack(spacing: rem * 0.4) { weekParts(week) }.fixedSize()
            } else {
                FlowLayout(column: rem * 0.4, row: 0) {
                    part(week.mark, .bold)
                    if let change = week.change { FitText(text: change, size: size, inset: rem * 0.8 * 2, weight: .bold) }
                    FlowLayout(column: rem * 0.95 * 0.26, row: 0) {
                        ForEach(Array(week.text.split(separator: " ").enumerated()), id: \.offset) { _, word in
                            FitText(text: String(word), size: size, inset: rem * 0.8 * 2, weight: .semibold)
                        }
                    }
                }
            }
        }
        .foregroundStyle(ink.color)
        .padding(.horizontal, rem * 0.8)
        .frame(minHeight: rem * 2)
        .background(fill.color, in: RoundedRectangle(cornerRadius: Tokens.radiusCapsule))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(week.a11y)
    }

    @ViewBuilder private func weekParts(_ week: Poster.Week) -> some View {
        part(week.mark, .bold)
        if let change = week.change { part(change, .bold) }
        part(week.text, .semibold)
    }

    /// One part of the capsule, at its own size and weight (0.95 rem; the figure and the mark 700, the words 600).
    private func part(_ text: String, _ weight: Font.Weight) -> some View { zh(text).trimmingDot().lv(rem.px * 0.95, weight: weight) }

    private func weekFill(_ tone: String) -> LVColor {
        tone == "up" ? direction.upSoft : tone == "down" ? direction.downSoft : Tokens.flatSoft
    }

    private func weekInk(_ tone: String) -> LVColor {
        tone == "up" ? direction.upOnSoft : tone == "down" ? direction.downOnSoft : Tokens.flatOnSoft
    }

    // MARK: The chart

    private var chart: some View {
        ZStack {
            Color.clear
            // Until the page has handed the line over the place is empty, as the page's is. What the spec says is drawn as the shell draws it
            // (NativeCharts.swift): a spec that says `reveal` draws in when its view appears. NativeLayer.chart takes `reveal` off a line handed over under the
            // opening cover, where the page's own reveal has played unseen: at the lift the line is drawn.
            if let spec = context.charts[poster.chart?.chart ?? ""] { NativeChartView(spec: spec) }
        }
        .frame(width: width, height: 148)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(poster.chart?.a11y ?? "")
        .accessibilityHidden(poster.chart == nil)
    }

    // MARK: The ground and the glow

    private var ground: some View {
        // The ground runs on above the screen (`.hero::before`, 60vh), so a pull down shows more poster, not the page's ground.
        Tokens.surface.color.padding(.top, -viewportHeight * 0.6)
            .overlay { glow }
    }

    private var glow: some View {
        let tone = poster.glow.tone
        let core = tone == "up" ? direction.glowUpCore : tone == "down" ? direction.glowDownCore : Tokens.glowFlatCore
        let edge = tone == "up" ? direction.glowUpEdge : tone == "down" ? direction.glowDownEdge : Tokens.glowFlatEdge
        return GlowGradient(core: core.color, edge: edge.color)
            .padding(.bottom, 1)
            .keyframes(Motion.heroGlow, playing: introPlaying, enabled: intro, resting: KeyframeResting(opacity: poster.glow.k), origin: context.introOrigin)
            .allowsHitTesting(false)
            .accessibilityHidden(true)
    }

    // MARK: Motion

    /// Tells the look run when the one-time motions end (NativeContext.motionEnds): the last of what plays, from now.
    private func noteMotion() {
        let glow = Motion.heroGlow.delay + Motion.heroGlow.duration
        let value = Motion.heroValue.delay + Motion.heroValue.duration
        let decimals = Motion.heroDecimals.delay + Motion.heroDecimals.duration
        let ringEnd = Motion.heroRing.delay + Motion.heroRing.duration
        var ends = 0.0
        if introPlaying { ends = max(max(glow, value), decimals) }
        if ringPlaying { ends = max(ends, ringEnd) }
        if ends > 0 { context.motionEnds = max(context.motionEnds, Date().addingTimeInterval(ends)) }
    }
}

/// radial-gradient(78% 92% at 100% 0%, core 0%, edge 46%, transparent 100%): an ellipse centred on the top-right corner.
private struct GlowGradient: View {
    let core: Color
    let edge: Color

    var body: some View {
        Canvas { context, size in
            let stops = Gradient(stops: [.init(color: core, location: 0), .init(color: edge, location: 0.46), .init(color: edge.opacity(0), location: 1)])
            // In the ellipse's own units the gradient is a circle of radius 1 at the origin.
            context.translateBy(x: size.width, y: 0)
            context.scaleBy(x: size.width * 0.78, y: size.height * 0.92)
            context.fill(Path(CGRect(x: -3, y: -1, width: 4, height: 4)), with: .radialGradient(stops, center: .zero, startRadius: 0, endRadius: 1))
        }
    }
}
