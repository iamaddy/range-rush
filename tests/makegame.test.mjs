import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { LANGS } from '../i18n.js';
import { updatePage } from '../tools/makegame-pages.mjs';

test('The gallery, social card and gameplay captures match the host image dimensions', async () => {
  async function size(file, width, height) {
    const meta = await sharp('makegame/' + file).metadata();
    assert.deepEqual([meta.width, meta.height], [width, height], file);
  }
  await size('range-rush.webp', 384, 384);
  await size('range-rush-share.jpg', 1200, 630);
  await size('range-rush-gameplay.webp', 540, 960);
  for (const lang of LANGS) await size('preview/' + lang + '.webp', 1008, 672);
});

const old = '/static/images/gameplay/range-rush-20261205.webp';
const src = 'https://makegame.store' + old;
const template = `<link rel="canonical" href="https://makegame.store/en/games/range-rush/">
<meta property="og:image" content="${src}">
<meta property="og:image:width" content="540"><meta property="og:image:height" content="960">
<meta property="og:image:alt" content="Range Rush · Actual game screen">
<meta name="twitter:image" content="${src}">
<script type="application/ld+json">{"image": "${src}", "screenshot": "${src}"}</script>
<figure class="game-screenshot"><img src="${old}" width="540" height="960" alt="Range Rush · Actual game screen · Chinese" fetchpriority="high"></figure>
<a href="/game/range-rush/?lang=en">Play</a>`;

test('Host pages use the cover for shares and local gameplay for the figure and screenshot', () => {
  const html = updatePage(template, 'en');
  assert.equal(html.split('range-rush-share.jpg').length - 1, 3);
  assert.equal(html.split('range-rush/en.webp').length - 1, 2);
  assert.ok(html.includes('width="1008" height="672" alt="Range Rush · Actual game screen"'));
  assert.ok(html.includes('property="og:image:width" content="1200"'));
  assert.ok(html.includes('property="og:image:height" content="630"'));
  assert.ok(html.endsWith('<a href="/game/range-rush/?lang=en">Play</a>'));
  assert.ok(!html.includes(old));
});

test('Mismatched locales, incomplete templates and duplicate image fields fail before staging', () => {
  assert.throws(() => updatePage(template, 'zh'), /Unexpected/);
  assert.throws(() => updatePage(template.replace('twitter:image', 'other'), 'en'), /Check en/);
  assert.throws(() => updatePage(template + template, 'en'), /Check en/);
});
