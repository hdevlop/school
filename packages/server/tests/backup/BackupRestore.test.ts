import 'reflect-metadata';
import { describe, expect, it, mock } from 'bun:test';
import { decodeBackupPassword, encodeBackupPassword, type BackupManifest } from '@sms/contracts/backup';
import { BackupArchiveReader } from '../../src/modules/backup/backupArchive';
import type { BackupMigration } from '../../src/modules/backup/backupMigrations';
import { strToU8, zipSync } from 'fflate';
import * as i18n from 'najm-i18n';

mock.module('najm-i18n', () => ({ ...i18n, t: (key: string) => key }));
const { BackupService } = await import('../../src/modules/backup/BackupService');
const { BackupValidator } = await import('../../src/modules/backup/BackupValidator');
const { BackupController } = await import('../../src/modules/backup/BackupController');

const migration = (folderMillis: number): BackupMigration => ({ sql: [`-- ${folderMillis}`], folderMillis, hash: `hash-${folderMillis}`, bps: true });
const migrations = [migration(100), migration(200), migration(300)];
const manifest: BackupManifest = {
  format: 'school-backup', version: 1, createdAt: '2026-11-01T21:45:21.164Z', schoolName: null,
  migration: { hash: 'hash-from-another-checkout', createdAt: 200 },
  tables: { users: 1, permissions: 1 }, files: { count: 0, bytes: 0 },
};
const rebuilt = ['users', 'permissions', 'tokens'].map(name => ({ name, columns: ['id'], identity: false }));

function restoreHarness(installed = 300, failure?: { at: number; error: Error }) {
  const effects: string[] = [];
  const restored: Record<string, unknown[]> = {};
  const repository = {
    lockRestore: async () => { effects.push('lock'); },
    latestMigration: async () => ({ hash: 'installed', createdAt: installed }),
    signedInState: async () => ({ userIds: ['current-user'], families: [] }),
    dropSchema: async () => { effects.push('drop'); },
    runMigrations: async (run: BackupMigration[]) => {
      for (const { folderMillis } of run) {
        effects.push(`migrate:${folderMillis}`);
        if (failure?.at === folderMillis) throw failure.error;
      }
    },
    rebuildUncommittedEnums: async () => { effects.push('enums'); },
    tables: async () => rebuilt,
    truncate: async (names: string[]) => { effects.push(`truncate:${names.join(',')}`); },
    references: async () => [],
    insertRows: async ({ name }: { name: string }, rows: string) => {
      restored[name] = JSON.parse(rows);
      effects.push(`insert:${name}`);
    },
    checkConstraintsNow: async () => { effects.push('constraints'); },
    resetSequences: async () => { effects.push('sequences'); },
    markExcludedFilesPurged: async () => { effects.push('purge-excluded-files'); },
    userIds: async () => ['restored-user'],
  };
  const service = new BackupService(repository as never, new BackupValidator(), {} as never);
  Object.assign(service, { swapFiles: async () => { effects.push('files'); } });
  const archive = new BackupArchiveReader(zipSync({
    'database/users.jsonl': strToU8('{"id":"restored-user"}\n'),
    'database/permissions.jsonl': strToU8('{"id":"existing-permission"}\n'),
  }));
  return { service, archive, effects, restored };
}

