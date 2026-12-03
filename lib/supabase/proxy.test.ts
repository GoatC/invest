import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { NextRequest } from 'next/server';

import { signedOutResponse } from './proxy';

describe('the proxy, for a request without a session', () => {
  it('answers the native app\'s API with 401 JSON, never a redirect', async () => {
    const response = signedOutResponse(new NextRequest('http://localhost/api/native/v1/screen?path=%2F'));
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: 'signed-out' });
  });

  it('still sends a page to the login page, without its query', () => {
    const response = signedOutResponse(new NextRequest('http://localhost/holdings?view=map'));
    assert.equal(response.status, 307);
    assert.equal(response.headers.get('location'), 'http://localhost/login');
  });
});
