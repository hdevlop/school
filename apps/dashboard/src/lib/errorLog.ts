// The script errors a tab has met since it was opened, for a diagnostic
// report: a page that "does nothing" on one phone often failed with an error
// nobody saw. Messages only, never the values on the page.

import { DIAGNOSTIC_LIMITS, type DiagnosticErrorEntry } from '@sms/contracts';

let errors: DiagnosticErrorEntry[] = [];
let installed = false;

const clip = (value: string) => value.slice(0, DIAGNOSTIC_LIMITS.text);
const seconds = () => Math.round(performance.now() / 100) / 10;

export function recordError(message: string, source: string | null = null) {
  errors = [...errors, { at: seconds(), message: clip(message), source: source ? clip(source) : null }].slice(-DIAGNOSTIC_LIMITS.errors);
}

/** Starts listening once per tab; later calls do nothing. */
export function installErrorLog() {
  if (installed || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('error', (event) => {
    recordError(event.message || String(event.error ?? 'Error'), event.filename ? `${event.filename}:${event.lineno}` : null);
  });
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason as { message?: unknown } | undefined;
    recordError(typeof reason?.message === 'string' ? reason.message : String(event.reason), 'unhandled promise');
  });
}

export function recentErrors(): DiagnosticErrorEntry[] {
  return errors;
}
