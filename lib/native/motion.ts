import type { CssDeclaration, CssRule, CssSheet } from './css';

/**
 * Every animation and transition the web app plays, read from app/globals.css for the native screens
 * (docs/prd/12-native-app.md, gate F3): the keyframes, each use with its timing and curve, and what
 * Reduce Motion does to it. `motionSwift` writes ios/Native/Theme/Generated/Motion.swift.
 */

export type Easing = { x1: number; y1: number; x2: number; y2: number } | 'linear' | { linear: string } | { steps: string };
export interface Length {
  value: number;
  unit: 'pt' | 'em' | 'percent';
  /** `calc(<value>% ± n px)`: the px added to a percent. */
  plusPt?: number;
}
export interface MotionFrame {
  offset: number;
  opacity?: number;
  translateX?: Length;
  translateY?: Length;
  scale?: number;
  /** clip-path: inset(0 <right> 0 0), as a fraction of the width. */
  clipRight?: number;
  /** inset: <n>px, the same on every side. */
  inset?: number;
  /** transform: none. */
  identity?: true;
  /** Every declaration of the frame as written. */
  raw: Record<string, string>;
}
/** What Reduce Motion does: plays it with this timing, or not at all; absent, it plays as usual. */
/** `none` with a `transform`: it does not play, and the element stands at that static transform (`animation: none; transform: scaleX(0.6)`). */
export type Reduced = { durationMs: number; delayMs: number } | { none: true; transform?: string };
export interface MotionAnimation {
  key: string;
  selector: string;
  media: string[];
  keyframes: string;
  durationMs: number;
  delayMs: number;
  easing: Easing;
  iterations: number | 'infinite';
  fill: 'none' | 'forwards' | 'backwards' | 'both';
  reduced?: Reduced;
}
export interface MotionTransition {
  key: string;
  selector: string;
  media: string[];
  property: string;
  durationMs: number;
  delayMs: number;
  easing: Easing;
  reduced?: Reduced;
}
export interface MotionSpec {
  keyframes: Record<string, MotionFrame[]>;
  animations: MotionAnimation[];
  transitions: MotionTransition[];
}

const REDUCED = 'prefers-reduced-motion: reduce';
// The web tab bar and the pills: the shell hides them (html[data-shell] .tab-bar) and draws its own bars.
const WEB_ONLY = /\.tab-bar|\.tab-lens|\.nav-/;
const KEYWORDS: Record<string, Easing> = {
  ease: { x1: 0.25, y1: 0.1, x2: 0.25, y2: 1 },
  'ease-in': { x1: 0.42, y1: 0, x2: 1, y2: 1 },
  'ease-out': { x1: 0, y1: 0, x2: 0.58, y2: 1 },
  'ease-in-out': { x1: 0.42, y1: 0, x2: 0.58, y2: 1 },
  linear: 'linear',
};
const FILLS = new Set(['none', 'forwards', 'backwards', 'both']);

/** Splits at top-level separators (commas or spaces), leaving parentheses whole. */
function split(value: string, by: ',' | ' '): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const ch of value) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (depth === 0 && ch === by) {
      if (current.trim()) parts.push(current.trim());
      current = '';
    } else current += ch;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

const time = (token: string) => (/^[\d.]+ms$/.test(token) ? parseFloat(token) : /^[\d.]+s$/.test(token) ? Math.round(parseFloat(token) * 1000) : null);

function easing(token: string): Easing | null {
  if (token in KEYWORDS) return KEYWORDS[token]!;
  const cubic = /^cubic-bezier\(([^)]*)\)$/.exec(token);
  if (cubic) {
    const [x1, y1, x2, y2] = cubic[1]!.split(',').map(Number) as [number, number, number, number];
    return { x1, y1, x2, y2 };
  }
  if (token.startsWith('linear(')) return { linear: token };
  if (token.startsWith('steps(')) return { steps: token };
  return null;
}

function camel(words: string[]): string {
  return words
    .flatMap((word) => word.split('-'))
    .filter(Boolean)
    .map((word, index) => (index === 0 ? word : word[0]!.toUpperCase() + word.slice(1)))
    .join('');
}

