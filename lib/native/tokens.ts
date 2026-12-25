import { AXIS_LABEL_PT, BAR_EDGE, BAR_RADIUS, GRID_DASH, TOOLTIP } from '../chart-shell';
import { DONUT_MARK } from '../donut-text';
import { CUTOFF_LABEL_PT, CUTOFF_LINE_WIDTH } from '../risk-text';
import type { CssSheet } from './css';

/**
 * The colours and sizes the native screens draw with (docs/prd/12-native-app.md, gate F1), read from
 * app/globals.css as the iOS shell's web view sees them: the base theme under the shell's own values
 * (html[data-shell]), light and dark, the colour convention (red or green up), and each class's
 * line colour. `tokensSwift` writes them as ios/Native/Theme/Generated/Tokens.swift.
 */
export interface Tokens {
  light: Record<string, string>;
  dark: Record<string, string>;
  /** Each convention's names (up, down-soft, …) and the token each one stands for (move-red, …). */
  direction: { redUp: Record<string, string>; greenUp: Record<string, string> };
  lines: Record<string, { line: string; ink: string }>;
  /** The mark's colours where a class has no line of its own (html[data-shell] .tick-mark). */
  defaultLine: { line: string; ink: string };
  rootFontPx: number;
  bodyLineHeight: number;
  /** The border radii the native components draw with, by the name Tokens.swift gives them (RADII). */
  radii: Record<string, number>;
  /** The shadow the slice card floats with (`.slice-card`'s last layer: `0 8px 24px rgba(…)`): offset y, blur and colour. */
  sliceCardShadow: { y: number; blur: number; color: string };
}

/** The globals.css literals a native component needs as radii: Tokens.swift name → the rule that sets its `border-radius`. */
export const RADII: Record<string, string> = {
  alertCodeRadius: 'html[data-shell] .alert-code',
  alertGaugeRadius: '.alert-gauge',
  bannerRadius: '.banner',
  chartKeyRectRadius: '.chart-key.rect',
  chartKeyLineRadius: '.chart-key.line',
  meterRadius: '.meter',
  sliceBarRadius: '.slice-bar',
};

const SHELL = 'html[data-shell]';
const LINE = /^html\[data-shell\] \[data-line='([a-z_]+)'\]$/;
// The web's own layout room (its tab bar, the safe area): the native bars place themselves.
const WEB_ONLY = /^(tabbar-|safe-|shell-)/;

function props(sheet: CssSheet, selector: string): Record<string, string> {
  const found: Record<string, string> = {};
  for (const rule of sheet.rules) {
    if (rule.selector !== selector || rule.media.length > 0) continue;
    for (const { property, value } of rule.declarations) if (property.startsWith('--')) found[property.slice(2)] = value;
  }
  return found;
}

function declared(sheet: CssSheet, selector: string, property: string): string | undefined {
  return sheet.rules.filter((rule) => rule.selector === selector && rule.media.length === 0).flatMap((rule) => rule.declarations.filter((d) => d.property === property)).pop()?.value;
}

/** `var(--name, fallback)` → [name, fallback]; the fallback may hold parentheses of its own. */
function varParts(value: string, from: number): { name: string; fallback?: string; end: number } | null {
  let depth = 0;
  for (let i = from + 4; i < value.length; i++) {
    if (value[i] === '(') depth++;
    else if (value[i] === ')') {
      if (depth === 0) {
        const inner = value.slice(from + 4, i);
        const comma = inner.indexOf(',');
        const name = (comma < 0 ? inner : inner.slice(0, comma)).trim().replace(/^--/, '');
        return { name, ...(comma < 0 ? {} : { fallback: inner.slice(comma + 1).trim() }), end: i + 1 };
      }
      depth--;
    }
  }
  return null;
}

function resolve(value: string, theme: Record<string, string>, seen: Set<string> = new Set()): string | undefined {
  let out = '';
  let at = 0;
  for (let i = value.indexOf('var(', at); i >= 0; i = value.indexOf('var(', at)) {
    const parts = varParts(value, i);
    if (!parts) return undefined;
    const raw = seen.has(parts.name) ? undefined : theme[parts.name];
    const replaced = raw !== undefined ? resolve(raw, theme, new Set([...seen, parts.name])) : parts.fallback !== undefined ? resolve(parts.fallback, theme, seen) : undefined;
    if (replaced === undefined) return undefined;
    out += value.slice(at, i) + replaced;
    at = parts.end;
  }
  return out + value.slice(at);
}

function resolveAll(theme: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(theme)) {
    const resolved = resolve(value, theme);
    if (resolved !== undefined && !WEB_ONLY.test(name)) out[name] = resolved;
  }
  return out;
}

const referenced = (convention: Record<string, string>) =>
  Object.fromEntries(Object.entries(convention).flatMap(([name, value]) => {
    const match = /^var\(--([a-z0-9-]+)\)$/.exec(value);
    return match ? [[name, match[1]!]] : [];
  }));

