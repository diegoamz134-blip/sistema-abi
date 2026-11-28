import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { fetcher, fetchCount } from '../src/lib/fetchers';

process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://review.supabase.co';
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_review';
const originalFetch = global.fetch;
after(() => { global.fetch = originalFetch; });

test('reports read beyond the API row limit instead of truncating the data', async () => {
  const offsets: number[] = [];
  global.fetch = async url => {
    const start = Number(new URL(String(url)).searchParams.get('offset') || 0);
    offsets.push(start);
    const end = Math.min(start + 1000, 1505);
    return new Response(JSON.stringify(Array.from({ length: end - start }, (_, i) => ({ id: start + i }))), { headers: { 'Content-Type': 'application/json', 'Content-Range': `${start}-${end - 1}/1505` } });
  };
  const data = await fetcher('ventas:{"order":["fecha",{"ascending":true}]}');
  assert.equal(data.length, 1505);
  assert.deepEqual(offsets, [0, 1000]);
});
test('dashboard counters use the exact count without downloading or counting capped rows', async () => {
  let method: string | undefined;
  global.fetch = async (_url, init) => {
    method = init?.method;
    return new Response(null, { headers: { 'Content-Range': '*/2510' } });
  };
  assert.equal(await fetchCount('pacientes:{"select":"id","count":"exact"}'), 2510);
  assert.equal(method, 'HEAD');
});
test('database and malformed-query failures are surfaced to the caller', async () => {
  global.fetch = async () => new Response(JSON.stringify({ message: 'permission denied', code: '42501' }), { status: 403, headers: { 'Content-Type': 'application/json' } });
  await assert.rejects(fetcher('pacientes:{}'), { message: 'permission denied' });
  await assert.rejects(fetcher('pacientes:{broken'), SyntaxError);
});
