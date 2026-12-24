// Optional, one-time upgrade of an existing MAKEGAME static export. Work from
// the publisher's current files, preserving its copy, links and analytics.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { LANGS } from '../i18n.js';

const origin = 'https://makegame.store';
const original = '/static/images/gameplay/range-rush-20261205.webp';
const share = origin + '/static/images/gameplay/range-rush-share.jpg';

export function updatePage(html, lang) {
  if (!LANGS.includes(lang)) throw new Error('Unknown language ' + lang);
  const shot = '/static/images/gameplay/range-rush/' + lang + '.webp';
  const alt = html.match(/<meta property="og:image:alt" content="([^"]+)">/)?.[1];
  const expectedUrl = origin + (lang === 'zh' ? '' : '/' + lang) + '/games/range-rush/';
  if (!alt || !html.includes('<link rel="canonical" href="' + expectedUrl + '">')) {
    throw new Error('Unexpected Range Rush page for ' + lang);
  }
  // Match each slot once. Reject changed templates before staging files.
  const swap = (before, after) => {
    const parts = html.split(before);
    if (parts.length !== 2) throw new Error('Check ' + lang + ' template near ' + before.slice(0, 54));
    html = parts.join(after);
  };
  for (const tag of ['property="og:image"', 'name="twitter:image"']) {
    swap(tag + ' content="' + origin + original + '"', tag + ' content="' + share + '"');
  }
  swap('property="og:image:width" content="540"', 'property="og:image:width" content="1200"');
  swap('property="og:image:height" content="960"', 'property="og:image:height" content="630"');
  const name = alt.split(' · ')[0];
  swap('property="og:image:alt" content="' + alt + '"', 'property="og:image:alt" content="' + name + '"');
  swap('"image": "' + origin + original + '"', '"image": "' + share + '"');
  swap('"screenshot": "' + origin + original + '"', '"screenshot": "' + origin + shot + '"');
  const oldImage = html.match(/<figure class="game-screenshot"><img [^>]+>/)?.[0];
  if (!oldImage?.includes('src="' + original + '"')) throw new Error('Check screenshot for ' + lang);
  const image = oldImage
    .replace(original, shot)
    .replace('width="540" height="960"', 'width="1008" height="672"')
    .replace(/alt="[^"]*"/, () => 'alt="' + alt + '"');
  if (!image.includes('width="1008" height="672"') || !image.includes('alt="' + alt + '"')) {
    throw new Error('Check image attributes for ' + lang);
  }
  swap(oldImage, image);
  return html;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [source, out] = process.argv.slice(2);
  if (!source || !out || resolve(source) === resolve(out)) {
    throw new Error('Use node tools/makegame-pages.mjs <static-export> <new-staging-folder>');
  }
  const pages = await Promise.all(
    LANGS.map(async (lang) => {
      const file = join(lang === 'zh' ? '' : lang, 'games', 'range-rush', 'index.html');
      return { file, html: updatePage(await readFile(join(source, file), 'utf8'), lang) };
    }),
  );
  await mkdir(dirname(resolve(out)), { recursive: true });
  await mkdir(out);
  for (const { file, html } of pages) {
    await mkdir(dirname(join(out, file)), { recursive: true });
    await writeFile(join(out, file), html, { flag: 'wx' });
  }
  console.log('Staged ' + pages.length + ' Range Rush detail pages in ' + out);
}
