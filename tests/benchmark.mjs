// node tests/benchmark.mjs /path/to/old-checkout 3
// Cold navigations, same Chromium/SwiftShader and gzip host. Excludes sound
// and external CDN variability. The native host page is measured separately.
import { browser, serve } from './runtime.mjs';
if (!process.argv[2]) throw new Error('Provide a checkout of c581bee as the first argument.');
const previous = await serve(process.argv[2], true);
const proposed = await serve('dist');
const rounds = Number(process.argv[3] || 3);
const results = [];
async function measure(site, variant) {
  const b = await browser();
  try {
    const page = await b.newPage({ viewport: { width: 1366, height: 768 } });
    page.on('pageerror', (err) => console.error(err.message));
    const session = await page.context().newCDPSession(page);
    await session.send('Network.enable');
    await session.send('Network.setCacheDisabled', { cacheDisabled: true });
    await session.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 60,
      downloadThroughput: 1250000,
      uploadThroughput: 250000,
    });
    await page.addInitScript(() => {
      // No extra speech/music requests. Click at the earliest usable menu.
      window.AudioContext = window.webkitAudioContext = undefined;
      HTMLCanvasElement.prototype.requestPointerLock = undefined;
      const observe = new MutationObserver(() => {
        const done = document.getElementById('loading')?.classList.contains('done');
        const menu = performance.getEntriesByName('range:menu')[0];
        if (!window.app || !(done || menu)) return;
        observe.disconnect();
        performance.mark('bench:menu');
        const render = app.render;
        app.render = function (...args) {
          const gameFrame = game.state === 'play';
          render.apply(this, args);
          if (!gameFrame) return;
          app.render = render;
          performance.mark('bench:render');
          requestAnimationFrame(() => performance.mark('bench:present'));
        };
        document.getElementById('challengeBtn').click();
      });
      observe.observe(document, { subtree: true, attributes: true, childList: true });
    });
    await page.goto(site.origin + '/?lang=en&cdn=0', { waitUntil: 'domcontentloaded', timeout: 65000 });
    await page.waitForFunction(() => performance.getEntriesByName('bench:present').length, null, {
      timeout: 65000,
    });
    if (site === proposed) await page.waitForFunction(() => performance.getEntriesByName('range:details').length);
    const stats = await page.evaluate(() => {
      app.pause();
      const source = [
        ...performance.getEntriesByType('navigation'),
        ...performance.getEntriesByType('resource'),
      ].filter((e) => e.name.startsWith(location.origin + '/'));
      const at = (name) => Math.round(performance.getEntriesByName(name)[0]?.startTime ?? 0);
      return {
        menuMs: at('bench:menu'),
        renderMs: at('bench:render'),
        nextFrameMs: at('bench:present'),
        size: source.reduce((s, e) => s + e.decodedBodySize, 0),
        encoded: source.reduce((s, e) => s + e.encodedBodySize, 0),
        requests: source.length,
        scene: document.getElementById('stage').clientWidth + '×' + document.getElementById('stage').clientHeight,
      };
    });
    console.log(JSON.stringify({ variant, ...stats }));
    return { variant, ...stats };
  } finally {
    await b.close();
  }
}
try {
  for (let i = 0; i < rounds; i++) {
    const order = [
      [previous, 'base'],
      [proposed, 'dist'],
    ];
    for (const [host, name] of i % 2 ? order.reverse() : order) results.push(await measure(host, name));
  }
  for (const variant of ['base', 'dist']) {
    const runs = results.filter((row) => row.variant === variant);
    const median = (key) => runs.map((row) => row[key]).sort((a, b) => a - b)[Math.floor(runs.length / 2)];
    console.log(variant, 'median in ms', median('menuMs'), median('renderMs'), median('nextFrameMs'));
  }
} finally {
  previous.close();
  proposed.close();
}
