// Real WebGL, DOM and Web Audio on Chromium, without external tracking.
// Run from the repository root. Set CHROMIUM or install the Playwright browser.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { browser, serve } from './runtime.mjs';

const host = await serve(process.env.WEB_ROOT || '.');
const chrome = await browser();
const results = 'test-results';
await mkdir(results, { recursive: true });

const trEn = JSON.parse(await readFile('lang/en.json', 'utf-8'));
const cases = [];
const check = (name, body) => cases.push({ name, body });
async function pageFor({ width = 960, height = 600, touch = false, stored = {}, quiet = false } = {}) {
  const page = await chrome.newPage({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
  page.setDefaultTimeout(30000);
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.stack));
  page.on('console', (m) => {
    if (m.type() === 'error' && /shader|uncaught|typeerror|referenceerror/i.test(m.text()))
      page.errors.push(m.text());
  });
  await page.addInitScript(
    ({ stored, quiet }) => {
      if (!localStorage.getItem('gd:range:v2')) localStorage.setItem('gd:range:v2', JSON.stringify(stored));
      if (quiet) window.AudioContext = window.webkitAudioContext = undefined;
    },
    { stored, quiet },
  );
  return page;
}
const visit = (page, query = 'lang=en') =>
  page.goto(host.origin + '/?' + query, { waitUntil: 'domcontentloaded' });
const ready = (page) => page.waitForFunction(() => performance.getEntriesByName('range:ready').length);
const detailed = (page) => page.waitForFunction(() => performance.getEntriesByName('range:details').length);
const snap = (page, name) =>
  page.screenshot({ path: results + '/' + name + '.jpg', quality: 94, timeout: 50000 });
const close = async (page) => {
  const errors = page.errors;
  await page.close();
  assert.deepEqual(errors, []);
};

check('cover', async () => {
  for (const touch of [false, true]) {
    const page = await pageFor({ width: touch ? 390 : 1280, height: touch ? 844 : 720, touch, quiet: true });
    const covers = [];
    page.on('request', (request) => {
      const name = basename(new URL(request.url()).pathname);
      if (/^range-(cover|portrait)\./.test(name)) covers.push(name);
    });
    // Check the menu independently of the 3D download.
    await page.route('**/vendor/engine.js', () => {});
    await visit(page);
    const art = page.locator('.range-art img');
    await art.evaluate((img) => img.decode());
    const prefix = touch ? 'range-portrait' : 'range-cover';
    assert.deepEqual(covers, [prefix + '.avif']);
    const iconWidth = await page.locator('.brand img').evaluate(async (img) => {
      await img.decode();
      return img.naturalWidth;
    });
    assert.equal(iconWidth, 96);
    // Simulate a browser without an AVIF decoder.
    await page.locator('.range-art source[type="image/avif"]').evaluateAll((nodes) => {
      for (const node of nodes) node.remove();
    });
    await page.waitForFunction(() => document.querySelector('.range-art img').currentSrc.includes('.webp'));
    await art.evaluate((img) => img.decode());
    assert.deepEqual(covers, [prefix + '.avif', prefix + '.webp']);
    await close(page);
  }
});

