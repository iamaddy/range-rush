// Optional release verification. No access tokens or production writes.
import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { packed } from '../packed.js';
const curl = promisify(execFile);
import { release } from '../delivery.js';
const sha = process.argv[2] || release;
if (!/^[a-f0-9]{40}$/.test(sha)) throw new Error('Provide a full commit SHA.');
const queue = Object.values(packed);
const test = async () => {
  while (queue.length) {
    const { file, bytes } = queue.shift();
    const url = 'https://cdn.jsdelivr.net/gh/iamaddy/range-rush@' + sha + '/assets/packed/' + file;
    try {
      const { stdout } = await curl('curl', ['-fsSL', '--max-time', '30', '--compressed', url], {
        encoding: 'buffer',
      });
      const hash = createHash('sha256').update(stdout).digest('hex').slice(0, 12);
      if (stdout.length !== bytes || !file.includes('.' + hash + '.')) throw new Error('Mismatch');
      console.log('OK', file, bytes);
    } catch (e) {
      console.error('Failed', file, e.message);
      process.exitCode = 1;
    }
  }
};
await Promise.all([test(), test(), test()]);
