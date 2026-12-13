'use client';

import { create } from 'zustand';
import type { BackupTransferProgress } from '@/services/backupApi';

/**
 * How the last download of this tab ended; `id` tells one ending from the
 * next. `message` is the server's reason for a failure, when it gave one.
 */
export type BackupDownloadResult = { id: number; ok: boolean; message: string | null };

/**
 * The backup download of this tab. It lives here, not in the panel that
 * started it, so closing the settings or moving to another page leaves it
 * running and on screen: reopening the panel shows the same progress, and
 * while no panel shows it `BackupDownloadNotice` does. `useBackupDownload`
 * runs it; nothing else writes here.
 */
interface BackupDownloadState {
  running: boolean;
  progress: BackupTransferProgress | null;
  /** When the running download started (ms), so its clock survives the panel closing. */
  startedAt: number | null;
  /** Progress bars on screen; the app-wide notice waits while there is one. */
  viewers: number;
  result: BackupDownloadResult | null;
  /** Counts a progress bar as showing the download until the returned function runs. */
  watch(): () => void;
}

export const useBackupDownloadStore = create<BackupDownloadState>((set) => ({
  running: false,
  progress: null,
  startedAt: null,
  viewers: 0,
  result: null,
  watch() {
    set((state) => ({ viewers: state.viewers + 1 }));
    return () => set((state) => ({ viewers: state.viewers - 1 }));
  },
}));