check('campaign', async () => {
  const page = await pageFor({ quiet: true });
  await visit(page);
  await detailed(page);
  const summary = await page.evaluate(() => {
    // Advance the real simulation in 1/30 s increments. No rewriting scores,
    // stage thresholds, colliders, cooldowns or damage in this walkthrough.
    document.getElementById('out').requestPointerLock = undefined;
    let seed = 13452;
    const random = () => {
      seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    Math.random = random;
    app.rand = random;
    const summaries = [];
    for (const stage of [...STAGES, null]) {
      app.start(stage ? 'stage' : 'challenge', stage);
      let next = 0;
      const levels = new Set();
      for (let i = 0; i < 6000 && game.state !== 'over'; i++) {
        if (game.state === 'play') levels.add(game.level);
        if (game.state === 'play' && app.t >= next && !app.reloading && app.ammo > 0) {
          const targets = app.range.dummies.filter(
            (d) => d.active && d.alive && !d.hiding && !d.friendly && d.spawnT === 1,
          );
          const target = targets.sort((a, b) => b.tg.z - a.tg.z)[0];
          if (target) {
            const head = target.hitboxes.find((h) => h.userData.zone === 'head');
            app.aimAt(head.getWorldPosition(target.root.position.clone()));
            app.burstLeft = 1;
            next = app.t + 0.37;
          }
        }
        app.update(1 / 30);
      }
      const stageSave = JSON.parse(localStorage.getItem('gd:range:v2'));
      summaries.push({
        index: stage?.index ?? -1,
        state: game.state,
        reason: game.endReason,
        mode: stage?.mode || 'challenge',
        stars: stage ? stageSave.stars[stage.index] : -1,
        kills: game.kills,
        shots: game.shots,
        score: game.score,
        levels: levels.size,
        elapsed: game.elapsed,
        ammo: stage?.ammo,
      });
    }
    return summaries;
  });
  assert.equal(summary.length, 31);
  for (const row of summary) {
    const diagnostic = JSON.stringify(row);
    assert.equal(row.state, 'over', diagnostic);
    if (row.index >= 0) assert.ok(row.stars >= 1, diagnostic);
    if (row.mode === 'kills') assert.equal(row.reason, 'clear', diagnostic);
    if (row.mode === 'ammo') {
      assert.equal(row.reason, 'ammo', diagnostic);
      assert.equal(row.shots, row.ammo, diagnostic);
    }
    if (row.mode === 'time' || row.mode === 'challenge') assert.equal(row.reason, 'time', diagnostic);
  }
  assert.equal(summary.at(-1).levels, 5);
  assert.ok(Math.abs(summary.at(-1).elapsed - 60) < 0.04);
  assert.deepEqual(
    await page.evaluate(() =>
      ['start-request', 'play', 'first-shot', 'result'].map(
        (event) => performance.getEntriesByName('range:' + event).length,
      ),
    ),
    [1, 1, 1, 1],
  );
  console.log(
    '  levels',
    summary.length - 1,
    'stars',
    summary.slice(0, 30).reduce((sum, r) => sum + r.stars, 0),
    'challenge phases',
    summary.at(-1).levels,
  );
  await page.locator('#menuBtn').click();
  await page.locator('#playBtn').click();
  await page.locator('[data-ch="2"]').click();
  assert.equal(await page.locator('.lvl:enabled').count(), 10);
  await page.locator('[data-stage="29"]').click();
  await page.locator('#brief.show').waitFor({ state: 'visible' });
  await page.waitForTimeout(220);
  const start = await page.locator('#briefGo').boundingBox();
  assert.ok(start.y + start.height <= page.viewportSize().height);
  await snap(page, 'stage-30');
  await close(page);
});

check('combat', async () => {
  const page = await pageFor({ quiet: true });
  await visit(page);
  await detailed(page);
  const result = await page.evaluate(() => {
    document.getElementById('out').requestPointerLock = undefined;
    const range = app.range;
    const assert = (v, m) => {
      if (!v) throw Error(m);
    };
    const ticks = (n) => {
      for (let i = 0; i < n; i++) app.update(1 / 60);
    };
    app.start('challenge');
    ticks(30);
    const d = range.dummies[0];
    const aim = (y) => {
      app.aimAt(d.root.position.clone().setY(y));
      range.shoot(app.aimDir());
    };
    aim(1.22);
    assert(d.hp === 75, 'body hit');
    app.rules.armor = true;
    d.setFriendly(false, true);
    assert(d.armor.visible && d.carrier.visible && d.weapon.visible, 'reinforced target');
    aim(1.22);
    assert(d.hp === 62.5, 'armor');
    app.rules.headOnly = true;
    aim(1.22);
    assert(d.hp === 62.5, 'head only');
    const before = d.helmet.scale.clone();
    aim(1.66);
    assert(!d.alive && d.helmetFly && game.headKills === 1, 'head');
    ticks(65);
    assert(
      d.alive && d.helmet.parent === d.helmetHome.parent && d.helmet.scale.equals(before),
      'reattach helmet',
    );
    d.setFriendly(true);
    assert(!d.armor.visible && !d.carrier.visible && !d.weapon.visible, 'hostage silhouette');
    const score = game.score;
    aim(1.22);
    assert(game.friendlyHits === 1 && game.score < score && !game.combo, 'hostage');
    ticks(65);
    d.tg.life = 0.025;
    ticks(15);
    assert(game.escaped === 1, 'escape');
    app.start('challenge');
    app.held = true;
    ticks(59);
    assert(game.shots === 10, 'rate');
    app.held = false;
    app.ads = app.adsT = 1;
    app.startReload();
    ticks(30);
    assert(app.ads < 0.01 && app.reloading > 0, 'lower sights to change magazine');
    ticks(73);
    assert(app.ads > 0.9, 'return to held sights');
    assert(app.ammo === 30 && !app.reloading, 'reload');
    app.start('challenge');
    // Isolate repeated effects at a fixed game time. In high mode both
    // samples include the same shadow pass, even if app.t hasn't advanced.
    range.setQuality('high');
    const dir = app.aimDir().set(0.28, 0, -1).normalize();
    const sample = () => {
      for (let i = 0; i < 120; i++) {
        range.shoot(dir);
        for (let j = 0; j < 6; j++) range.update(1 / 60);
      }
      for (let i = 0; i < 100; i++) range.update(1 / 60);
      range.render();
      const info = range.renderer.info;
      return {
        holes: range.holes.count,
        shells: range.shells.length,
        tracers: range.tracers.length,
        children: range.scene.children.length,
        draws: info.render.calls,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
      };
    };
    const first = sample(),
      second = sample();
    range.clearFx();
    return {
      first,
      second,
      reset: [
        range.holes.count,
        range.shells.length,
        range.fx.children.length,
        range.brass.count,
        range.smoke.mesh.visible,
      ],
    };
  });
  console.log('  120/240 shots', result.first, result.second);
  assert.deepEqual(result.first, result.second);
  assert.equal(result.first.tracers, 0);
  assert.equal(result.first.holes, 96);
  assert.equal(result.first.shells, 16);
  assert.deepEqual(result.reset, [0, 0, 0, 0, false]);
  await close(page);
});

check('desktop', async () => {
  const page = await pageFor({ width: 1366, height: 768, stored: { music: false, coins: 500, stars: [2] } });
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.addInitScript(() => {
    window.started = [];
    const old = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      window.started.push([this.buffer?.duration, ...args]);
      return old.apply(this, args);
    };
  });
  await visit(page);
  await ready(page);
  await page.locator('#dailyBtn').click();
  await page.locator('#dailyBtn').click();
  assert.equal(await page.locator('#homeCoins .n').textContent(), '560');
  await page.locator('#shopBtn').click();
  await page.locator('[data-skin="black"]').click();
  await page.locator('[data-skin="black"].equipped').waitFor();
  assert.equal(await page.locator('#shop .coins .n').textContent(), '260');
  await page.keyboard.press('Escape');
  await page.locator('#settingsBtn').click();
  for (const quality of ['low', 'high', 'auto']) {
    await page.locator('[data-quality="' + quality + '"]').click();
    assert.equal(await page.evaluate(() => app.range.quality), quality);
  }
  await page.locator('#swSfx').click();
  const mutedAt = await page.evaluate(() => started.length);
  await page.locator('[data-sens="2"]').click();
  assert.equal(await page.evaluate(() => started.length), mutedAt);
  await page.locator('#swSfx').click();
  await page.keyboard.press('Escape');
  assert.ok(!requests.some((x) => x.endsWith('bgm.mp3')));
  await page.locator('#challengeBtn').click();
  await page.waitForFunction(
    () => game.state === 'play' && document.pointerLockElement === document.getElementById('out'),
  );
  assert.ok(await page.locator('.range-art').isHidden());
  // Browser-routed simultaneous buttons, not a synthetic pointer event.
  await page.mouse.move(430, 350);
  await page.mouse.down({ button: 'right' });
  await page.waitForFunction(() => app.adsT === 1);
  await page.mouse.down({ button: 'left' });
  await page.waitForFunction(() => game.shots > 0);
  await page.mouse.up({ button: 'left' });
  assert.deepEqual(await page.evaluate(() => [app.held, app.adsT]), [false, 1]);
  await page.mouse.up({ button: 'right' });
  assert.equal(await page.evaluate(() => app.adsT), 0);
  assert.ok(await page.evaluate(() => started.some((e) => Math.abs(e[0] - 1.28) < 0.05)), 'decoded shot');
  await page.keyboard.press('r');
  await page.waitForFunction(() => app.ammo === 30 && !app.reloading);
  await page.keyboard.press('p');
  await page.waitForFunction(() => game.state === 'paused' && !document.pointerLockElement);
  assert.ok(await page.locator('.range-art').isHidden());
  const ms = await page.evaluate(() => game.elapsed);
  const firstFrame = await page.evaluate(() => performance.getEntriesByName('range:first-frame')[0].startTime);
  await page.waitForTimeout(130);
  assert.equal(await page.evaluate(() => game.elapsed), ms);
  await page.locator('#resumeBtn').click();
  await page.waitForFunction(() => game.state === 'play');
  await page.waitForFunction((previous) => game.elapsed > previous, ms);
  assert.equal(
    await page.evaluate(() => performance.getEntriesByName('range:first-frame')[0].startTime),
    firstFrame,
  );
  await page.evaluate(() => document.exitPointerLock());
  await page.waitForFunction(() => game.state === 'paused');
  await page.locator('#quitBtn').click();
  await page.locator('#playBtn').click();
  await page.locator('[data-stage="1"]').click();
  await page.locator('#briefGo').click();
  await page.waitForFunction(() => game.state === 'play' && game.stage.index === 1);
  await page.keyboard.press('p');
  await page.locator('#quitBtn').click();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('gd:range:v2')));
  assert.equal(saved.skin, 'black');
  assert.equal(saved.sens, 2);
  assert.equal(saved.coins, 260);
  assert.equal(saved.stars[0], 2);
  await close(page);
});