/** A name for a use, from the last part of its selector: `.hero[data-intro] .hero-glow` → heroGlow. */
function slug(selector: string): string {
  const compounds = split(selector, ',')[0]!.split(/\s*[>+~]\s*|\s+/);
  const words = (compound: string) => {
    const bare = compound.replace(/\[[^\]]*\]/g, '').replace(/:(not|has|where|is)\([^)]*\)/g, '').replace(/(?<!:):[a-z-]+/g, '');
    const element = /^[a-z][a-z0-9]*/.exec(bare)?.[0];
    const classes = [...bare.matchAll(/\.([a-z0-9_-]+)/gi)].map((match) => match[1]!);
    const pseudo = [...bare.matchAll(/::([a-z-]+)/g)].map((match) => match[1]!);
    return { element, classes, pseudo };
  };
  const last = words(compounds[compounds.length - 1]!);
  const before = compounds.length > 1 && last.classes.length === 0 ? words(compounds[compounds.length - 2]!).classes : [];
  return camel([...before, ...last.classes, ...(last.element ? [last.element] : []), ...last.pseudo]);
}

/** Whether a Reduce Motion rule's selector reaches this use: the same selector, or `X *` / `X *::after` over it. */
function covers(reducedSelector: string, selector: string): boolean {
  if (reducedSelector === selector) return true;
  const star = /^(.*) \*(::[a-z-]+)?$/.exec(reducedSelector);
  if (!star) return false;
  const first = selector.split(/\s+/)[0]!.replace(/\[[^\]]*\]/g, '');
  const pseudo = /::[a-z-]+$/.exec(selector)?.[0];
  return first === star[1] && selector.includes(' ') && pseudo === star[2];
}

function reducedFor(sheet: CssSheet, selector: string, kind: 'animation' | 'transition'): Reduced | undefined {
  let found: Reduced | undefined;
  for (const rule of sheet.rules) {
    if (!rule.media.some((media) => media.includes(REDUCED))) continue;
    if (!split(rule.selector, ',').some((one) => split(selector, ',').some((mine) => covers(one, mine)))) continue;
    const own = Object.fromEntries(rule.declarations.map((d) => [d.property, d.value.replace(/\s*!important$/, '')]));
    if (own[kind] === 'none') found = { none: true, ...(own['transform'] ? { transform: own['transform'] } : {}) };
    else if (kind === 'animation' && own['animation-duration'] !== undefined) {
      found = { durationMs: time(own['animation-duration']) ?? 0, delayMs: time(own['animation-delay'] ?? '0ms') ?? 0 };
    }
  }
  return found;
}

function length(token: string): Length | null {
  const calc = /^calc\(\s*(-?[\d.]+)%\s*([+-])\s*([\d.]+)px\s*\)$/.exec(token);
  if (calc) return { value: Number(calc[1]), unit: 'percent', plusPt: Number(calc[3]) * (calc[2] === '-' ? -1 : 1) };
  const match = /^(-?[\d.]+)(px|em|%)$/.exec(token);
  if (!match) return token === '0' ? { value: 0, unit: 'pt' } : null;
  return { value: Number(match[1]), unit: match[2] === 'px' ? 'pt' : match[2] === 'em' ? 'em' : 'percent' };
}

/** `translate(a, b)`, `translateX(a)`, `translateY(a)` and `scale(a)`, one level of parentheses (a calc()) allowed inside. */
const TRANSFORM_FN = /(translateX|translateY|translate|scale)\(((?:[^()]|\([^()]*\))*)\)/g;

/** The typed fields one transform function gives, or null when it has none (an argument `length()` or the scale reader refuses). */
function transformFn(fn: string, arg: string): Pick<MotionFrame, 'translateX' | 'translateY' | 'scale'> | null {
  if (fn === 'translate') {
    const at = arg.indexOf(',');
    if (at < 0) return null;
    const [x, y] = [length(arg.slice(0, at).trim()), length(arg.slice(at + 1).trim())];
    return x && y ? { translateX: x, translateY: y } : null;
  }
  if (fn === 'scale') return /^[\d.]+$/.test(arg) ? { scale: Number(arg) } : null;
  const one = length(arg);
  return one ? { [fn]: one } : null;
}

