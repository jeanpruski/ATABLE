#!/usr/bin/env python3
"""Restricted À Table release receiver for N0C (Python 3.6+, standard library).

Install outside the application, under atable-private/deploy. The CI SSH key
may invoke only `deploy <commit> <sha256>`; it cannot start an arbitrary shell.
"""
import fcntl
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import signal
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.request

APP = Path('/home/ghmhtrcg/atable')
PRIVATE = Path('/home/ghmhtrcg/atable-private')
NODE = Path('/opt/alt/alt-nodejs24/root/usr/bin/node')
NPM = Path('/opt/alt/alt-nodejs24/root/usr/lib/node_modules/npm/bin/npm-cli.js')
ORIGIN = 'https://atable.prjski.com'
MAX_ARCHIVE = 50 * 1024 * 1024
MAX_EXPANDED = 200 * 1024 * 1024
CODE_FILES = {
    'package.json', 'package-lock.json', 'server.cjs', '.env.example', 'README.md',
    'frontend/package.json', 'backend/package.json',
    'packages/shared/package.json', 'packages/optimizer/package.json',
}
CODE_DIRS = {'frontend/dist', 'backend/dist', 'database/migrations', 'docs'}
REQUIRED = CODE_FILES | {
    'frontend/dist/index.html', 'backend/dist/server.cjs',
    'backend/dist/database.cjs', 'database/migrations/001_initial.mysql.sql',
}
RELEASE_NAME = re.compile(r'[0-9a-f]{40}-[0-9a-f]{12}')
BOOTSTRAP = """// Stable À Table entrypoint; installed once, outside versioned releases.
const fs = require('node:fs');
const path = require('node:path');
const { parseEnv } = require('node:util');
const release = fs.realpathSync(path.join(__dirname, 'current'));
const env = parseEnv(fs.readFileSync('/home/ghmhtrcg/atable-private/.env.production', 'utf8'));
for (const name of ['APP_ORIGIN', 'DB_DRIVER', 'DB_HOST', 'DB_PORT', 'DB_NAME', 'DB_USER', 'DB_PASSWORD', 'SETUP_TOKEN', 'TRUST_PROXY']) {
  delete process.env[name];
  if (Object.hasOwn(env, name)) process.env[name] = env[name];
}
process.env.NODE_ENV = 'production';
process.env.ATABLE_RELEASE = JSON.parse(fs.readFileSync(path.join(release, 'release.json'), 'utf8')).commit;
process.chdir(release);
require(path.join(release, 'server.cjs'));
"""


class DeployError(Exception):
    pass


def command_parts(command):
    match = re.fullmatch(r'deploy ([0-9a-f]{40}) ([0-9a-f]{64})', command)
    if not match:
        raise DeployError('Only an À Table deployment command is allowed.')
    return match.groups()


def directory(path):
    if path.is_symlink() or (path.exists() and not path.is_dir()):
        raise DeployError('Unexpected deployment directory; inspect À Table paths.')
    path.mkdir(mode=0o700, parents=True, exist_ok=True)
    if path.stat().st_uid != os.getuid():
        raise DeployError('Unexpected directory owner.')


def atomic_text(path, contents):
    descriptor, temporary = tempfile.mkstemp(prefix='.' + path.name + '-', dir=str(path.parent))
    try:
        with os.fdopen(descriptor, 'w') as stream:
            stream.write(contents)
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temporary, str(path))
    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def receive(stream, path, expected_digest):
    digest = hashlib.sha256()
    total = 0
    with path.open('xb') as target:
        os.chmod(str(path), 0o600)
        while True:
            chunk = stream.read(1024 * 1024)
            if not chunk:
                break
            total += len(chunk)
            if total > MAX_ARCHIVE:
                raise DeployError('Release archive exceeds the size limit.')
            digest.update(chunk)
            target.write(chunk)
    if digest.hexdigest() != expected_digest:
        raise DeployError('Release checksum mismatch.')


def allowed(name, is_directory):
    if name in CODE_FILES:
        return not is_directory
    if any(name == prefix or name.startswith(prefix + '/') for prefix in CODE_DIRS):
        # Private dotenv/configuration files are never part of a release.
        return not any(part.startswith('.') for part in PurePosixPath(name).parts)
    return is_directory and any(prefix.startswith(name + '/') for prefix in CODE_DIRS | CODE_FILES)


