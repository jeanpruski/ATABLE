import { mkdir, readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
const stamp = new Date().toISOString().replaceAll(/[:.]/g, '-');
await mkdir('releases', { recursive: true });
const archive = `releases/atable-${stamp}.tar.gz`;
// Liste explicite : ni .env, ni données locales, ni .git, ni node_modules.
const paths = [
  'package.json',
  'package-lock.json',
  'server.cjs',
  '.env.example',
  'frontend/package.json',
  'frontend/dist',
  'backend/package.json',
  'backend/dist',
  'packages/shared/package.json',
  'packages/optimizer/package.json',
  'database/migrations',
  'docs',
  'README.md',
];
const result = spawnSync('tar', ['-czf', archive, ...paths], { stdio: 'inherit' });
if (result.status !== 0) process.exit(result.status ?? 1);
console.log(`Archive : ${archive}`);
console.log(
  `SHA256 : ${createHash('sha256')
    .update(await readFile(archive))
    .digest('hex')}`,
);