/** The last layer of a `box-shadow` list, `0 8px 24px rgba(31, 42, 58, 0.12)` → y 8, blur 24, that colour. */
function sliceCardShadow(value: string | undefined): Tokens['sliceCardShadow'] {
  const layer = /(-?[\d.]+)(?:px)?\s+(-?[\d.]+)px\s+([\d.]+)px\s+(rgba?\([^)]*\))\s*$/.exec(value ?? '');
  return { y: layer ? parseFloat(layer[2]!) : NaN, blur: layer ? parseFloat(layer[3]!) : NaN, color: layer?.[4] ?? '' };
}

export function readTokens(sheet: CssSheet): Tokens {
  const root = props(sheet, ':root');
  const shell = props(sheet, SHELL);
  // Specificity order: :root < :root:where(dark) < html[data-shell] < html[data-shell]:where(dark).
  const light = resolveAll({ ...root, ...shell });
  const dark = resolveAll({ ...root, ...props(sheet, ":root:where([data-theme='dark'])"), ...shell, ...props(sheet, "html[data-shell]:where([data-theme='dark'])") });
  const mark = props(sheet, `${SHELL} .tick-mark`);
  const fallbackOf = (value: string | undefined, name: string) => (value ? varParts(value, value.indexOf('var(')) : null)?.fallback ?? (name === 'ink' ? '#ffffff' : '#5f6d7c');
  const defaultLine = fallbackOf(mark.c, 'line');
  const defaultInk = fallbackOf(mark['c-ink'], 'ink');
  const lines: Tokens['lines'] = {};
  for (const rule of sheet.rules) {
    const match = LINE.exec(rule.selector);
    if (!match || rule.media.length > 0) continue;
    const own = Object.fromEntries(rule.declarations.map((d) => [d.property, d.value]));
    lines[match[1]!] = { line: own['--line'] ?? defaultLine, ink: own['--line-ink'] ?? defaultInk };
  }
  return {
    light,
    dark,
    direction: { redUp: referenced(props(sheet, 'body, .red-up')), greenUp: referenced(props(sheet, 'body:has(#green-up), .green-up')) },
    lines,
    defaultLine: { line: defaultLine, ink: defaultInk },
    rootFontPx: parseFloat(declared(sheet, SHELL, 'font-size') ?? 'NaN'),
    bodyLineHeight: parseFloat(declared(sheet, `${SHELL} body`, 'line-height') ?? 'NaN'),
    radii: Object.fromEntries(Object.entries(RADII).map(([name, selector]) => [name, parseFloat(declared(sheet, selector, 'border-radius') ?? 'NaN')])),
    sliceCardShadow: sliceCardShadow(declared(sheet, '.slice-card', 'box-shadow')),
  };
}

// ---------------------------------------------------------------------------
// Swift
// ---------------------------------------------------------------------------

const camel = (name: string) => name.replace(/-([a-z0-9])/g, (_, c: string) => c.toUpperCase());

/** `#rgb`, `#rrggbb`, `rgb()` / `rgba()` → 0xRRGGBB and alpha; anything else is not a colour here. */
export function rgba(value: string): { hex: string; alpha: number } | null {
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(value);
  if (short) return { hex: `${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`.toUpperCase(), alpha: 1 };
  const long = /^#([0-9a-f]{6})$/i.exec(value);
  if (long) return { hex: long[1]!.toUpperCase(), alpha: 1 };
  const fn = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(value);
  if (fn) return { hex: [fn[1], fn[2], fn[3]].map((c) => Number(c).toString(16).padStart(2, '0')).join('').toUpperCase(), alpha: fn[4] === undefined ? 1 : Number(fn[4]) };
  return null;
}

function colour(light: string, dark: string): string | null {
  const l = rgba(light);
  const d = rgba(dark);
  if (!l || !d) return null;
  const alpha = (a: number, name: string) => (a === 1 ? '' : `, ${name}: ${a}`);
  return `LVColor(light: 0x${l.hex}${alpha(l.alpha, 'lightAlpha')}, dark: 0x${d.hex}${alpha(d.alpha, 'darkAlpha')})`;
}

const px = (value: string) => (/^-?\d*\.?\d+px$/.test(value) ? parseFloat(value) : null);

