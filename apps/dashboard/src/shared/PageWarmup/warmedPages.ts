import { DIAGNOSTIC_LIMITS } from '@sms/contracts';

// The pages this tab's warm-up has read ahead, for a diagnostic report.
let warmed: string[] = [];

export function markPageWarmed(href: string) {
  if (!warmed.includes(href)) warmed = [...warmed, href].slice(-DIAGNOSTIC_LIMITS.warmedPages);
}

export function warmedPages(): string[] {
  return warmed;
}
