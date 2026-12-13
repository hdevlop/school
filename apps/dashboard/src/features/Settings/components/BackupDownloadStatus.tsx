'use client';

import { useEffect, useState } from 'react';
import { useNajmFormat } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { BackupTransferProgress } from '@/services/backupApi';
import { useBackupDownloadStore } from '../store/backupDownloadStore';

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

const percentOf = (progress: BackupTransferProgress | null) =>
  progress?.total ? Math.min(100, Math.round((progress.loaded / progress.total) * 100)) : null;

/**
 * What a running download is doing, in words. Until the transfer starts the
 * server is still building the file, which `preparing` says in its own way.
 */
export function useBackupDownloadMessage(preparing: string) {
  const { t } = useTranslation();
  const format = useNajmFormat();
  const progress = useBackupDownloadStore((state) => state.progress);
  const percent = percentOf(progress);
  const message = !progress
    ? t(preparing)
    : percent !== null
      ? t('settings.backup.download.downloading', { percent: format.number(percent) })
      : t('settings.backup.download.downloadingSize', { size: format.number(Math.round(progress.loaded / 104857.6) / 10) });
  return { message, percent };
}

/**
 * Shows that this tab's backup is still on its way. A percentage appears only
 * once it is real: while the server builds the file the bar just moves and the
 * time counts. `canLeave` says the panel may be closed meanwhile; dialogs that
 * wait for the file before going on leave it out.
 */
export function BackupDownloadStatus({ canLeave = false }: { canLeave?: boolean }) {
  const watch = useBackupDownloadStore((state) => state.watch);
  const startedAt = useBackupDownloadStore((state) => state.startedAt);
  const { message, percent } = useBackupDownloadMessage(canLeave ? 'settings.backup.download.preparingCanLeave' : 'settings.backup.download.preparing');
  useEffect(watch, [watch]);
  return <BackupStatusBar message={message} percent={percent} startedAt={startedAt} />;
}

/**
 * The same for a restore: the file's upload has a real percentage, and once it
 * has all arrived the server works without reporting how far it got.
 */
export function BackupRestoreStatus({ progress }: { progress: BackupTransferProgress | null }) {
  const { t } = useTranslation();
  const format = useNajmFormat();
  const percent = percentOf(progress);
  return percent !== null && percent < 100
    ? <BackupStatusBar message={t('settings.backup.restore.uploading', { percent: format.number(percent) })} percent={percent} />
    : <BackupStatusBar message={t('settings.backup.restore.restoring')} percent={null} />;
}

/** `startedAt` counts the time from then; without it, from when the bar appears. */
function BackupStatusBar({ message, percent, startedAt }: { message: string; percent: number | null; startedAt?: number | null }) {
  const [shownAt] = useState(() => Date.now());
  const since = startedAt ?? shownAt;
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="grid gap-1.5" role="status">
      <div
        role="progressbar"
        aria-label={message}
        aria-valuemin={percent === null ? undefined : 0}
        aria-valuemax={percent === null ? undefined : 100}
        aria-valuenow={percent ?? undefined}
        className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
      >
        {percent === null
          ? <div className="h-full w-full animate-pulse rounded-full bg-primary/60" />
          : <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${percent}%` }} />}
      </div>
      <div className="flex justify-between gap-3 text-xs text-muted-foreground">
        <span className="min-w-0">{message}</span>
        <span className="shrink-0 tabular-nums"><bdi>{clock(Math.max(0, Math.floor((now - since) / 1000)))}</bdi></span>
      </div>
    </div>
  );
}
