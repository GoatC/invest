import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { displayStrings } from './parity';

describe('displayStrings: the words a screen model puts on screen (gate F4)', () => {
  it('collects every string but accessible names and identifiers', () => {
    assert.deepEqual(
      displayStrings({ title: '總市值', a11y: 'Portfolio value 總市值', href: '/', rows: [{ id: 'q', key: 'k', value: 'NT$1,234', tone: 'up', kind: 'x', symbol: 'bell', line: 'us_stocks' }], n: 3, ok: true, none: null }),
      ['總市值', 'NT$1,234'],
    );
  });

  it('leaves out a name for VoiceOver whatever it is called: a11y, chartA11y', () => {
    assert.deepEqual(displayStrings({ chart: 'poster', chartA11y: 'Rise 漲', tabA11y: '1 week', tab: '1 週', hintA11y: 'x' }), ['1 週']);
  });

  it('keeps each string once, in order', () => {
    assert.deepEqual(displayStrings(['甲', ['乙', '甲']]), ['甲', '乙']);
  });
});