check('unlocked', async () => {
  const page = await pageFor({ quiet: true });
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.requestPointerLock = () =>
      Promise.reject(new DOMException('refused', 'NotAllowedError'));
  });
  await visit(page);
  await ready(page);
  await page.locator('#challengeBtn').click();
  await page.waitForFunction(() => game.state === 'play');
  const yaw = await page.evaluate(() => app.yaw);
  await page.mouse.move(300, 250);
  await page.mouse.down();
  await page.mouse.move(336, 250, { steps: 3 });
  await page.mouse.up();
  assert.notEqual(await page.evaluate(() => app.yaw), yaw);
  await page.keyboard.press('a');
  await page.keyboard.press('Space');
  await page.waitForFunction(() => game.shots > 0 && app.adsT === 1);
  await page.keyboard.down('ArrowLeft');
  await page.waitForFunction((yaw) => app.yaw > yaw, yaw);
  await page.keyboard.up('ArrowLeft');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => game.state === 'paused');
  await page.keyboard.press('p');
  await page.waitForFunction(() => game.state === 'play');
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  assert.deepEqual(await page.evaluate(() => [game.state, app.held, app.adsT]), ['paused', false, 0]);
  await close(page);
});

check('touch', async () => {
  const page = await pageFor({ touch: true, width: 390, height: 844, quiet: true });
  await visit(page, 'lang=zh');
  await ready(page);
  await page.locator('#challengeBtn').tap();
  await page.waitForFunction(() => game.state === 'play');
  assert.ok(await page.locator('#fireBtn').isVisible());
  await page.locator('#adsBtn').tap();
  assert.equal(await page.evaluate(() => app.adsT), 1);
  await page.locator('#fireBtn').tap();
  await page.waitForFunction(() => game.shots > 0);
  await page.locator('#reloadBtn').tap();
  await page.waitForFunction(() => !app.reloading && app.ammo === 30);
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForFunction(() => Math.abs(app.range.camera.aspect - 844 / 390) < 0.0001);
  const controls = await page.evaluate(() =>
    ['fireBtn', 'adsBtn', 'reloadBtn', 'pauseBtn'].map((id) => {
      const button = document.getElementById(id),
        b = button.getBoundingClientRect();
      return (
        b.x >= 0 &&
        b.y >= 0 &&
        b.right <= innerWidth &&
        b.bottom <= innerHeight &&
        button.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))
      );
    }),
  );
  assert.ok(controls.every(Boolean));
  await page.locator('#pauseBtn').tap();
  await page.waitForFunction(() => game.state === 'paused');
  await close(page);
});