describe('backup restore', () => {
  it('rebuilds the backup\'s version, restores its rows, then applies the later migrations before swapping files', async () => {
    const h = restoreHarness();
    const signedIn = await h.service.replaceDatabase(h.archive, manifest, migrations, 'staged');
    expect(h.restored).toEqual({ users: [{ id: 'restored-user' }], permissions: [{ id: 'existing-permission' }] });
    expect(h.effects).toEqual([
      'lock', 'drop', 'migrate:100', 'migrate:200',
      // Values the replayed migrations added to an enum become storable before any row goes in.
      'enums',
      // The rows the migrations seeded give way to the backup's, the session table included.
      'truncate:users,permissions,tokens', 'insert:permissions', 'insert:users',
      'constraints', 'sequences', 'migrate:300',
      // Homework files are not in the archive: their attachments are marked removed before the swap.
      'purge-excluded-files', 'files',
    ]);
    expect(signedIn.userIds).toEqual(['current-user', 'restored-user']);
  });

  it('rebuilds a same-version backup from every migration and applies none after its rows', async () => {
    const h = restoreHarness();
    await h.service.replaceDatabase(h.archive, { ...manifest, migration: { ...manifest.migration, createdAt: 300 } }, migrations, 'staged');
    expect(h.effects.slice(1, 5)).toEqual(['drop', 'migrate:100', 'migrate:200', 'migrate:300']);
    expect(h.effects.slice(-4)).toEqual(['constraints', 'sequences', 'purge-excluded-files', 'files']);
  });

  it('refuses under the lock, before dropping anything, when a deploy moved the database on', async () => {
    const h = restoreHarness(400);
    const refusal = await h.service.replaceDatabase(h.archive, manifest, migrations, 'staged').catch(error => error);
    expect(refusal).toMatchObject({ status: 409, message: 'backup.errors.databaseMismatch' });
    expect(h.effects).toEqual(['lock']);
  });

  it('refuses a newer backup under the lock before dropping anything', async () => {
    const h = restoreHarness();
    const refusal = await h.service.replaceDatabase(h.archive, { ...manifest, migration: { ...manifest.migration, createdAt: 400 } }, migrations, 'staged')
      .catch(error => error);
    expect(refusal).toMatchObject({ status: 409, message: 'backup.errors.otherVersion' });
    expect(h.effects).toEqual(['lock']);
  });

  it('propagates a failed upgrade before files are swapped so the transaction can roll back', async () => {
    const error = new Error('migration 300 failed');
    const h = restoreHarness(300, { at: 300, error });
    await expect(h.service.replaceDatabase(h.archive, manifest, migrations, 'staged')).rejects.toBe(error);
    expect(h.effects).not.toContain('files');
  });
});

describe('the restore an administrator asks for', () => {

  // A validator whose stored password is "correct horse"; restore() is replaced to see whether it runs.
  function confirmed() {
    const validator = new BackupValidator();
    Object.assign(validator, {
      users: { getAuthRecordById: async (id: string) => (id === 'admin-1' ? { password: 'hash' } : null) },
      passwords: { comparePassword: async (given: string) => given === 'correct horse' },
    });
    const service = new BackupService({} as never, validator, {} as never);
    const restored: Uint8Array[] = [];
    service.restore = async (data: Uint8Array) => { restored.push(data); return { signedOut: 0 } as never; };
    return { service, restored };
  }

  it('checks the password before reading the archive, as the reset does', async () => {
    const { service, restored } = confirmed();
    for (const password of ['', 'wrong']) {
      const refusal = await service.restoreConfirmed('admin-1', password, new Uint8Array([1])).catch(error => error);
      expect(refusal, password).toMatchObject({ status: 400, message: 'backup.errors.wrongPassword' });
    }
    expect(restored).toEqual([]);
    await service.restoreConfirmed('admin-1', 'correct horse', new Uint8Array([1, 2]));
    expect(restored).toEqual([new Uint8Array([1, 2])]);
  });

  it('reads the password from its header, Arabic letters included', async () => {
    const calls: unknown[][] = [];
    const controller = new BackupController({ restoreConfirmed: async (...args: unknown[]) => { calls.push(args); } } as never);
    const arabic = 'كلمة سر é';
    await controller.restore(new Uint8Array([7]).buffer, encodeBackupPassword(arabic), 'admin-1');
    expect(calls).toEqual([['admin-1', arabic, new Uint8Array([7])]]);
    // No header, or one that is not valid percent-encoding, is an empty password: refused as wrong.
    expect(decodeBackupPassword(undefined)).toBe('');
    expect(decodeBackupPassword('%E0%A4%A')).toBe('');
  });
});
