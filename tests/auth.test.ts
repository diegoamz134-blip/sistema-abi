import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServerClient } from '@supabase/ssr';
import { NextRequest } from 'next/server';
import { proxy } from '../src/proxy';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://review.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_review';
const originalFetch = global.fetch;
after(() => { global.fetch = originalFetch; });
const userId = '10000000-0000-0000-0000-000000000001';
function session(expiry = Math.floor(Date.now() / 1000) + 3600) {
  const token = Buffer.from(JSON.stringify({ alg: 'HS256' })).toString('base64url') + '.' + Buffer.from(JSON.stringify({ sub: userId, exp: expiry, role: 'authenticated' })).toString('base64url') + '.test-signature';
  return { access_token: token, refresh_token: 'review-refresh', expires_at: expiry, expires_in: 3600, token_type: 'bearer', user: { id: userId, email: 'review@example.com', aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' } };
}
function request(value?: ReturnType<typeof session>) {
  return new NextRequest('http://localhost:3000/dashboard/pacientes', { headers: value ? { cookie: 'sb-review-auth-token=base64-' + Buffer.from(JSON.stringify(value)).toString('base64url') } : {} });
}
function json(body: unknown, status = 200) { return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }); }

test('a forged legacy cookie cannot open the dashboard', async () => {
  const req = new NextRequest('http://localhost:3000/dashboard', { headers: { cookie: 'insforge_access_token=inventado' } });
  const response = await proxy(req);
  assert.equal(response.status, 307);
  assert.equal(response.headers.get('location'), 'http://localhost:3000/');
});
test('an auth token rejected by Supabase cannot open the dashboard', async () => {
  global.fetch = async () => json({ message: 'Invalid JWT', code: 'bad_jwt' }, 401);
  assert.equal((await proxy(request(session()))).status, 307);
});
test('a valid user outside the staff list cannot open the dashboard', async () => {
  global.fetch = async url => String(url).includes('/auth/v1/user') ? json(session().user) : json(null);
  assert.equal((await proxy(request(session()))).status, 307);
});
test('valid clinic staff can open the dashboard with no-store caching', async () => {
  const calls: string[] = [];
  global.fetch = async url => { calls.push(String(url)); return String(url).includes('/auth/v1/user') ? json(session().user) : json({ enabled: true }); };
  const response = await proxy(request(session()));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.ok(calls.some(url => url.includes('/auth/v1/user')));
  assert.ok(calls.some(url => url.includes('/rest/v1/clinic_staff')));
});
test('session cookies supply the user token to database requests and profile updates', async () => {
  const value = session();
  const authHeaders: string[] = [];
  global.fetch = async (url, init) => {
    authHeaders.push(new Headers(init?.headers).get('Authorization') || '');
    return String(url).includes('/auth/v1/user') ? json(value.user) : json([]);
  };
  const client = createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: { getAll: () => [{ name: 'sb-review-auth-token', value: 'base64-' + Buffer.from(JSON.stringify(value)).toString('base64url') }], setAll: () => {} },
  });
  const query = await client.from('pacientes').select('*');
  assert.equal(query.error, null);
  const update = await client.auth.updateUser({ data: { nombre_clinica: 'Review' } });
  assert.equal(update.error, null);
  assert.ok(authHeaders.length >= 2 && authHeaders.every(header => header === 'Bearer ' + value.access_token));
});
test('expired tokens refresh cookies in the protected response', async () => {
  const refreshed = session();
  global.fetch = async url => {
    if (String(url).includes('/auth/v1/token')) return json(refreshed);
    return String(url).includes('/auth/v1/user') ? json(refreshed.user) : json({ enabled: true });
  };
  const response = await proxy(request(session(Math.floor(Date.now() / 1000) - 60)));
  assert.equal(response.status, 200);
  assert.ok(response.cookies.getAll().some(cookie => cookie.name.startsWith('sb-review-auth-token')));
});
