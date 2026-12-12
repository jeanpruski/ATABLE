"""Check release isolation, rejected uploads, version probes and rollback locally."""
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import tarfile
import tempfile
import unittest
from unittest import mock

SPEC = importlib.util.spec_from_file_location('atable_deploy', str(Path(__file__).with_name('deploy.py')))
deploy = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(deploy)
COMMIT = 'a' * 40
DIGEST = 'b' * 64


def archive_bytes(extra=(), omit=()):
    files = {name: b'code' for name in deploy.REQUIRED}
    files.update({
        'package.json': b'{"name":"atable","private":true}',
        'package-lock.json': b'{"lockfileVersion":3}',
        'frontend/dist/assets/app.js': b'console.log("atable")',
    })
    stream = io.BytesIO()
    with tarfile.open(fileobj=stream, mode='w:gz') as archive:
        for name, contents in files.items():
            if name in omit:
                continue
            member = tarfile.TarInfo(name)
            member.size = len(contents)
            archive.addfile(member, io.BytesIO(contents))
        for name, contents, kind in extra:
            member = tarfile.TarInfo(name)
            member.type = kind
            if kind in (tarfile.SYMTYPE, tarfile.LNKTYPE):
                member.linkname = '/home/ghmhtrcg/budg-private/.env.production'
                archive.addfile(member)
            else:
                member.size = len(contents)
                archive.addfile(member, io.BytesIO(contents))
    return stream.getvalue()


