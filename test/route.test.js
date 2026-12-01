import assert from 'node:assert/strict';
import test from 'node:test';

import { parseRoute } from '../src/core/route.js';

test('parseRoute reads session ids from both Perplexity hosts', () => {
  assert.equal(
    parseRoute('https://www.perplexity.ai/session/1e1ec5b5-7273-4aa7-a1ad-1682a891e1fc').threadId,
    '1e1ec5b5-7273-4aa7-a1ad-1682a891e1fc'
  );
  assert.equal(parseRoute('https://perplexity.ai/session/abc-123?x=1').threadId, 'abc-123');
});

test('parseRoute ignores non-session and non-Perplexity URLs', () => {
  assert.equal(parseRoute('https://www.perplexity.ai/').threadId, null);
  assert.equal(parseRoute('https://www.perplexity.ai/search/abc').threadId, null);
  assert.equal(parseRoute('https://example.com/session/abc').threadId, null);
  assert.equal(parseRoute('not a url').threadId, null);
});

test('parseRoute preserves the full URL', () => {
  const route = parseRoute('https://www.perplexity.ai/session/abc?x=1#y');
  assert.equal(route.url, 'https://www.perplexity.ai/session/abc?x=1#y');
});
