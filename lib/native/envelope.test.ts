import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { SupabaseClient } from '@supabase/supabase-js';

import { screenEnvelope } from './envelope';
import type { NativeScreenDef } from './registry';

const top = { title: null, statusBar: 'dark' as const, back: false, actions: [], segments: null };

describe('screenEnvelope: `at` is the start of the reads', () => {
  it('is taken before the model reads, not after', async () => {
    const def: NativeScreenDef = {
      id: 'demo',
      pattern: '/',
      build: async () => {
        await new Promise((done) => setTimeout(done, 30));
        return { top, body: {} };
      },
    };
    const before = Date.now();
    const envelope = await screenEnvelope(def, { supabase: {} as SupabaseClient, path: '/', params: {}, query: new URLSearchParams(), today: '2026-12-03' }, async () => []);
    const at = Date.parse(envelope.at);
    assert.ok(at >= before && at < before + 25, `at is ${at - before} ms after the reads began`);
    assert.equal(envelope.screen, 'demo');
  });
});
