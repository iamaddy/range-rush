import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { packed } from '../packed.js';
const data = await readFile('assets/packed/' + packed.ak.file);
const edge = (url) => url.hostname === 'cdn.jsdelivr.net';
const scenario = async (t, kind, search = '') => {
  globalThis.location = { search, protocol: 'https:' };
  const urls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    urls.push(url);
    assert.equal(init.referrerPolicy, 'no-referrer');
    if (!edge(url)) return new Response(data);
    if (kind === 'http') return new Response('', { status: 503 });
    if (kind === 'network') throw new TypeError('network');
    if (kind === 'corrupt') return new Response(new Uint8Array(data.length));
    if (kind === 'short') return new Response(data.slice(50));
    return new Response(data);
  });
  const api = await import('../delivery.js?test=' + kind);
  assert.deepEqual(Buffer.from(await api.asset('ak')), data);
  return { api, urls };
};
for (const kind of ['http', 'network', 'corrupt', 'short']) {
  test('Reject ' + kind + ' CDN response and stay on origin', async (t) => {
    const { api, urls } = await scenario(t, kind);
    assert.deepEqual(urls.map(edge), [true, false]);
    await api.asset('ak');
    assert.deepEqual(urls.map(edge), [true, false, false]);
  });
}
test('One request on a valid edge hit, with the pinned immutable commit', async (t) => {
  const { api, urls } = await scenario(t, 'hit');
  assert.equal(urls.length, 1);
  assert.ok(edge(urls[0]));
  assert.ok(urls[0].pathname.includes('@' + api.release + '/'));
});
test('Explicit origin-only mode does not contact the CDN', async (t) => {
  const { urls } = await scenario(t, 'local', '?cdn=0');
  assert.deepEqual(urls.map(edge), [false]);
});
