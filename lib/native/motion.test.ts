import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { readCss } from './css';
import { motionSwift, readMotion, type MotionAnimation } from './motion';

const spec = readMotion(readCss(readFileSync(join(import.meta.dirname, '..', '..', 'app', 'globals.css'), 'utf8')));
const animation = (key: string): MotionAnimation => {
  const found = spec.animations.find((item) => item.key === key);
  assert.ok(found, `no animation ${key}; have ${spec.animations.map((item) => item.key).join(', ')}`);
  return found;
};
const POSTER = { x1: 0.2, y1: 0.7, x2: 0.2, y2: 1 };

describe('readMotion: the poster\'s intro, as globals.css plays it (04-motion.md)', () => {
  it('fades the glow in over 700 ms after 80 ms, and keeps it', () => {
    assert.deepEqual(animation('heroGlow'), {
      key: 'heroGlow',
      selector: '.hero[data-intro] .hero-glow',
      media: [],
      keyframes: 'lvGlow',
      durationMs: 700,
      delayMs: 80,
      easing: POSTER,
      iterations: 1,
      fill: 'both',
      reduced: { durationMs: 1, delayMs: 0 },
    });
  });

  it('raises the value, then its decimals 60 ms later', () => {
    assert.equal(animation('heroValue').keyframes, 'lvRise');
    assert.equal(animation('heroValue').delayMs, 140);
    assert.equal(animation('heroDecimals').delayMs, 200);
    assert.equal(animation('heroDecimals').durationMs, 560);
  });

  it('draws the line, pops the dot, ripples once, and rings a milestone', () => {
    assert.deepEqual([animation('heroChartSvg').keyframes, animation('heroChartSvg').durationMs, animation('heroChartSvg').delayMs], ['lvDraw', 900, 260]);
    assert.deepEqual(animation('heroChartSvg').easing, { x1: 0.3, y1: 0.6, x2: 0.2, y2: 1 });
    assert.deepEqual([animation('heroDot').durationMs, animation('heroDot').delayMs], [240, 1100]);
    assert.deepEqual([animation('heroDotAfter').keyframes, animation('heroDotAfter').durationMs, animation('heroDotAfter').delayMs, animation('heroDotAfter').fill], ['lvRipple', 1200, 1150, 'forwards']);
    assert.deepEqual([animation('heroRing').keyframes, animation('heroRing').durationMs, animation('heroRing').delayMs], ['lvRing', 1400, 900]);
  });

  it('plays every poster animation instantly under Reduce Motion', () => {
    for (const key of ['heroGlow', 'heroValue', 'heroDecimals', 'heroChartSvg', 'heroDot', 'heroDotAfter', 'heroRing']) {
      assert.deepEqual(animation(key).reduced, { durationMs: 1, delayMs: 0 }, key);
    }
  });

  it('reads the keyframes into numbers where it can', () => {
    assert.deepEqual(spec.keyframes.lvDraw?.map((frame) => frame.clipRight), [1, 0]);
    assert.deepEqual(spec.keyframes.lvDot?.[0], { offset: 0, opacity: 0, scale: 0.4, raw: { opacity: '0', transform: 'scale(0.4)' } });
    assert.deepEqual(spec.keyframes.lvDot?.[1], { offset: 1, opacity: 1, identity: true, raw: { opacity: '1', transform: 'none' } });
    assert.deepEqual(spec.keyframes.lvRise?.[0]?.translateY, { value: 0.45, unit: 'em' });
    assert.deepEqual(spec.keyframes.lvRipple?.map((frame) => [frame.opacity, frame.inset]), [[0.55, 0], [0, -17]]);
    assert.equal(spec.keyframes.lvGlow?.[1]?.opacity, undefined);
    assert.equal(spec.keyframes.lvGlow?.[1]?.raw.opacity, 'var(--glow-k, 1)');
  });
});

