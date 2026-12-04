import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveApiUrl } from '../../src/lib/api.ts';

test('resolveApiUrl uses the backend origin without duplicating the API path', () => {
  assert.equal(
    resolveApiUrl('/api/v1/auth/login', 'https://medisync-api.example.com/'),
    'https://medisync-api.example.com/api/v1/auth/login'
  );
});

test('resolveApiUrl preserves relative same-origin paths when no base URL is configured', () => {
  assert.equal(resolveApiUrl('/api/v1/auth/register', ''), '/api/v1/auth/register');
});

test('resolveApiUrl leaves an already absolute URL unchanged', () => {
  assert.equal(
    resolveApiUrl('https://medisync-api.example.com/api/health', 'https://unused.example.com'),
    'https://medisync-api.example.com/api/health'
  );
});