check('delivery', async () => {
  const page = await pageFor({ quiet: true });
  const seen = [];
  let unblock;
  const slow = new Promise((resolve) => {
    unblock = resolve;
  });
  await page.route('**/assets/packed/*', async (route) => {
    const url = new URL(route.request().url()),
      file = basename(url.pathname);
    const edge = url.hostname === 'cdn.jsdelivr.net';
    seen.push({ edge, file });
    if (!edge) return route.continue();
    if (file.startsWith('ak.')) await slow;
    const body = await readFile('assets/packed/' + file);
    await route.fulfill({ body, headers: { 'access-control-allow-origin': '*' } });
  });
  await visit(page, 'lang=en&cdn=1');
  await page.waitForFunction(() => window.app !== undefined);
  await page.locator('#challengeBtn').click();
  await page.locator('#loading.waiting').waitFor();
  assert.ok(await page.locator('#home').evaluate((el) => el.inert));
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('#home').evaluate((el) => el.inert), false);
  assert.equal(await page.evaluate(() => game.state), 'idle');
  await page.locator('#playBtn').click();
  await page.locator('[data-stage="0"]').click();
  await page.locator('#briefGo').click();
  await page.locator('#loading.waiting').waitFor();
  const requested = await page.evaluate(() => performance.getEntriesByName('range:start-request')[0].startTime);
  unblock();
  await detailed(page);
  await page.waitForFunction(() => game.state === 'play' && game.stage?.index === 0);
  assert.deepEqual(
    await page.evaluate(() => performance.getEntriesByName('range:start-request').map((m) => m.startTime)),
    [requested],
  );
  assert.equal(await page.locator('#loading').isVisible(), false);
  assert.equal(
    seen.length,
    16,
    JSON.stringify([
      seen,
      await page.evaluate(() => performance.getEntriesByName('range:cdn-fallback').map((e) => e.detail)),
    ]),
  );
  assert.ok(seen.every((s) => s.edge));
  assert.equal(await page.evaluate(() => performance.getEntriesByName('range:cdn-fallback').length), 0);
  await close(page);
});

