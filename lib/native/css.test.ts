import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { readCss } from './css';

describe('readCss: the stylesheet as rules and keyframes', () => {
  it('reads a rule with its declarations, values collapsed to one line', () => {
    const sheet = readCss(':root {\n  --bg: #f2f5f3;\n  --font: -apple-system,\n    sans-serif;\n}\n');
    assert.deepEqual(sheet.rules, [
      { selector: ':root', media: [], line: 1, declarations: [{ property: '--bg', value: '#f2f5f3' }, { property: '--font', value: '-apple-system, sans-serif' }] },
    ]);
  });

  it('collapses a selector list over lines', () => {
    const [rule] = readCss('body,\n.red-up {\n  --up: var(--move-red);\n}').rules;
    assert.equal(rule?.selector, 'body, .red-up');
  });

  it('keeps the stack of @media a rule sits in, and its line', () => {
    const sheet = readCss('a { color: red; }\n@media (max-width: 759px) {\n  @media (prefers-reduced-motion: reduce) {\n    .x { animation: none; }\n  }\n}\n');
    assert.deepEqual(
      sheet.rules.map((rule) => [rule.selector, rule.media, rule.line]),
      [
        ['a', [], 1],
        ['.x', ['(max-width: 759px)', '(prefers-reduced-motion: reduce)'], 4],
      ],
    );
  });

  it('reads @keyframes with from, to and lists of percentages', () => {
    const sheet = readCss('@keyframes lvDot {\n  from { opacity: 0; transform: scale(0.4); }\n  50%, 60% { opacity: 0.5; }\n  to { opacity: 1; }\n}');
    assert.deepEqual(sheet.keyframes, [
      {
        name: 'lvDot',
        line: 1,
        frames: [
          { offsets: ['from'], declarations: [{ property: 'opacity', value: '0' }, { property: 'transform', value: 'scale(0.4)' }] },
          { offsets: ['50%', '60%'], declarations: [{ property: 'opacity', value: '0.5' }] },
          { offsets: ['to'], declarations: [{ property: 'opacity', value: '1' }] },
        ],
      },
    ]);
    assert.deepEqual(sheet.rules, []);
  });

  it('is not thrown off by braces inside comments, strings and url()', () => {
    const sheet = readCss("/* a { b } */\n.a::after { content: '{'; background: url(\"x{y}.png\"); }\n.b { color: blue; }");
    assert.deepEqual(
      sheet.rules.map((rule) => [rule.selector, rule.declarations.map((d) => d.value)]),
      [
        ['.a::after', ["'{'", 'url("x{y}.png")']],
        ['.b', ['blue']],
      ],
    );
  });

  it('keeps a semicolon inside parentheses as part of the value', () => {
    const [rule] = readCss('.a { background: url("data:image/svg+xml;utf8,x"); color: red }').rules;
    assert.deepEqual(rule?.declarations, [
      { property: 'background', value: 'url("data:image/svg+xml;utf8,x")' },
      { property: 'color', value: 'red' },
    ]);
  });
});
