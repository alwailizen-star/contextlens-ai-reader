import test from 'node:test';
import assert from 'node:assert/strict';
import {
  USER_API_KEY_HEADER,
  USER_API_KEY_STORAGE,
  buildAiHeaders,
  clearUserApiKey,
  getUserApiKey,
  hasUserApiKey,
  isPlausibleGeminiKey,
  parseAiErrorResponse,
  setUserApiKey,
  type KeyStorageLike,
} from './apiKey.ts';

function createMemoryStorage(): KeyStorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => (map.has(k) ? map.get(k)! : null),
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

test('stores, reads, checks, and clears user key in dedicated storage slot', () => {
  const store = createMemoryStorage();
  assert.equal(hasUserApiKey(store), false);
  assert.equal(getUserApiKey(store), '');

  const fakeKey = 'test_placeholder_key_value_123456';
  setUserApiKey(`  ${fakeKey}  `, store);
  assert.equal(store.getItem(USER_API_KEY_STORAGE), fakeKey);
  assert.equal(getUserApiKey(store), fakeKey);
  assert.equal(hasUserApiKey(store), true);

  clearUserApiKey(store);
  assert.equal(getUserApiKey(store), '');
  assert.equal(hasUserApiKey(store), false);
});

test('setUserApiKey with blank value clears existing key', () => {
  const store = createMemoryStorage();
  setUserApiKey('sample_key_0123456789abcdef', store);
  assert.equal(hasUserApiKey(store), true);
  setUserApiKey('   ', store);
  assert.equal(hasUserApiKey(store), false);
});

test('isPlausibleGeminiKey rejects empty, short, and whitespace-containing values', () => {
  assert.equal(isPlausibleGeminiKey(''), false);
  assert.equal(isPlausibleGeminiKey('too-short'), false);
  assert.equal(isPlausibleGeminiKey('bad key with spaces 1234567890'), false);
  assert.equal(isPlausibleGeminiKey('valid_test_key_0123456789-ABCD'), true);
});

test('buildAiHeaders puts key strictly in x-user-gemini-key header', () => {
  const store = createMemoryStorage();
  assert.deepEqual(buildAiHeaders(undefined, store), {
    'Content-Type': 'application/json',
  });

  const fakeKey = 'sample_header_key_0123456789';
  setUserApiKey(fakeKey, store);
  const headers = buildAiHeaders(undefined, store);
  assert.equal(headers['Content-Type'], 'application/json');
  assert.equal(headers[USER_API_KEY_HEADER], fakeKey);
});

test('parseAiErrorResponse maps 401/403/429 codes to Arabic UX actions', () => {
  const missing = parseAiErrorResponse(401, { code: 'MISSING_API_KEY' });
  assert.equal(missing.shouldOpenKeyModal, true);
  assert.equal(missing.isKeyIssue, true);

  const invalid = parseAiErrorResponse(401, { code: 'INVALID_API_KEY', error: 'مفتاح غير صالح' });
  assert.equal(invalid.shouldOpenKeyModal, false);
  assert.equal(invalid.isKeyIssue, true);

  const forbidden = parseAiErrorResponse(403, { code: 'FORBIDDEN_API_KEY' });
  assert.equal(forbidden.isKeyIssue, true);

  const quota = parseAiErrorResponse(429, { code: 'QUOTA_EXCEEDED' });
  assert.equal(quota.isKeyIssue, false);
  assert.equal(quota.shouldOpenKeyModal, false);
});
