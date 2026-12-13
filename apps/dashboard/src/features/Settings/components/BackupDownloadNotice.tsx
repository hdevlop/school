'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { useBackupDownloadStore } from '../store/backupDownloadStore';
import { useBackupDownloadMessage } from './BackupDownloadStatus';

/** One toast id, so the progress line updates in place. */
const BACKUP_TOAST = 'backup-download';

/**
 * Keeps a backup download in sight after its panel closes. While no progress
 * bar shows it (the settings are closed, the user moved to another page), the
 * app's toast does, until it can be closed for this download; when it ends,
 * this says whether the file was saved. Mounted once, in the dashboard shell.
 */
export function BackupDownloadNotice() {
  const { t } = useTranslation();
  const running = useBackupDownloadStore((state) => state.running);
  const startedAt = useBackupDownloadStore((state) => state.startedAt);
  const shown = useBackupDownloadStore((state) => state.viewers > 0);
  const result = useBackupDownloadStore((state) => state.result);
  const { message } = useBackupDownloadMessage('settings.backup.download.preparingShort');
  const [closedFor, setClosedFor] = useState<number | null>(null);
  const said = useRef(result?.id);

  useEffect(() => {
    if (!running) return;
    if (shown || closedFor === startedAt) { toast.dismiss(BACKUP_TOAST); return; }
    toast.loading(t('settings.backup.download.background'), {
      id: BACKUP_TOAST,
      description: message,
      duration: Infinity,
      action: { label: t('common.close'), onClick: () => setClosedFor(startedAt) },
    });
  }, [running, shown, closedFor, startedAt, message, t]);

  useEffect(() => {
    if (!result || result.id === said.current) return;
    said.current = result.id;
    // A fresh toast: updating the progress one in place would keep its endless duration.
    toast.dismiss(BACKUP_TOAST);
    if (result.ok) toast.success(t('settings.backup.download.done'));
    else toast.error(result.message || t('settings.backup.download.failed'));
  }, [result, t]);

  useEffect(() => () => void toast.dismiss(BACKUP_TOAST), []);

  return null;
}
