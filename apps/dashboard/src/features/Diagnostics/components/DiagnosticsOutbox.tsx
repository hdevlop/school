'use client';

import { useEffect } from 'react';
import { useAuth } from 'najm-auth/client/react';
import { installErrorLog } from '@/lib/errorLog';
import { flushDiagnosticOutbox, hasPendingDiagnosticReport } from '../utils/outbox';

/**
 * Mounted once in the dashboard shell. It starts the error log a diagnostic
 * report includes, and sends a report that waited for the connection: when
 * the app opens and whenever the device comes back online.
 */
export function DiagnosticsOutbox() {
  const { user } = useAuth();
  const userId = (user as { id?: string } | null)?.id;

  useEffect(() => { installErrorLog(); }, []);

  useEffect(() => {
    if (!userId) return;
    const flush = () => { if (hasPendingDiagnosticReport(userId)) void flushDiagnosticOutbox(userId); };
    flush();
    window.addEventListener('online', flush);
    return () => window.removeEventListener('online', flush);
  }, [userId]);

  return null;
}
