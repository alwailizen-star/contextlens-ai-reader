import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AiClientError,
  GEMINI_INTERACTIONS_ENDPOINT,
  extractInteractionOutputText,
  mapGeminiHttpError,
  translate,
  verifyKey,
} from './aiClient.ts';

test('extractInteractionOutputText pulls trailing model_output text and ignores thought steps', () => {
  const text = extractInteractionOutputText({
    steps: [
      { type: 'user_input', content: [{ type: 'text', text: 'hi' }] },
      { type: 'thought', summary: [{ type: 'text', text: 'internal reasoning' }] },
      { type: 'model_output', content: [{ type: 'text', text: '{"t":"المشتقة"}' }] },
    ],
  });
  assert.equal(text, '{"t":"المشتقة"}');
});

test('mapGeminiHttpError sanitizes 401/403/429 responses without leaking raw body', () => {
  const e401 = mapGeminiHttpError(401, {
    error: { status: 'UNAUTHENTICATED', message: 'secret detail should not leak' },
  });
  assert.equal(e401.code, 'INVALID_API_KEY');
  assert.equal(e401.isKeyIssue, true);
  assert.equal(e401.message.includes('secret detail'), false);

  const e403 = mapGeminiHttpError(403, { error: { status: 'PERMISSION_DENIED' } });
  assert.equal(e403.code, 'FORBIDDEN_API_KEY');
  assert.equal(e403.isKeyIssue, true);

  const e429 = mapGeminiHttpError(429, { error: { status: 'RESOURCE_EXHAUSTED' } });
  assert.equal(e429.code, 'QUOTA_EXCEEDED');
  assert.equal(e429.isKeyIssue, false);
});

test('extension mode sends key strictly in x-goog-api-key header and never in URL query', async () => {
  let seenUrl = '';
  let seenHeaders: Record<string, string> = {};
  const fakeKey = 'sample_extension_key_0123456789';

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    seenUrl = String(input);
    seenHeaders = (init?.headers || {}) as Record<string, string>;
    return new Response(
      JSON.stringify({
        steps: [{ type: 'model_output', content: [{ type: 'text', text: '{"t":"المشتقة"}' }] }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;

  const result = await translate(
    { text: 'derivative' },
    { target: 'extension', apiKey: fakeKey, fetchImpl: mockFetch },
  );

  assert.equal(seenUrl, GEMINI_INTERACTIONS_ENDPOINT);
  assert.equal(seenUrl.includes('?key='), false);
  assert.equal(seenUrl.includes(fakeKey), false);
  assert.equal(seenHeaders['x-goog-api-key'], fakeKey);
  assert.equal(seenHeaders['x-user-gemini-key'], undefined);
  assert.equal(result.translation, 'المشتقة');
});

test('extension mode verifyKey rejects missing key with MISSING_API_KEY', async () => {
  await assert.rejects(
    () => verifyKey('', { target: 'extension' }),
    (err: unknown) =>
      err instanceof AiClientError &&
      err.code === 'MISSING_API_KEY' &&
      err.status === 401 &&
      err.shouldOpenKeyModal === true,
  );
});

test('web mode routes requests to /api/ai/* with x-user-gemini-key header', async () => {
  let seenUrl = '';
  let seenHeaders: Record<string, string> = {};
  const fakeKey = 'sample_web_mode_key_0123456789';

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    seenUrl = String(input);
    seenHeaders = (init?.headers || {}) as Record<string, string>;
    return new Response(
      JSON.stringify({ valid: true }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }) as typeof fetch;

  const res = await verifyKey(fakeKey, { target: 'web', fetchImpl: mockFetch });
  assert.equal(res.valid, true);
  assert.equal(seenUrl, '/api/ai/verify-key');
  assert.equal(seenHeaders['x-user-gemini-key'], fakeKey);
  assert.equal(seenHeaders['x-goog-api-key'], undefined);
});
