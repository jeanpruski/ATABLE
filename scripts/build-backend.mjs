import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const options = {
  absWorkingDir: root,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  external: ['express', 'helmet', 'express-rate-limit', 'mysql2/promise', 'zod', 'dotenv/config'],
  logLevel: 'info',
};
await Promise.all([
  build({ ...options, entryPoints: ['backend/src/server.ts'], outfile: 'backend/dist/server.cjs' }),
  build({ ...options, entryPoints: ['scripts/database.ts'], outfile: 'backend/dist/database.cjs' }),
]);