def extract(archive_path, destination):
    """Validate the entire upload before writing; never call extractall."""
    with tarfile.open(str(archive_path), 'r:gz') as archive:
        members, seen, files, total = [], set(), set(), 0
        for member in archive:
            members.append(member)
            if len(members) > 10000:
                raise DeployError('Too many release files.')
            name = member.name.rstrip('/')
            path = PurePosixPath(name)
            if (not name or path.is_absolute() or '..' in path.parts or
                    str(path) != name or '\\' in name or any(ord(char) < 32 for char in name)):
                raise DeployError('Unsafe archive path.')
            if name in seen:
                raise DeployError('Duplicate release path.')
            seen.add(name)
            if not (member.isdir() or member.isfile()):
                raise DeployError('Links and special files are forbidden in a release.')
            if not allowed(name, member.isdir()):
                raise DeployError('Release contains a file outside the code allowlist.')
            if member.isfile():
                files.add(name)
            total += member.size
            if total > MAX_EXPANDED:
                raise DeployError('Expanded release exceeds the size limit.')
        if not REQUIRED.issubset(files):
            raise DeployError('Incomplete À Table release.')
        # Reject a file that would become a parent of another archive member.
        if any(str(parent) in files for name in seen for parent in PurePosixPath(name).parents):
            raise DeployError('Conflicting release paths.')
        for member in members:
            target = destination.joinpath(*PurePosixPath(member.name).parts)
            if member.isdir():
                target.mkdir(mode=0o700, parents=True, exist_ok=True)
            else:
                target.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
                with archive.extractfile(member) as source, target.open('xb') as output:
                    shutil.copyfileobj(source, output)
                os.chmod(str(target), 0o600)


def current_release():
    current = APP / 'current'
    if not current.is_symlink():
        if current.exists():
            raise DeployError('À Table current must be a release symlink.')
        return None
    release = current.resolve()
    if (release.parent != (APP / 'releases').resolve() or
            not RELEASE_NAME.fullmatch(release.name) or not release.is_dir()):
        raise DeployError('Unexpected current release path.')
    return release


def point_current(release):
    descriptor, name = tempfile.mkstemp(prefix='.current-', dir=str(APP))
    os.close(descriptor)
    os.unlink(name)
    try:
        os.symlink('releases/' + release.name, name)
        os.replace(name, str(APP / 'current'))
    finally:
        if os.path.lexists(name):
            os.unlink(name)


def app_worker(title, cwd):
    """Never signal another application sharing the same hosting user."""
    return title == 'Passenger NodeApp: ' + str(APP) and (
        cwd == APP or (cwd.parent == APP / 'releases' and RELEASE_NAME.fullmatch(cwd.name)))


def restart():
    directory(APP / 'tmp')
    (APP / 'tmp/restart.txt').touch()
    # LiteSpeed may retain a worker despite restart.txt. Match uid, title AND cwd.
    for entry in Path('/proc').iterdir():
        if not entry.name.isdigit():
            continue
        try:
            if entry.stat().st_uid != os.getuid():
                continue
            title = (entry / 'cmdline').read_bytes().replace(b'\x00', b' ').decode().strip()
            if app_worker(title, (entry / 'cwd').resolve()):
                os.kill(int(entry.name), signal.SIGTERM)
        except (FileNotFoundError, ProcessLookupError, PermissionError):
            pass


def healthy(release, timeout=75):
    expected = json.loads((release / 'release.json').read_text())['commit']
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            request = urllib.request.Request(
                ORIGIN + '/api/health',
                headers={'Cache-Control': 'no-cache', 'User-Agent': 'ATABLE-deploy'})
            with urllib.request.urlopen(request, timeout=5) as response:
                body = json.load(response)
                if body.get('status') == 'ok' and body.get('release') == expected:
                    return True
        except Exception:
            pass
        time.sleep(2)
    return False


def activate(release):
    previous = current_release()
    point_current(release)
    try:
        restart()
        if not healthy(release):
            raise DeployError('The new release did not become healthy.')
    except Exception:
        if previous is None:
            (APP / 'current').unlink()
            restart()
            raise DeployError('Initial deployment failed; inspect À Table configuration. Database was not restored.')
        point_current(previous)
        restart()
        if not healthy(previous):
            raise DeployError('Deployment failed; previous code selected but needs a hosting check. Database was not restored.')
        raise DeployError('Deployment failed; previous code restored. Database was not restored.')
    return previous


def run(arguments, cwd, log):
    env = os.environ.copy()
    for key in list(env):
        if (key.startswith(('DB_', 'NODE_', 'DOTENV_CONFIG_')) or
                key in {'APP_ORIGIN', 'SETUP_TOKEN', 'TRUST_PROXY'}):
            del env[key]
    env['NODE_ENV'] = 'production'
    env['PATH'] = str(NODE.parent) + ':' + env.get('PATH', '/usr/bin:/bin')
    subprocess.run([str(value) for value in arguments], cwd=str(cwd), env=env,
                   stdout=log, stderr=subprocess.STDOUT, check=True, timeout=600)


