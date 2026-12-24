import assert from 'node:assert/strict';
import { test } from 'node:test';

import { eventWhen, posterValue, weekMove } from './dashboard-text';
import { binRange, binTip } from './risk-text';

// The page prints each piece as its own text node, where the browser starts it on a 1/64 px step: joined, what follows
// moves by one and is drawn differently. The native screen model joins them.
test('the figures the page writes in pieces stay in pieces', () => {
  assert.deepEqual(posterValue(-145096.44), { currency: '−NT$', whole: '145,096', decimals: ['.', '44'] });
  const gain = { gain: -27.4, change: -0.00019 } as Parameters<typeof weekMove>[0];
  assert.deepEqual(weekMove(gain, 'flat'), { mark: '持平', change: ['0.02', '%'], text: ['−NT$27', ' · 近 7 天'] });
  assert.equal(weekMove({ ...gain, change: null }, 'down').change, null);
  assert.deepEqual(eventWhen({ date: '2026-12-27', time: '20:00' }), ['2026-12-27', ' 20:00']);
  assert.deepEqual(eventWhen({ date: '2026-12-27' }), ['2026-12-27']);
  const bin = { from: -0.0259, to: -0.0234, count: 1 };
  assert.deepEqual(binRange(bin), ['−2.59%', ' → ', '−2.34%']);
  assert.equal(binTip(bin, 0.02).title, '−2.59% → −2.34%');
});
