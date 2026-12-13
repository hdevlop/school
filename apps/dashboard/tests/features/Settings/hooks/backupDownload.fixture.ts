// Run by backupDownload.test.ts in its own process: the module mocks below
// would otherwise replace the real backup API for every later test file.
import assert from 'node:assert/strict';
import { mock } from 'bun:test';
import type { BackupTransferProgress } from '@/services/backupApi';

type Download = { file: Blob; name: string };
let finish: { resolve: (download: Download) => void; reject: (failure: Error) => void } | null = null;
const pending = () => { assert.ok(finish, 'a download request is waiting'); return finish; };
let requests = 0;
const saved: string[] = [];
let tabHolds = 0;

(globalThis as { window?: unknown }).window = {
  addEventListener: (type: string) => { if (type === 'beforeunload') tabHolds += 1; },
  removeEventListener: (type: string) => { if (type === 'beforeunload') tabHolds -= 1; },
};
mock.module('@/services/backupApi', () => ({
  downloadBackupApi: (onProgress: (progress: BackupTransferProgress) => void) => {
    requests += 1;
    onProgress({ loaded: 0, total: 10 });
    return new Promise<Download>((resolve, reject) => { finish = { resolve, reject }; });
  },
}));
mock.module('@/features/Settings/utils/backupFiles', () => ({
  saveBackupFile: (_file: Blob, name: string) => { saved.push(name); },
}));

const { downloadBackup } = await import('@/features/Settings/hooks/useBackupDownload');
const { useBackupDownloadStore } = await import('@/features/Settings/store/backupDownloadStore');
const state = () => useBackupDownloadStore.getState();

// Asking twice while it runs joins the one download: the server builds one file.
const first = downloadBackup();
const second = downloadBackup();
assert.equal(first, second);
assert.equal(requests, 1);
assert.equal(state().running, true);
assert.deepEqual(state().progress, { loaded: 0, total: 10 });
assert.equal(typeof state().startedAt, 'number');
assert.equal(tabHolds, 1, 'reloading the tab asks first while the download runs');

// It does not belong to whoever started it: a bar that closes leaves it running.
const stopWatching = state().watch();
assert.equal(state().viewers, 1);
stopWatching();
assert.equal(state().viewers, 0);
assert.equal(state().running, true);

pending().resolve({ file: new Blob(['zip']), name: 'school.zip' });
assert.equal(await first, true);
assert.deepEqual(saved, ['school.zip']);
assert.deepEqual(state().result, { id: 1, ok: true, message: null });
assert.equal(state().running, false);
assert.equal(state().progress, null);
assert.equal(state().startedAt, null);
assert.equal(tabHolds, 0);

// Once it has ended, asking again starts a new one; the server's reason is kept.
const retry = downloadBackup();
assert.equal(requests, 2);
pending().reject(new Error('The server refused.'));
assert.equal(await retry, false);
assert.deepEqual(state().result, { id: 2, ok: false, message: 'The server refused.' });
assert.equal(state().running, false);
assert.equal(tabHolds, 0);
assert.deepEqual(saved, ['school.zip']);

console.log('one backup download per tab, outliving its panel');
