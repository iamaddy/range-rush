import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { LANGS } from '../i18n.js';
import { Save } from '../shell.js';
import { soundDesign } from '../sound.js';

test('Translations cover the menu, inputs, settings and rules without losing variables', async () => {
  const files = ['game.js', 'controls.js', 'hud.js', 'range.js', 'index.html'];
  const text = (await Promise.all(files.map((file) => readFile(file, 'utf8')))).join('\n');
  const keys = new Set(
    [
      ...text.matchAll(/tr\('([^']+)'/g),
      ...text.matchAll(/\bdata-t>([^<]+)</g),
      ...text.matchAll(/\bdata-t-aria="([^"]+)"/g),
    ].map((m) => m[1]),
  );
  assert.ok(keys.size > 120);
  const slots = (t) => [...t.matchAll(/\{\w+\}/g)].map((m) => m[0]).sort();
  assert.equal(LANGS.length, 21);
  for (const code of LANGS.filter((code) => code !== 'zh')) {
    const dict = JSON.parse(await readFile('lang/' + code + '.json', 'utf8'));
    for (const key of keys) {
      assert.ok(dict[key], code + ' missing ' + key);
      assert.deepEqual(slots(dict[key]), slots(key), code + ' variables ' + key);
    }
  }
});

test('Old saves are preserved. Defaults still work if storage is blocked', () => {
  const old = { coins: 142, stars: [1, 2], skin: 'desert' };
  globalThis.localStorage = {
    getItem: () => JSON.stringify(old),
    setItem: () => {
      throw new Error('quota');
    },
  };
  const saved = new Save('range', { coins: 0, stars: [], quality: 'auto' });
  assert.equal(saved.get('quality'), 'auto');
  assert.equal(saved.get('skin'), 'desert');
  saved.update((s) => s.coins++);
  assert.equal(saved.get('coins'), 143);
  globalThis.localStorage = {
    getItem: () => {
      throw new Error('private');
    },
  };
  assert.deepEqual(new Save('range', { stars: [] }).get('stars'), []);
  delete globalThis.localStorage;
});

test('Desktop, portrait and ultrawide use the available field of view within the GPU budget', async () => {
  globalThis.location = { search: '' };
  globalThis.matchMedia = () => ({ matches: false });
  const { dimensions } = await import('../viewport.js');
  for (const [w, h, dpr, mobile] of [
    [1366, 768, 1, false],
    [390, 844, 3, true],
    [3440, 1440, 2, false],
    [7680, 4320, 1, false],
    [320, 568, 2, true],
  ]) {
    const d = dimensions(w, h, dpr, mobile);
    assert.ok(Math.abs(d.w / d.h - w / h) < 1e-6);
    assert.ok(d.w >= 1080 - 1e-6 && d.h >= 1920);
    assert.ok(d.scale * d.scale * w * h <= (mobile ? 1450001 : 3700001));
    assert.ok(d.scale * Math.max(w, h) <= 4096);
  }
});

test('Sound cues distinguish material, location, critical ammo and combos', () => {
  const events = [];
  const audio = new Proxy(
    {},
    {
      get:
        (_, name) =>
        (...args) => {
          events.push([name, ...args]);
          return true;
        },
    },
  );
  const sound = soundDesign(audio);
  const collect = (fn) => {
    events.length = 0;
    fn();
    return structuredClone(events);
  };
  assert.notDeepEqual(
    collect(() => sound.hit(false)),
    collect(() => sound.hit(true)),
  );
  assert.notDeepEqual(
    collect(() => sound.shot(18, false)),
    collect(() => sound.shot(2, false)),
  );
  const combo = (n) => collect(() => sound.kill(n)).find((e) => e[1] === 'kill')[2].rate;
  assert.ok(combo(3) > combo(1));
  assert.equal(combo(4), combo(5));
  const list = ['stone', 'metal', 'paper', 'sand', 'wood'].map((kind) =>
    collect(() => sound.surface(kind, 5))[0]
      .slice(0, 4)
      .join(),
  );
  assert.equal(new Set(list).size, 5);
  const shell = collect(() => sound.shell(-0.53))[0];
  assert.equal(shell[2].pan, -0.53);
  assert.ok(shell[2].skip > 0);
  assert.ok(!shell[2].delay);
});
