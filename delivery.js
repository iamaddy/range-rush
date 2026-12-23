import { packed } from './packed.js';

// Only data files go through the CDN. The renderer and the game always run from this origin.
export const release = '6c25a3eca369e9d3c3e0520717887a27f4e94e2d';
const cdn = 'https://cdn.jsdelivr.net/gh/iamaddy/range-rush@' + release + '/assets/packed/';
const origin = new URL('./assets/packed/', import.meta.url);
const required = ['ak', 'soldier', 'light', 'plaster_diff', 'brick_diff', 'sand_diff'];
const bytes = required.reduce((sum, key) => sum + packed[key].bytes, 0);
let offline = false;

function useCDN() {
  const requested = new URLSearchParams(location.search).get('cdn');
  return !offline && (requested === '1' || (requested !== '0' && location.protocol === 'https:'));
}

// Abandon a stalled edge, including bodies that start but never complete. Keep
// a longer deadline for the origin on slow networks. A failed CDN isn't retried
// for every decoration. Same-length corrupt files fail the digest check, too.
async function download(base, { file, bytes }, timeout, priority) {
  const signal = new AbortController();
  const timer = setTimeout(() => signal.abort(), timeout);
  try {
    const res = await fetch(new URL(file, base), {
      signal: signal.signal,
      credentials: 'same-origin',
      priority,
      referrerPolicy: 'no-referrer',
    });
    if (!res.ok) throw new Error(file + ' HTTP ' + res.status);
    const data = await res.arrayBuffer();
    if (data.byteLength !== bytes) throw new Error('Incomplete asset: ' + file);
    if (globalThis.crypto?.subtle) {
      const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', data), 0, 6);
      const hex = Array.from(hash, (b) => b.toString(16).padStart(2, '0')).join('');
      if (file.split('.')[1] !== hex) throw new Error('Corrupt asset: ' + file);
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

export async function asset(name, priority = 'low') {
  const entry = packed[name];
  if (useCDN()) {
    try {
      // Tiny follow-up maps can sit behind a busy shader compiler or the
      // other nine low-priority responses. They never hold up gameplay.
      const budget = priority === 'high' ? 2600 + entry.bytes / 100 : 11000 + entry.bytes / 60;
      return await download(cdn, entry, budget, priority);
    } catch (err) {
      offline = true;
      performance.mark('range:cdn-fallback', { detail: { name, reason: err.message } });
    }
  }
  return download(origin, entry, 18000, priority);
}

export async function coreAssets(report) {
  let done = 0;
  const entries = await Promise.all(
    required.map(async (name) => {
      const data = await asset(name, 'high');
      done += data.byteLength;
      report(done / bytes);
      return [name, data];
    }),
  );
  return Object.fromEntries(entries);
}