export function tokensSwift(tokens: Tokens): string {
  const colours: string[] = [];
  const lengths: string[] = [];
  const skipped: string[] = [];
  for (const name of Object.keys(tokens.light).sort()) {
    const light = tokens.light[name]!;
    const dark = tokens.dark[name] ?? light;
    const asColour = colour(light, dark);
    const asLength = px(light) !== null && px(dark) === px(light) ? px(light) : null;
    if (asColour) colours.push(`  static let ${camel(name)} = ${asColour}`);
    else if (asLength !== null) lengths.push(`  static let ${camel(name)}: CGFloat = ${asLength}`);
    else skipped.push(name);
  }
  const line = (value: string) => colour(value, value);
  const lineCases = Object.keys(tokens.lines)
    .sort()
    .map((key) => `    case "${key}": return LVLine(line: ${line(tokens.lines[key]!.line)}, ink: ${line(tokens.lines[key]!.ink)})`);
  const directionNames = Object.keys(tokens.direction.redUp).sort();
  const directionVars = directionNames.map(
    (name) =>
      `  var ${camel(name)}: LVColor {\n    switch self {\n    case .redUp: return Tokens.${camel(tokens.direction.redUp[name]!)}\n    case .greenUp: return Tokens.${camel(tokens.direction.greenUp[name] ?? tokens.direction.redUp[name]!)}\n    }\n  }`,
  );
  return [
    '// Generated by `npm run native:gen` from app/globals.css. Do not edit.',
    '// The shell\'s colours and sizes (html[data-shell] over :root, light and dark), the classes\' line',
    '// colours and the colour convention (docs/prd/12-native-app.md, gate F1).',
    `// Not colours or px lengths, so not here: ${skipped.join(', ')}.`,
    'import CoreGraphics',
    '',
    'enum Tokens {',
    ...colours,
    ...lengths,
    `  static let rootFontPt: CGFloat = ${tokens.rootFontPx}`,
    `  static let bodyLineHeight: CGFloat = ${tokens.bodyLineHeight}`,
    ...Object.entries(tokens.radii).map(([name, value]) => `  static let ${name}: CGFloat = ${value}`),
    '  // The charts\' marks (lib/chart-shell.ts, lib/risk-text.ts): the page\'s ECharts options read the same constants.',
    `  static let chartBarRadius: CGFloat = ${BAR_RADIUS}`,
    `  static let chartBarEdge: CGFloat = ${BAR_EDGE}`,
    `  static let chartLabelPt: CGFloat = ${AXIS_LABEL_PT}`,
    `  static let chartGridDash: [CGFloat] = [${GRID_DASH.join(', ')}]`,
    `  static let chartCutoffWidth: CGFloat = ${CUTOFF_LINE_WIDTH}`,
    `  static let chartCutoffLabelPt: CGFloat = ${CUTOFF_LABEL_PT}`,
    `  static let donutCornerRadius: CGFloat = ${DONUT_MARK.cornerRadius}`,
    `  static let donutTargetOpacity: Double = ${DONUT_MARK.targetOpacity}`,
    `  static let tooltipRadius: CGFloat = ${TOOLTIP.radius}`,
    `  static let tooltipShadowY: CGFloat = ${TOOLTIP.shadowY}`,
    `  static let tooltipShadowBlur: CGFloat = ${TOOLTIP.shadowBlur}`,
    `  static let tooltipShadowColor = ${colour(TOOLTIP.shadow, TOOLTIP.shadow)}`,
    `  static let tooltipPadX: CGFloat = ${TOOLTIP.padX}`,
    `  static let tooltipPadY: CGFloat = ${TOOLTIP.padY}`,
    `  static let tooltipTextPt: CGFloat = ${TOOLTIP.textPt}`,
    '  // The slice card\'s shadow (app/globals.css .slice-card, its last box-shadow layer).',
    `  static let sliceCardShadowY: CGFloat = ${tokens.sliceCardShadow.y}`,
    `  static let sliceCardShadowBlur: CGFloat = ${tokens.sliceCardShadow.blur}`,
    `  static let sliceCardShadowColor = ${colour(tokens.sliceCardShadow.color, tokens.sliceCardShadow.color)}`,
    '',
    '  /// A chart palette entry by its name (`chart1` … `chart8`), as a screen model names a colour.',
    '  static func chartColor(_ name: String) -> LVColor {',
    '    switch name {',
    ...Object.keys(tokens.light)
      .filter((name) => /^chart-\d+$/.test(name))
      .sort()
      .map((name) => `    case "${camel(name)}": return ${camel(name)}`),
    '    default: return chart1',
    '    }',
    '  }',
    '',
    '  /// A class\'s line colour and the ink on it (html[data-shell] [data-line]); any other key gets the default.',
    '  static func line(_ key: String) -> LVLine {',
    '    switch key {',
    ...lineCases,
    `    default: return LVLine(line: ${line(tokens.defaultLine.line)}, ink: ${line(tokens.defaultLine.ink)})`,
    '    }',
    '  }',
    '}',
    '',
    '/// Which colour goes up (body, .red-up: Taiwan\'s red up by default; .green-up when chosen on Sectors).',
    'enum Direction {',
    '  case redUp, greenUp',
    '',
    ...directionVars,
    '}',
    '',
  ].join('\n');
}
