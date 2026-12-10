import type { DiagnosticReport } from '@sms/contracts';
import { httpStatusOf } from '@/services/apiError';
import { sendDiagnosticReportApi } from '@/services/diagnosticsApi';

/**
 * A report that could not be sent waits on the device, for the account that
 * made it, and goes as soon as the connection is back. Only the latest one:
 * an older check says less than a newer one.
 */
const OUTBOX_KEY = 'school:diagnostics:outbox';

type Pending = { userId: string; report: DiagnosticReport };

function storage() {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

function readPending(): Pending | null {
  try {
    const raw = storage()?.getItem(OUTBOX_KEY);
    return raw ? JSON.parse(raw) as Pending : null;
  } catch {
    return null;
  }
}

function writePending(pending: Pending | null) {
  try {
    if (pending) storage()?.setItem(OUTBOX_KEY, JSON.stringify(pending));
    else storage()?.removeItem(OUTBOX_KEY);
  } catch {
    // Blocked storage: the report is lost with the tab, as before.
  }
}

/**
 * Sends a report, or keeps it for later when the server cannot be reached.
 * A refusal from the server (a malformed report, too many sent) is not kept:
 * sending it again would be refused again.
 */
export async function sendOrQueueReport(userId: string, report: DiagnosticReport): Promise<'sent' | 'queued'> {
  try {
    await sendDiagnosticReportApi(report);
    writePending(null);
    return 'sent';
  } catch (error) {
    if (httpStatusOf(error)) throw error;
    writePending({ userId, report });
    return 'queued';
  }
}

/** Sends the waiting report, if this account has one. */
export async function flushDiagnosticOutbox(userId: string): Promise<boolean> {
  const pending = readPending();
  if (!pending || pending.userId !== userId) return false;
  try {
    await sendDiagnosticReportApi(pending.report);
    writePending(null);
    return true;
  } catch (error) {
    // Refused: drop it. Unreachable: keep it for the next try.
    if (httpStatusOf(error)) writePending(null);
    return false;
  }
}

export function hasPendingDiagnosticReport(userId: string): boolean {
  return readPending()?.userId === userId;
}
