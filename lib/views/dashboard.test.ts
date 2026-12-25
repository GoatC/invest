import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { SupabaseClient } from '@supabase/supabase-js';

import { DataError } from '@/lib/data/core';

import { loadDashboardView } from './dashboard';

type Reply = { data: unknown; error: { message: string } | null };

/** A client whose every query, however it is chained, answers with `reply(table)`. */
const answering = (reply: (table: string) => Reply) => {
  const chainOf = (answer: Reply): unknown => {
    const chain: unknown = new Proxy(() => chain, {
      get: (_target, key) => (key === 'then' ? (done: (value: unknown) => unknown) => done(answer) : chain),
      apply: () => chain,
    });
    return chain;
  };
  return { from: (table: string) => chainOf(reply(table)) } as unknown as SupabaseClient;
};

const EMPTY: Reply = { data: [], error: null };

describe('loadDashboardView', () => {
  it('is the DataError of the holdings read when that read fails', async () => {
    const view = await loadDashboardView(answering(() => ({ data: null, error: { message: 'permission denied' } })), '2026-12-03');
    assert.ok(view instanceof DataError);
    assert.match(view.detail, /permission denied/);
  });

  it('gives a view from empty tables', async () => {
    const view = await loadDashboardView(answering(() => EMPTY), '2026-12-03');
    assert.ok(!(view instanceof DataError), String(view));
    assert.equal(view.today, '2026-12-03');
    assert.ok(!(view.risk instanceof DataError));
  });

  it("keeps a failed section's DataError beside the sections that read", async () => {
    const view = await loadDashboardView(answering((table) => (table === 'nav_snapshots' ? { data: null, error: { message: 'down' } } : EMPTY)), '2026-12-03');
    assert.ok(!(view instanceof DataError), String(view));
    assert.ok(view.risk instanceof DataError);
    assert.equal(view.risk.table, 'nav_snapshots');
  });
});
