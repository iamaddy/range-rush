import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { chromium } from 'playwright';

export function browser() {
  const executablePath =
    process.env.CHROMIUM || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
  return chromium.launch({
    executablePath,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--ignore-gpu-blocklist'],
  });
}

const mime = {
  '.js': 'application/javascript',
  '.css': 'text/css',
  '.html': 'text/html; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
};

// Loopback only. For reproducible comparisons mirror the old CDN imports with
// exactly the same three@0.160.0 files, subject to the same network limits.
export async function serve(folder = '.', mirror = false) {
  const root = resolve(folder);
  const server = createServer(async (req, res) => {
    try {
      const pathname = new URL(req.url, 'http://localhost').pathname;
      const three = mirror && pathname.startsWith('/test-three/');
      const base = three ? resolve('node_modules/three') : root;
      const rel = three ? pathname.slice(12) : pathname.slice(1);
      const target = resolve(base, rel || 'index.html');
      if (!target.startsWith(base + sep)) throw new Error('Invalid path');
      let bytes = await readFile(target);
      const ext = extname(target);
      if (mirror && ext === '.html') {
        bytes = Buffer.from(
          bytes.toString().replaceAll('https://cdn.jsdelivr.net/npm/three@0.160.0/', '/test-three/'),
        );
      }
      if (/^\.(js|json|css|html|svg)$/.test(ext) && req.headers['accept-encoding']?.includes('gzip')) {
        bytes = gzipSync(bytes);
        res.setHeader('Content-Encoding', 'gzip');
      }
      res.setHeader('Content-Type', mime[ext] || 'application/octet-stream');
      res.setHeader('Content-Length', bytes.length);
      res.end(bytes);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { origin: 'http://127.0.0.1:' + server.address().port, close: () => server.close() };
}