function frame(offset: number, declarations: CssDeclaration[]): MotionFrame {
  const out: MotionFrame = { offset, raw: Object.fromEntries(declarations.map((d) => [d.property, d.value])) };
  for (const { property, value } of declarations) {
    if (property === 'opacity' && /^[\d.]+$/.test(value)) out.opacity = Number(value);
    if (property === 'inset' && length(value)?.unit === 'pt') out.inset = length(value)!.value;
    if (property === 'clip-path') {
      const inset = /^inset\(\s*0\s+([\d.]+)%?\s+0\s+0\s*\)$/.exec(value);
      if (inset) out.clipRight = Number(inset[1]) / 100;
    }
    if (property === 'transform') {
      if (value === 'none') out.identity = true;
      for (const [, fn, arg] of value.matchAll(TRANSFORM_FN)) Object.assign(out, transformFn(fn!, arg!));
    }
  }
  return out;
}

function unique(key: string, taken: Set<string>, extra: string): string {
  let out = taken.has(key) ? camel([key, extra]) : key;
  for (let n = 2; taken.has(out); n++) out = `${key}${n}`;
  taken.add(out);
  return out;
}

function animationsOf(rule: CssRule, sheet: CssSheet, taken: Set<string>): MotionAnimation[] {
  const value = rule.declarations.filter((d) => d.property === 'animation').pop()?.value;
  if (!value || value === 'none') return [];
  return split(value, ',').map((one) => {
    const times: number[] = [];
    let curve: Easing | null = null;
    let iterations: MotionAnimation['iterations'] = 1;
    let fill: MotionAnimation['fill'] = 'none';
    let name = '';
    for (const token of split(one, ' ')) {
      const ms = time(token);
      if (ms !== null) times.push(ms);
      else if (easing(token)) curve = easing(token);
      else if (token === 'infinite') iterations = 'infinite';
      else if (/^[\d.]+$/.test(token)) iterations = Number(token);
      else if (FILLS.has(token)) fill = token as MotionAnimation['fill'];
      else if (!['normal', 'reverse', 'alternate', 'alternate-reverse', 'running', 'paused'].includes(token)) name = token;
    }
    const reduced = reducedFor(sheet, rule.selector, 'animation');
    return {
      key: unique(slug(rule.selector), taken, name),
      selector: rule.selector,
      media: rule.media,
      keyframes: name,
      durationMs: times[0] ?? 0,
      delayMs: times[1] ?? 0,
      easing: curve ?? KEYWORDS.ease!,
      iterations,
      fill,
      ...(reduced ? { reduced } : {}),
    };
  });
}

function transitionsOf(rule: CssRule, sheet: CssSheet, taken: Set<string>): MotionTransition[] {
  const value = rule.declarations.filter((d) => d.property === 'transition').pop()?.value;
  if (!value || value === 'none') return [];
  const reduced = reducedFor(sheet, rule.selector, 'transition');
  return split(value, ',').map((one) => {
    const tokens = split(one, ' ');
    const times = tokens.map(time).filter((ms): ms is number => ms !== null);
    const curve = tokens.map(easing).find((found) => found !== null);
    const property = tokens.find((token) => time(token) === null && !easing(token)) ?? 'all';
    return {
      key: unique(camel([slug(rule.selector), property]), taken, property),
      selector: rule.selector,
      media: rule.media,
      property,
      durationMs: times[0] ?? 0,
      delayMs: times[1] ?? 0,
      easing: curve ?? KEYWORDS.ease!,
      ...(reduced ? { reduced } : {}),
    };
  });
}

export function readMotion(sheet: CssSheet): MotionSpec {
  const keyframes: MotionSpec['keyframes'] = {};
  for (const set of sheet.keyframes) {
    keyframes[set.name] = set.frames.flatMap((f) => f.offsets.map((offset) => frame(offset === 'from' ? 0 : offset === 'to' ? 1 : parseFloat(offset) / 100, f.declarations)));
  }
  const taken = new Set<string>();
  const uses = sheet.rules.filter((rule) => !rule.media.some((media) => media.includes(REDUCED)) && !WEB_ONLY.test(rule.selector));
  return {
    keyframes,
    animations: uses.flatMap((rule) => animationsOf(rule, sheet, taken)),
    transitions: uses.flatMap((rule) => transitionsOf(rule, sheet, taken)),
  };
}

// ---------------------------------------------------------------------------
// Swift
// ---------------------------------------------------------------------------

