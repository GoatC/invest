import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { displayStrings, NOT_SHOWN } from './parity';

describe('displayStrings: the words a screen model puts on screen (gate F4)', () => {
  it('collects every string but accessible names and identifiers', () => {
    assert.deepEqual(
      displayStrings({ title: '總市值', a11y: 'Portfolio value 總市值', href: '/', rows: [{ id: 'q', key: 'k', value: 'NT$1,234', tone: 'up', kind: 'x', symbol: 'bell', line: 'us_stocks' }], n: 3, ok: true, none: null }),
      ['總市值', 'NT$1,234'],
    );
  });

  it('leaves out a chart\'s key and every name for VoiceOver, and nothing else', () => {
    assert.deepEqual(displayStrings({ chart: 'poster', a11y: 'Rise 漲', tab: { label: '1 週', a11y: '1 week' }, chartA11y: '顯示' }), ['1 週', '顯示']);
    // A skipped key skips a string only: an object under it (a ChartRef that gains a display field) is still read.
    assert.deepEqual(displayStrings({ chart: { chart: 'poster', a11y: 'Rise', note: '註' } }), ['註']);
  });

  it('holds the same keys as the Mac\'s F4 list (ios/tests/fidelity.sh) and the spec', () => {
    const script = readFileSync(join(import.meta.dirname, '..', '..', 'ios', 'tests', 'fidelity.sh'), 'utf8');
    const listed = /NOT_SHOWN = \{([^}]*)\}/.exec(script)?.[1]?.match(/["'][^"']*["']/g)?.map((word) => word.slice(1, -1)) ?? [];
    assert.ok(listed.length > 0, 'found the list in fidelity.sh');
    assert.deepEqual([...NOT_SHOWN].sort(), listed.sort());
    const spec = readFileSync(join(import.meta.dirname, '..', '..', 'docs', 'prd', '12-native-app.md'), 'utf8');
    for (const key of NOT_SHOWN) assert.ok(spec.includes(`\`${key}\``), `${key} is in the spec`);
  });

  it('keeps each string once, in order', () => {
    assert.deepEqual(displayStrings(['甲', ['乙', '甲']]), ['甲', '乙']);
  });
});
