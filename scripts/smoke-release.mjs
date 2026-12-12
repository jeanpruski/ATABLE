import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
const archive = process.argv[2];
if (!archive) throw new Error('Indiquer une archive de livraison.');
const directory = await mkdtemp(join(tmpdir(), 'atable-release-'));
let server;
try {
  execFileSync('tar', ['-xzf', resolve(archive), '-C', directory]);
  execFileSync(
    'npm',
    ['ci', '--omit=dev', '--offline', '--cache', '/private/tmp/atable-npm-cache'],
    { cwd: directory, stdio: 'inherit' },
  );
  const env = {
    ...process.env,
    NODE_ENV: 'test',
    DB_DRIVER: 'sqlite',
    SQLITE_PATH: join(directory, 'smoke.sqlite'),
    PORT: '3003',
    APP_ORIGIN: 'http://127.0.0.1:3003',
  };
  execFileSync(process.execPath, ['backend/dist/database.cjs', 'setup'], {
    cwd: directory,
    env,
    stdio: 'inherit',
  });
  server = spawn(process.execPath, ['server.cjs'], { cwd: directory, env, stdio: 'inherit' });
  let ready = false;
  for (let i = 0; i < 50; i++) {
    try {
      const result = await fetch('http://127.0.0.1:3003/api/health');
      if (result.ok) {
        ready = true;
        break;
      }
    } catch {
      /* Le serveur peut encore être en cours de démarrage. */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  if (!ready) throw new Error('Le serveur compilé ne démarre pas.');
  const session = await (await fetch('http://127.0.0.1:3003/api/session')).json();
  if (session.initialized) throw new Error('La livraison contient un compte préconfiguré.');
  const html = await (await fetch('http://127.0.0.1:3003/menus')).text();
  if (!html.includes('<div id="root"></div>')) throw new Error('Fallback React invalide.');
  const api = await fetch('http://127.0.0.1:3003/api/inconnu');
  if (api.status !== 401) throw new Error('API privée accessible sans session.');
  await readFile(join(directory, 'database/migrations/001_initial.sqlite.sql'));
  console.log(
    'Livraison vérifiée : dépendances de production, migration, seed, démarrage compilé, API et routage React.',
  );
} finally {
  if (server) {
    server.kill('SIGTERM');
    await new Promise((r) => server.on('exit', r));
  }
  await rm(directory, { recursive: true, force: true });
}
