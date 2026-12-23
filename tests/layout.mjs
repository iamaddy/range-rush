import { browser, serve } from './runtime.mjs';
import { LANGS } from '../i18n.js';
import assert from 'node:assert/strict';
const server = await serve(process.env.WEB_ROOT || '.');
const b = await browser();
const rows = [];
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
  // Static markup and controls must work before the renderer resolves.
  await p.route('**/vendor/engine.js', () => {});
  await p.addInitScript(() => {
    localStorage.setItem(
      'gd:range:v2',
      JSON.stringify({
        music: false,
        sfx: false,
        coins: 532661,
        bestScore: Array(30).fill(6250),
        stars: Array(30).fill(3),
      }),
    );
    window.AudioContext = window.webkitAudioContext = undefined;
  });
  p.on('pageerror', (e) => rows.push(e.message));
  for (const lang of LANGS) {
    await p.goto(server.origin + '/?lang=' + lang, { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => !!window.app);
    await p.evaluate(async () => {
      await document.fonts.ready;
      document.getElementById('loading').classList.add('done');
    });
    for (const [width, height] of [
      [1280, 720],
      [1366, 595],
      [960, 600],
      [390, 844],
      [844, 390],
      [320, 568],
      [375, 667],
      [1024, 1024],
      [2560, 1080],
      [768, 530],
      [280, 680],
      [480, 335],
    ]) {
      await p.setViewportSize({ width, height });
      const sizes = await p.evaluate(() => {
        const by = (id) => document.getElementById(id);
        const click = (s) => document.querySelector(s).click();
        const rect = (el) => el.getBoundingClientRect();
        const report = (id) => {
          const el = by(id),
            bad = [];
          if (el.scrollWidth > el.clientWidth + 1) bad.push('scrollX');
          if (el.scrollHeight > el.clientHeight + 1) bad.push('scrollY+' + (el.scrollHeight - el.clientHeight));
          const elements = Array.from(
            el.querySelectorAll('button,.brand,.coins,.logo h1,.lvl,.local-name,.kicker,.name,.keys,.toggle'),
          );
          for (const e of elements) {
            if (!e.offsetWidth) continue;
            const r = rect(e);
            if (r.left < -0.5 || r.right > innerWidth + 0.5) bad.push((e.id || e.className || e.nodeName) + '-x');
            if ((r.top < -0.5 || r.bottom > innerHeight + 0.5) && (id === 'home' || e.id === 'briefGo'))
              bad.push((e.id || e.className) + '-y');
            if (e.scrollWidth > e.clientWidth + 3 && e.nodeName === 'BUTTON')
              bad.push((e.id || e.className || e.nodeName) + '-long');
          }
          if (id === 'home') {
            const brand = el.querySelector('.brand');
            if (brand.offsetWidth && rect(brand).bottom > rect(el.querySelector('.logo h1')).top + 5)
              bad.push('top');
            const keys = el.querySelector('.keys');
            if (keys.offsetWidth && rect(keys).top < rect(by('shopBtn')).bottom) bad.push('bottom');
          }
          return bad;
        };
        const reports = {};
        dispatchEvent(new Event('resize'));
        reports.home = report('home');
        click('#settingsBtn');
        reports.settings = report('settings');
        click('#settings [data-back]');
        click('#shopBtn');
        reports.shop = report('shop');
        click('#shop [data-back]');
        click('#playBtn');
        click('[data-ch="2"]');
        reports.levels = report('levels');
        click('[data-stage="29"]');
        reports.brief = report('brief');
        click('#brief [data-back]');
        click('#levels [data-back]');
        return Object.fromEntries(Object.entries(reports).filter(([, a]) => a.length));
      });
      if (Object.keys(sizes).length) rows.push({ lang, width, height, sizes });
    }
  }
  assert.deepEqual(rows, []);
  console.log('PASS 21 languages × 12 viewports × 5 menus');
} finally {
  await b.close();
  server.close();
}
