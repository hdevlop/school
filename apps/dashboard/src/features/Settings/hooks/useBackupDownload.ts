'use client';

import { downloadBackupApi } from '@/services/backupApi';
import { saveBackupFile } from '../utils/backupFiles';
import { useBackupDownloadStore } from '../store/backupDownloadStore';

let running: Promise<boolean> | null = null;
let endings = 0;

/** Reloading or closing the tab would end the download, so the browser asks first. */
const holdTab = (event: BeforeUnloadEvent) => { event.preventDefault(); };

async function runDownload() {
  const store = useBackupDownloadStore.setState;
  store({ running: true, progress: null, startedAt: Date.now() });
  window.addEventListener('beforeunload', holdTab);
  try {
    const { file, name } = await downloadBackupApi((progress) => store({ progress }));
    saveBackupFile(file, name);
    store({ result: { id: ++endings, ok: true, message: null } });
    return true;
  } catch (failure) {
    // The server names the reason; `BackupDownloadNotice` says it.
    store({ result: { id: ++endings, ok: false, message: (failure as Error)?.message || null } });
    return false;
  } finally {
    window.removeEventListener('beforeunload', holdTab);
    store({ running: false, progress: null, startedAt: null });
    running = null;
  }
}

/**
 * Downloads and saves a backup; resolves to whether the file was saved. There
 * is one download per tab, and it does not belong to the component that asked:
 * it keeps going when that unmounts, and asking again while it runs joins it
 * instead of making the server build a second one. `BackupDownloadStatus`
 * shows its progress and `BackupDownloadNotice` says how it ended.
 */
export function downloadBackup() {
  return (running ??= runDownload());
}

/** `downloadBackup`, with whether this tab's download is running. */
export function useBackupDownload() {
  const downloading = useBackupDownloadStore((state) => state.running);
  return { download: downloadBackup, downloading };
}