check('fallback', async () => {
  const page = await pageFor({ quiet: true });
  const local = [],
    edge = [];
  await page.route('**/assets/packed/*', async (route) => {
    const url = new URL(route.request().url()),
      file = basename(url.pathname);
    if (url.hostname === 'cdn.jsdelivr.net') {
      edge.push(file);
      // Drop one response, truncate another and fail an HTTP request.
      if (file.startsWith('ak.')) return;
      if (file.startsWith('soldier.'))
        return route.fulfill({ body: 'short', headers: { 'access-control-allow-origin': '*' } });
      return route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' } });
    }
    local.push(file);
    if (file.startsWith('barrel.')) return route.fulfill({ status: 404 });
    return route.continue();
  });
  await visit(page, 'lang=zh&cdn=1');
  await detailed(page);
  assert.equal(edge.length, 6);
  assert.equal(local.length, 16);
  assert.ok(await page.evaluate(() => performance.getEntriesByName('range:cdn-fallback').length >= 1));
  assert.equal(await page.locator('#loading').isVisible(), false);
  await page.locator('#challengeBtn').click();
  await page.waitForFunction(
    () => game.state === 'play' && performance.getEntriesByName('range:first-frame').length,
  );
  await close(page);
});

check('recovery', async () => {
  const page = await pageFor({ quiet: true });
  const failure = '**/assets/packed/ak.*.glb';
  await page.route(failure, (route) => route.fulfill({ status: 503 }));
  await visit(page);
  await page.locator('#loading.failed.waiting').waitFor();
  assert.equal(await page.locator('#loadLabel').textContent(), trEn['加载失败']);
  await page.locator('#cancelLoad').click();
  await page.locator('#settingsBtn').click();
  await page.locator('#settings.show').waitFor();
  await page.unroute(failure);
  await Promise.all([page.waitForEvent('domcontentloaded'), page.locator('#retryLoad').click()]);
  await ready(page);
  await page.evaluate(() =>
    document.getElementById('world').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext(),
  );
  await page.locator('#loading.failed.waiting').waitFor();
  assert.ok(await page.locator('#retryLoad').isVisible());
  assert.equal(await page.locator('#loadLabel').textContent(), trEn['需要 WebGL 支持']);
  await close(page);
});