class DeploymentTests(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix='atable-deploy-test-')
        self.addCleanup(temporary.cleanup)
        self.root = Path(temporary.name).resolve()
        self.app = self.root / 'atable'
        self.private = self.root / 'atable-private'
        (self.app / 'releases').mkdir(parents=True)
        self.private.mkdir()
        self.old = self.app / 'releases' / ('c' * 40 + '-' + 'd' * 12)
        self.new = self.app / 'releases' / (COMMIT + '-' + DIGEST[:12])
        self.old.mkdir()
        self.new.mkdir()
        (self.app / 'current').symlink_to('releases/' + self.old.name)
        (self.app / 'server.cjs').write_text(deploy.BOOTSTRAP)
        (self.old / 'release.json').write_text(json.dumps({'commit': 'c' * 40}))
        (self.new / 'release.json').write_text(json.dumps({'commit': COMMIT}))
        self.sentinels = []
        for relative in ('budg-app/app.cjs', 'budg-private/.env.production', 'budg-private/backups/budget.json', 'atable-private/.env.production'):
            path = self.root / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(('private sentinel: ' + relative).encode())
            os.chmod(str(path), 0o600)
            os.utime(str(path), (1600000000, 1600000000))
            self.sentinels.append((path, path.read_bytes(), path.stat().st_mtime_ns))
        for name, value in (('APP', self.app), ('PRIVATE', self.private)):
            patch = mock.patch.object(deploy, name, value)
            patch.start()
            self.addCleanup(patch.stop)
        previous_umask = os.umask(0o077)
        self.addCleanup(os.umask, previous_umask)

    def tearDown(self):
        for path, contents, mtime in self.sentinels:
            self.assertEqual(path.read_bytes(), contents)
            self.assertEqual(path.stat().st_mtime_ns, mtime)

    def stage_archive(self, contents):
        archive = self.root / 'release.tar.gz'
        archive.write_bytes(contents)
        stage = self.root / 'stage'
        stage.mkdir()
        return archive, stage

    def test_only_exact_deployment_command_is_accepted(self):
        self.assertEqual(deploy.command_parts('deploy ' + COMMIT + ' ' + DIGEST), (COMMIT, DIGEST))
        for command in ('', 'bash', 'deploy master ' + DIGEST, 'deploy ' + COMMIT + ' ' + DIGEST + '; pwd', 'deploy ' + COMMIT + ' ' + DIGEST + '\n'):
            with self.subTest(command=command), self.assertRaises(deploy.DeployError):
                deploy.command_parts(command)

    def test_checksum_and_upload_limits_are_checked(self):
        data = b'release code'
        target = self.root / 'upload.tar.gz'
        deploy.receive(io.BytesIO(data), target, hashlib.sha256(data).hexdigest())
        self.assertEqual(target.read_bytes(), data)
        with self.assertRaises(deploy.DeployError):
            deploy.receive(io.BytesIO(data), self.root / 'wrong.tar.gz', DIGEST)
        with mock.patch.object(deploy, 'MAX_ARCHIVE', 2), self.assertRaises(deploy.DeployError):
            deploy.receive(io.BytesIO(data), self.root / 'large.tar.gz', DIGEST)

    def test_extracts_complete_release_without_private_files(self):
        archive, stage = self.stage_archive(archive_bytes())
        deploy.extract(archive, stage)
        self.assertTrue((stage / 'frontend/dist/index.html').is_file())
        self.assertTrue((stage / 'backend/dist/database.cjs').is_file())
        self.assertFalse((stage / '.env.production').exists())
        self.assertEqual(deploy.current_release(), self.old)

    def test_rejects_unsafe_uploads_before_writing_any_member(self):
        attacks = [
            ('../budg-private/.env.production', b'overwrite', tarfile.REGTYPE),
            ('/absolute/file', b'overwrite', tarfile.REGTYPE),
            ('frontend/dist/../../outside', b'overwrite', tarfile.REGTYPE),
            ('frontend/dist\\outside', b'overwrite', tarfile.REGTYPE),
            ('frontend/dist/.env', b'private', tarfile.REGTYPE),
            ('.env.production', b'private', tarfile.REGTYPE),
            ('budg-app/server.cjs', b'overwrite', tarfile.REGTYPE),
            ('frontend/dist/assets/link', b'', tarfile.SYMTYPE),
            ('backend/dist/link', b'', tarfile.LNKTYPE),
            ('frontend/dist/fifo', b'', tarfile.FIFOTYPE),
            ('server.cjs', b'duplicate', tarfile.REGTYPE),
            ('frontend/dist/assets/app.js/child', b'conflict', tarfile.REGTYPE),
        ]
        for index, attack in enumerate(attacks):
            with self.subTest(path=attack[0]):
                archive = self.root / ('attack-' + str(index) + '.tar.gz')
                archive.write_bytes(archive_bytes(extra=[attack]))
                stage = self.root / ('stage-' + str(index))
                stage.mkdir()
                with self.assertRaises(deploy.DeployError):
                    deploy.extract(archive, stage)
                self.assertEqual(list(stage.iterdir()), [])

    def test_incomplete_or_oversized_build_is_not_extracted(self):
        archive, stage = self.stage_archive(archive_bytes(omit=['backend/dist/database.cjs']))
        with self.assertRaises(deploy.DeployError):
            deploy.extract(archive, stage)
        self.assertEqual(list(stage.iterdir()), [])
        archive.write_bytes(archive_bytes())
        with mock.patch.object(deploy, 'MAX_EXPANDED', 5), self.assertRaises(deploy.DeployError):
            deploy.extract(archive, stage)
        self.assertEqual(list(stage.iterdir()), [])

    def test_unexpected_current_or_directory_symlink_is_rejected(self):
        current = self.app / 'current'
        current.unlink()
        current.symlink_to(self.root / 'budg-app')
        with self.assertRaises(deploy.DeployError):
            deploy.current_release()
        with self.assertRaises(deploy.DeployError):
            deploy.directory(current)

    def test_restart_worker_selection_never_matches_budg(self):
        title = 'Passenger NodeApp: ' + str(self.app)
        self.assertTrue(deploy.app_worker(title, self.app))
        self.assertTrue(deploy.app_worker(title, self.old))
        self.assertFalse(deploy.app_worker('Passenger NodeApp: ' + str(self.root / 'budg-app'), self.app))
        self.assertFalse(deploy.app_worker(title, self.root / 'budg-app'))
        self.assertFalse(deploy.app_worker(title, self.root / 'budg-app/releases' / self.old.name))

    def test_success_switches_only_current(self):
        with mock.patch.object(deploy, 'restart') as restart, mock.patch.object(deploy, 'healthy', return_value=True):
            self.assertEqual(deploy.activate(self.new), self.old)
        self.assertEqual(deploy.current_release(), self.new)
        restart.assert_called_once()

    def test_failed_release_rolls_back_code_and_preserves_private_data(self):
        with mock.patch.object(deploy, 'restart') as restart, mock.patch.object(deploy, 'healthy', side_effect=[False, True]), self.assertRaisesRegex(deploy.DeployError, 'previous code restored'):
            deploy.activate(self.new)
        self.assertEqual(deploy.current_release(), self.old)
        self.assertEqual(restart.call_count, 2)

    def test_first_deployment_failure_is_reported_without_claiming_rollback(self):
        (self.app / 'current').unlink()
        with mock.patch.object(deploy, 'restart'), mock.patch.object(deploy, 'healthy', return_value=False), self.assertRaisesRegex(deploy.DeployError, 'Initial deployment failed'):
            deploy.activate(self.new)
        self.assertIsNone(deploy.current_release())

    def test_health_probe_rejects_a_previous_running_revision(self):
        response = mock.MagicMock()
        response.__enter__.return_value = io.BytesIO(json.dumps({'status': 'ok', 'release': 'c' * 40}).encode())
        with mock.patch.object(deploy.urllib.request, 'urlopen', return_value=response), mock.patch.object(deploy.time, 'monotonic', side_effect=[0, 0, 2]), mock.patch.object(deploy.time, 'sleep'):
            self.assertFalse(deploy.healthy(self.new, timeout=1))
        response.__enter__.return_value = io.BytesIO(json.dumps({'status': 'ok', 'release': COMMIT}).encode())
        with mock.patch.object(deploy.urllib.request, 'urlopen', return_value=response), mock.patch.object(deploy.time, 'monotonic', side_effect=[0, 0]):
            self.assertTrue(deploy.healthy(self.new, timeout=1))

    def test_cleanup_keeps_current_previous_and_unknown_directories(self):
        stale = self.app / 'releases' / ('e' * 40 + '-' + 'f' * 12)
        stale.mkdir()
        unknown = self.app / 'releases/manual-backup'
        unknown.mkdir()
        deploy.cleanup_releases({self.old, self.new})
        self.assertFalse(stale.exists())
        self.assertTrue(unknown.exists())
        self.assertTrue(self.old.exists())
        self.assertTrue(self.new.exists())

    def test_ci_key_line_has_forced_command_and_no_shell_payload(self):
        line = deploy.key_line('ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAITest safe-comment')
        self.assertTrue(line.startswith('restrict,command="/usr/bin/python3 '))
        self.assertIn('atable-private/deploy/deploy.py', line)
        self.assertNotIn('budg', line)
        with self.assertRaises(deploy.DeployError):
            deploy.key_line('command="bash" ssh-ed25519 key')

    def test_rejects_bad_bootstrap_before_running_any_install_command(self):
        (self.app / 'server.cjs').write_text('unexpected application')
        with mock.patch.object(deploy, 'run') as run, self.assertRaises(deploy.DeployError):
            deploy.deploy(COMMIT, DIGEST, io.BytesIO(b''))
        run.assert_not_called()

    def test_repeated_inactive_release_is_never_deleted(self):
        data = archive_bytes()
        digest = hashlib.sha256(data).hexdigest()
        existing = self.app / 'releases' / (COMMIT + '-' + digest[:12])
        existing.mkdir()
        (existing / 'keep.txt').write_text('previous release must remain')
        with mock.patch.object(deploy, 'run') as run, self.assertRaises(deploy.DeployError):
            deploy.deploy(COMMIT, digest, io.BytesIO(data))
        run.assert_not_called()
        self.assertEqual((existing / 'keep.txt').read_text(), 'previous release must remain')
        self.assertEqual(deploy.current_release(), self.old)

    def test_full_delivery_installs_then_migrates_before_activation(self):
        data = archive_bytes()
        digest = hashlib.sha256(data).hexdigest()
        expected = self.app / 'releases' / (COMMIT + '-' + digest[:12])
        with mock.patch.object(deploy, 'run') as run, mock.patch.object(deploy, 'restart'), mock.patch.object(deploy, 'healthy', return_value=True), mock.patch('sys.stdout', new_callable=io.StringIO):
            deploy.deploy(COMMIT, digest, io.BytesIO(data))
        self.assertEqual(deploy.current_release(), expected)
        self.assertEqual(json.loads((expected / 'release.json').read_text())['archiveSha256'], digest)
        self.assertEqual(len(run.call_args_list), 4)
        self.assertIn('--ignore-scripts', run.call_args_list[1][0][0])
        self.assertEqual(run.call_args_list[2][0][0][-1], 'migrate')
        self.assertEqual(run.call_args_list[3][0][0][-1], 'seed')
        self.assertEqual(run.call_args_list[2][0][1], expected)
        self.assertTrue(self.old.exists())
        self.assertEqual(list((self.private / 'deploy').glob('incoming-*')), [])

    def test_failed_migration_preserves_active_code_and_cleans_only_new_release(self):
        data = archive_bytes()
        digest = hashlib.sha256(data).hexdigest()
        expected = self.app / 'releases' / (COMMIT + '-' + digest[:12])
        with mock.patch.object(deploy, 'run', side_effect=[None, None, RuntimeError('migration failed')]), mock.patch.object(deploy, 'restart') as restart, self.assertRaises(RuntimeError):
            deploy.deploy(COMMIT, digest, io.BytesIO(data))
        restart.assert_not_called()
        self.assertEqual(deploy.current_release(), self.old)
        self.assertFalse(expected.exists())
        self.assertEqual(list((self.private / 'deploy').glob('incoming-*')), [])

    def test_private_environment_must_not_be_world_readable(self):
        env_file = self.private / '.env.production'
        os.chmod(str(env_file), 0o644)
        try:
            with mock.patch.object(deploy, 'run') as run, self.assertRaises(deploy.DeployError):
                deploy.preflight(io.StringIO())
            run.assert_not_called()
        finally:
            os.chmod(str(env_file), 0o600)


if __name__ == '__main__':
    unittest.main()
