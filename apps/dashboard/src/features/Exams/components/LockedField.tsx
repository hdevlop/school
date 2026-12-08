'use client';

import type { ReactNode } from 'react';
import { Lock } from 'lucide-react';
import { SimpleTooltip } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';

/**
 * A field Planning decides, shown but not changed here: greyed, a lock beside
 * its label, and a tooltip saying where to change it. A disabled field alone
 * looks like any other and gives no reason.
 */
export function LockedField({ locked, children }: { locked: boolean; children: ReactNode }) {
  const { t } = useTranslation();
  if (!locked) return children;
  return (
    <SimpleTooltip content={t('exams.lockedByPlanning')}>
      <div className="relative min-w-0 cursor-not-allowed [&_:disabled]:cursor-not-allowed [&_:disabled]:bg-muted [&_:disabled]:text-muted-foreground [&_[data-disabled]]:bg-muted">
        <Lock className="pointer-events-none absolute end-0 top-0.5 size-3.5 text-muted-foreground" aria-hidden />
        {children}
      </div>
    </SimpleTooltip>
  );
}
