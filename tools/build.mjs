// Optional deployment build. The source tree is still a runnable static site.
// Emit solely runtime files. Neither the uncompressed CC0 masters nor test
// fixtures, development dependencies or other project files belong in dist.
import { build, transform } from 'esbuild';
import { mkdir, copyFile, readFile, writeFile, readdir, unlink } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import { packed } from '../packed.js';

const dest = 'dist';
await mkdir(dest, { recursive: true });
const hash = (data) => createHash('sha256').update(data).digest('hex').slice(0, 12);
const copy = async (source, name = source) => {
  await mkdir(join(dest, dirname(name)), { recursive: true });
  await copyFile(source, join(dest, name));
};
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
for (const path of ['assets/range-cover.webp', 'assets/mark.svg', 'LICENSE']) await copy(path);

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
await writeFile(join(dest, 'index.html'), doc);
// Prune only old, generated chunks of this build. Leave custom host files alone.
for (const file of await readdir(dest)) {
  if (
    /^((game|part)-[A-Z0-9]{8}\.js|shell-[a-f0-9]{12}\.css)$/.test(file) &&
    !outputs.includes(join(dest, file)) &&
    file !== stylesheet
  )
    await unlink(join(dest, file));
}
console.log('Static site in dist/ (' + outputs.length + ' JS chunks plus shared renderer)');