const seconds = (ms: number) => String(ms / 1000);
function curveSwift(curve: Easing): string {
  if (curve === 'linear') return '.linear';
  if ('x1' in curve) return `.cubic(${curve.x1}, ${curve.y1}, ${curve.x2}, ${curve.y2})`;
  return `.css(${JSON.stringify('linear' in curve ? curve.linear : curve.steps)})`;
}
const reducedSwift = (reduced?: Reduced) => (!reduced ? 'nil' : 'none' in reduced ? (reduced.transform ? `.still(transform: ${JSON.stringify(reduced.transform)})` : '.off') : `.timing(duration: ${seconds(reduced.durationMs)}, delay: ${seconds(reduced.delayMs)})`);
const lengthSwift = (len: Length) => `.${len.unit}(${len.value}${len.plusPt !== undefined ? `, plusPt: ${len.plusPt}` : ''})`;
const where = (item: { selector: string; media: string[] }) => `  /// ${item.selector}${item.media.length ? ` (${item.media.join(', ')})` : ''}`;

function frameSwift(f: MotionFrame): string {
  const typed: string[] = [`offset: ${f.offset}`];
  const used = new Set<string>();
  if (f.opacity !== undefined) typed.push(`opacity: ${f.opacity}`), used.add('opacity');
  if (f.translateX) typed.push(`translateX: ${lengthSwift(f.translateX)}`);
  if (f.translateY) typed.push(`translateY: ${lengthSwift(f.translateY)}`);
  if (f.scale !== undefined) typed.push(`scale: ${f.scale}`);
  if (f.clipRight !== undefined) typed.push(`clipRight: ${f.clipRight}`), used.add('clip-path');
  if (f.inset !== undefined) typed.push(`inset: ${f.inset}`), used.add('inset');
  if (f.identity) typed.push('identity: true');
  const transform = f.raw.transform;
  // A transform leaves `raw` only when every function in it became a typed field; else it stays there, so nothing vanishes silently.
  if (transform !== undefined && (f.identity || (transform.replace(TRANSFORM_FN, '').trim() === '' && [...transform.matchAll(TRANSFORM_FN)].every(([, fn, arg]) => transformFn(fn!, arg!))))) used.add('transform');
  const rest = Object.entries(f.raw).filter(([property]) => !used.has(property));
  if (rest.length) typed.push(`raw: [${rest.map(([p, v]) => `${JSON.stringify(p)}: ${JSON.stringify(v)}`).join(', ')}]`);
  return `LVFrame(${typed.join(', ')})`;
}

export function motionSwift(spec: MotionSpec): string {
  const animations = spec.animations.flatMap((a) => [
    where(a),
    `  static let ${a.key} = LVAnimation(keyframes: ${JSON.stringify(a.keyframes)}, duration: ${seconds(a.durationMs)}, delay: ${seconds(a.delayMs)}, curve: ${curveSwift(a.easing)}, iterations: ${a.iterations === 'infinite' ? '.infinity' : a.iterations}, fill: .${a.fill}, reduced: ${reducedSwift(a.reduced)})`,
  ]);
  const transitions = spec.transitions.flatMap((t) => [
    where(t),
    `  static let ${t.key} = LVTransition(property: ${JSON.stringify(t.property)}, duration: ${seconds(t.durationMs)}, delay: ${seconds(t.delayMs)}, curve: ${curveSwift(t.easing)}, reduced: ${reducedSwift(t.reduced)})`,
  ]);
  const frames = Object.keys(spec.keyframes)
    .sort()
    .flatMap((name) => [`    ${JSON.stringify(name)}: [`, ...spec.keyframes[name]!.map((f) => `      ${frameSwift(f)},`), '    ],']);
  return [
    '// Generated by `npm run native:gen` from app/globals.css. Do not edit.',
    '// Every animation and transition the web app plays, with its keyframes and what Reduce Motion does',
    '// to it (docs/prd/12-native-app.md, gate F3). The web tab bar\'s and the pills\' motion is left out:',
    '// the shell draws its own bars. Each use is named after its selector, which its comment gives.',
    'import Foundation',
    '',
    'enum Motion {',
    ...animations,
    '',
    ...transitions,
    '',
    '  static let keyframes: [String: [LVFrame]] = [',
    ...frames,
    '  ]',
    '}',
    '',
  ].join('\n');
}
