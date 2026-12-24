// Optional deployment build. The source tree is still a runnable static site.
// Emit solely runtime files. Neither the uncompressed CC0 masters nor test
// fixtures, development dependencies or other project files belong in dist.
import { build, transform } from 'esbuild';
import { mkdir, copyFile, readFile, writeFile, readdir, unlink } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { packed } from '../packed.js';
import { LANGS } from '../i18n.js';

const site = process.argv.includes('--makegame');
const siteRoot = 'dist-makegame';
const dest = site ? join(siteRoot, 'game', 'range-rush') : 'dist';
await mkdir(dest, { recursive: true });
const hash = (data) => createHash('sha256').update(data).digest('hex').slice(0, 12);
const copy = async (source, name = source, root = dest) => {
  await mkdir(join(root, dirname(name)), { recursive: true });
  await copyFile(source, join(root, name));
};
// The gallery and gameplay image URLs are shared by all language editions.
const share = 'static/images/gameplay/range-rush-share.jpg';
if (site) {
  await copy('makegame/range-rush.webp', 'static/images/gallery/icons/range-rush.webp', siteRoot);
  await copy('makegame/range-rush-gameplay.webp', 'static/images/gameplay/range-rush-20261205.webp', siteRoot);
  await copy('makegame/range-rush-share.jpg', share, siteRoot);
  for (const lang of LANGS) {
    await copy('makegame/preview/' + lang + '.webp', 'static/images/gameplay/range-rush/' + lang + '.webp', siteRoot);
  }
}
for (const folder of ['assets/fonts', 'assets/sfx', 'vendor', 'lang']) {
  for (const item of await readdir(folder)) {
    if (/\.(woff2|mp3|js|json|txt)$/.test(item)) await copy(join(folder, item));
  }
}
for (const { file, bytes } of Object.values(packed)) {
  const src = 'assets/packed/' + file;
  const contents = await readFile(src);
  if (contents.length !== bytes || hash(contents) !== file.split('.')[1]) {
    throw new Error('Asset does not match packed.js: ' + src);
  }
  await copy(src);
}
for (const path of [
  'assets/range-cover.avif',
  'assets/range-cover.webp',
  'assets/range-portrait.avif',
  'assets/range-portrait.webp',
  'assets/range-icon.webp',
  'LICENSE',
]) await copy(path);

const js = await build({
  entryPoints: ['game.js'],
  bundle: true,
  minify: true,
  format: 'esm',
  target: 'es2022',
  charset: 'utf8',
  // A string literal stays in the locale module. Defining an object here
  // would make esbuild create another shared chunk and network request.
  define: { __RANGE_EN__: JSON.stringify(await readFile('lang/en.json', 'utf-8')) },
  splitting: true,
  outdir: dest,
  external: ['./vendor/engine.js'],
  entryNames: 'game-[hash]',
  chunkNames: 'part-[hash]',
  metafile: true,
  legalComments: 'none',
});
const outputs = Object.keys(js.metafile.outputs);
const entry = outputs.find((path) => js.metafile.outputs[path].entryPoint === 'game.js');
const preload = js.metafile.outputs[entry].imports
  .filter((dep) => dep.kind === 'import-statement' && !dep.external)
  .map((dep) => '<link rel="modulepreload" href="./' + basename(dep.path) + '">')
  .join('\n');
const css = (
  await transform(await readFile('shell.css', 'utf-8'), { loader: 'css', target: 'es2022', minify: true })
).code;
const stylesheet = 'shell-' + hash(css) + '.css';
await writeFile(join(dest, stylesheet), css);
const doc = (await readFile('index.html', 'utf-8'))
  .replace(/<link rel="modulepreload" href="\.\/(?:i18n|shell)\.js">\s*/g, '')
  .replace('href="./shell.css"', 'href="./' + stylesheet + '"')
  .replace(
    '<script type="module" src="./game.js">',
    preload + '\n<script type="module" src="./' + basename(entry) + '">',
  );
if (!doc.includes(basename(entry))) throw new Error('index.html must import game.js');
const card = 'https://iamaddy.github.io/range-rush/makegame/range-rush-share.jpg';
const html = site ? doc.replace(card, 'https://makegame.store/' + share) : doc;
await writeFile(join(dest, 'index.html'), html);
// Prune only old, generated chunks of this build. Leave custom host files alone.
// esbuild uses forward slashes in metafiles even on Windows.
const emitted = new Set(outputs.map((file) => basename(file)));
for (const file of await readdir(dest)) {
  if (
    /^((game|part)-[A-Z0-9]{8}\.js|shell-[a-f0-9]{12}\.css)$/.test(file) &&
    !emitted.has(file) &&
    file !== stylesheet
  )
    await unlink(join(dest, file));
}
console.log(`Static site in ${site ? siteRoot : dest}/ (${outputs.length} JS chunks plus shared renderer)`);
