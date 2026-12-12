import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const directory = await mkdtemp(join(tmpdir(), 'atable-e2e-'));
const port = process.env.PORT ?? '3001';
const env = {
  ...process.env,
  NODE_ENV: 'test',
  DB_DRIVER: 'sqlite',
  SQLITE_PATH: join(directory, 'test.sqlite'),
  APP_ORIGIN: `http://127.0.0.1:${port}`,
  PORT: port,
};
const setup = spawn(process.execPath, ['--import', 'tsx', 'scripts/database.ts', 'setup'], {
  env,
  stdio: 'inherit',
});
const result = await new Promise((r) => setup.on('exit', r));
if (result !== 0) process.exit(1);
const server = spawn(process.execPath, ['server.cjs'], { env, stdio: 'inherit' });
let stopping = false;
const stop = () => {
  if (stopping) return;
  stopping = true;
  server.kill('SIGTERM');
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
server.on('exit', async (code) => {
  await rm(directory, { recursive: true, force: true });
  process.exit(code ?? 0);
});