describe('readMotion: the rest of the app\'s motion', () => {
  it('reads keyword curves and seconds', () => {
    assert.deepEqual(animation('guideBanner').easing, { x1: 0, y1: 0, x2: 0.58, y2: 1 });
    assert.equal(animation('guideBanner').durationMs, 250);
    assert.deepEqual(animation('guideBanner').reduced, { none: true });
    assert.deepEqual(animation('linkPending').reduced, { none: true, transform: 'scaleX(0.6)' });
    assert.deepEqual([animation('refreshSpinner').durationMs, animation('refreshSpinner').iterations, animation('refreshSpinner').easing], [800, 'infinite', 'linear']);
    assert.deepEqual(animation('splashMarkSpan').reduced, { durationMs: 150, delayMs: 0 });
    assert.equal(animation('splash').delayMs, 12000);
  });

  it('reads transitions, one per property', () => {
    const fold = spec.transitions.find((item) => item.key === 'ruleFoldSummaryAfterTransform');
    assert.deepEqual(fold, { key: 'ruleFoldSummaryAfterTransform', selector: '.rule-fold > summary::after', media: [], property: 'transform', durationMs: 150, delayMs: 0, easing: { x1: 0.25, y1: 0.1, x2: 0.25, y2: 1 }, reduced: { none: true } });
    const theme = spec.transitions.filter((item) => item.selector === '.theme-choice button');
    assert.deepEqual(theme.map((item) => [item.key, item.property]), [['themeChoiceButtonBackgroundColor', 'background-color'], ['themeChoiceButtonColor', 'color']]);
  });

  it('leaves out what only the web tab bar and pills do', () => {
    assert.equal(spec.transitions.some((item) => item.selector.includes('.tab-bar') || item.selector.includes('.nav-')), false);
  });
});

describe('motionSwift', () => {
  const swift = motionSwift(spec);
  it('writes each animation with its curve, timing and Reduce Motion', () => {
    assert.match(swift, /static let heroGlow = LVAnimation\(keyframes: "lvGlow", duration: 0\.7, delay: 0\.08, curve: \.cubic\(0\.2, 0\.7, 0\.2, 1\), iterations: 1, fill: \.both, reduced: \.timing\(duration: 0\.001, delay: 0\)\)/);
    assert.match(swift, /static let linkPending = .*reduced: \.still\(transform: "scaleX\(0\.6\)"\)\)/);
    assert.match(swift, /static let refreshSpinner = LVAnimation\(keyframes: "refresh-spin", duration: 0\.8, delay: 0, curve: \.linear, iterations: \.infinity, fill: \.none, reduced: \.off\)/);
  });

  it('writes the keyframes', () => {
    assert.match(swift, /"lvDot": \[\n\s+LVFrame\(offset: 0, opacity: 0, scale: 0\.4\),\n\s+LVFrame\(offset: 1, opacity: 1, identity: true\),\n\s+\]/);
    assert.match(swift, /LVFrame\(offset: 0, opacity: 0, translateY: \.em\(0\.45\)\)/);
    assert.match(swift, /"toast-in": \[\n\s+LVFrame\(offset: 0, opacity: 0, translateX: \.percent\(-50\), translateY: \.percent\(-100, plusPt: -24\)\),\n\s+LVFrame\(offset: 1, opacity: 1, translateX: \.percent\(-50\), translateY: \.pt\(0\)\),/);
  });
});

describe('motionSwift: a transform never vanishes', () => {
  it('keeps in raw a transform whose functions did not all become typed fields', () => {
    const css = '.a { animation: k 1s; } @keyframes k { from { transform: translate(12px); } to { transform: translateY(calc(-100% - 1rem)); } }';
    const out = motionSwift(readMotion(readCss(css)));
    assert.match(out, /LVFrame\(offset: 0, raw: \["transform": "translate\(12px\)"\]\)/);
    assert.match(out, /LVFrame\(offset: 1, raw: \["transform": "translateY\(calc\(-100% - 1rem\)\)"\]\)/);
  });
});