check('locale', async () => {
  const page = await pageFor({ quiet: true });
  // A never-ending locale response and a stalled renderer cannot block the menu.
  await page.route('**/vendor/engine.js', () => {});
  await page.route('**/lang/fr.json', () => {});
  await visit(page, 'lang=fr');
  await page.waitForFunction(() => !!window.app, null, { timeout: 9000 });
  const bundled = await page.evaluate(() => !!document.querySelector('script[src*="game-"]'));
  assert.equal(await page.locator('html').getAttribute('lang'), bundled ? 'en' : 'zh-CN');
  assert.equal(await page.locator('#pauseBtn').getAttribute('aria-label'), bundled ? trEn['暂停'] : '暂停');
  await page.locator('#settingsBtn').click();
  await page.locator('#settings.show').waitFor();
  await close(page);
});

check('data-saver', async () => {
  const page = await pageFor({ stored: { music: false, sfx: false, quality: 'low' } });
  const requests = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.addInitScript(() => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }));
  await visit(page);
  await detailed(page);
  await page.locator('#challengeBtn').click();
  await page.waitForFunction(() => performance.getEntriesByName('range:first-frame').length);
  assert.equal(await page.evaluate(() => app.range.quality), 'low');
  assert.equal(requests.filter((url) => url.includes('/assets/packed/')).length, 8);
  assert.equal(requests.filter((url) => url.endsWith('.mp3')).length, 0);
  if (await page.locator('script[src*="game-"]').count())
    assert.ok(!requests.some((url) => url.endsWith('/lang/en.json')));
  await close(page);
});

check('nosupport', async () => {
  const page = await pageFor({ quiet: true });
  await page.addInitScript(() => {
    const context = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return /webgl/.test(type) ? null : context.call(this, type, ...args);
    };
    for (const name of ['getItem', 'setItem'])
      Storage.prototype[name] = () => {
        throw new Error('Storage disabled');
      };
  });
  await visit(page);
  await page.locator('#loading.failed.waiting').waitFor();
  assert.equal(await page.locator('#loadLabel').textContent(), trEn['需要 WebGL 支持']);
  assert.ok(await page.locator('#retryLoad').isVisible());
  await page.locator('#cancelLoad').click();
  await page.locator('#settingsBtn').click();
  await page.locator('#swMusic').click();
  assert.equal(await page.locator('#swMusic').getAttribute('aria-pressed'), 'false');
  await close(page);
});

try {
  for (const { name, body } of cases) {
    if (process.argv.length > 2 && !process.argv.slice(2).includes(name)) continue;
    const now = Date.now();
    try {
      await body();
      console.log('PASS', name, ((Date.now() - now) / 1000).toFixed(1) + 's');
    } catch (e) {
      process.exitCode = 1;
      console.error('FAIL', name, e);
    } finally {
      for (const context of chrome.contexts()) await context.close();
    }
  }
} finally {
  await chrome.close();
  host.close();
}