def preflight(log):
    env_file = PRIVATE / '.env.production'
    if (env_file.is_symlink() or not env_file.is_file() or
            env_file.stat().st_mode & 0o077 or env_file.stat().st_uid != os.getuid()):
        raise DeployError('Install the private À Table environment file with mode 600 first.')
    # Refuse accidental BUDG/shared database credentials. Do not print their values.
    validation = """
const valid = process.env.DB_DRIVER === 'mysql' &&
  process.env.APP_ORIGIN === 'https://atable.prjski.com' &&
  ['DB_NAME', 'DB_USER'].every(name => /atable/i.test(process.env[name] || '') && !/budg/i.test(process.env[name])) &&
  ['DB_HOST', 'DB_PASSWORD'].every(name => Boolean(process.env[name]));
if (!valid) process.exit(1);
"""
    run([NODE, '--env-file=' + str(env_file), '-e', validation], APP, log)


def cleanup_releases(keep):
    for path in (APP / 'releases').iterdir():
        if RELEASE_NAME.fullmatch(path.name) and path not in keep and path.is_dir() and not path.is_symlink():
            shutil.rmtree(str(path))


def deploy(commit, digest, stream):
    os.umask(0o077)
    if (not APP.is_dir() or APP.is_symlink() or
            (APP / 'server.cjs').is_symlink() or (APP / 'server.cjs').read_text() != BOOTSTRAP):
        raise DeployError('Install the stable À Table bootstrap before enabling CI deployment.')
    directory(PRIVATE)
    state = PRIVATE / 'deploy'
    directory(state)
    directory(APP / 'releases')
    current_release()
    with (state / 'deploy.lock').open('a') as lock:
        fcntl.flock(lock.fileno(), fcntl.LOCK_EX)
        incoming = Path(tempfile.mkdtemp(prefix='incoming-', dir=str(state)))
        release = APP / 'releases' / (commit + '-' + digest[:12])
        created_release = False
        try:
            archive = incoming / 'release.tar.gz'
            receive(stream, archive, digest)
            if release.exists() or release.is_symlink():
                if not release.is_symlink() and current_release() == release and healthy(release):
                    print('À Table release already deployed: ' + commit)
                    return
                raise DeployError('This release directory already exists; active code will not be overwritten.')
            stage = incoming / 'code'
            stage.mkdir(mode=0o700)
            extract(archive, stage)
            with (state / 'last-deploy.log').open('w') as log:
                os.chmod(str(state / 'last-deploy.log'), 0o600)
                preflight(log)
                run([NODE, NPM, 'ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'], stage, log)
                atomic_text(stage / 'release.json', json.dumps({'commit': commit, 'archiveSha256': digest}))
                stage.rename(release)
                created_release = True
                run([NODE, '--env-file=' + str(PRIVATE / '.env.production'),
                     release / 'backend/dist/database.cjs', 'migrate'], release, log)
                run([NODE, '--env-file=' + str(PRIVATE / '.env.production'),
                     release / 'backend/dist/database.cjs', 'seed'], release, log)
            previous = activate(release)
            atomic_text(state / 'last-success.json', json.dumps({
                'commit': commit, 'archiveSha256': digest,
                'release': release.name, 'previous': previous.name if previous else None,
                'deployedAtUtc': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())}, indent=2) + '\n')
            cleanup_releases({release, previous})
            print('À Table deployed and healthy: ' + commit)
        except Exception:
            if created_release and release.is_dir() and not release.is_symlink() and current_release() != release:
                shutil.rmtree(str(release))
            raise
        finally:
            shutil.rmtree(str(incoming))


def key_line(public_key):
    parts = public_key.strip().split()
    if len(parts) < 2 or parts[0] != 'ssh-ed25519' or not re.fullmatch(r'[A-Za-z0-9+/]+={0,3}', parts[1]):
        raise DeployError('Expected an Ed25519 public key.')
    return ('restrict,command="/usr/bin/python3 ' + str(PRIVATE / 'deploy/deploy.py') +
            '" ' + parts[0] + ' ' + parts[1] + ' atable-github-actions')


def main():
    try:
        if sys.argv[1:] == ['--bootstrap']:
            print(BOOTSTRAP, end='')
            return 0
        if len(sys.argv) == 3 and sys.argv[1] == '--key-line':
            print(key_line(Path(sys.argv[2]).read_text()))
            return 0
        commit, digest = command_parts(os.environ.get('SSH_ORIGINAL_COMMAND', ''))
        deploy(commit, digest, sys.stdin.buffer)
    except DeployError as error:
        print('À Table: ' + str(error), file=sys.stderr)
        return 1
    except Exception:
        print('À Table: deployment interrupted; inspect the private server logs.', file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
