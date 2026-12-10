'use client';

import { useState } from 'react';
import { TriangleAlert, WifiOff } from 'lucide-react';
import { cn } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { useConnectionQuality } from '@/lib/connectionQuality';

const bannerClassName =
  'mx-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border px-3 py-2 text-sm text-foreground';
const actionClassName = 'ms-auto font-medium text-primary underline-offset-2 hover:underline';

/**
 * Says when the connection is slow or lost (`lib/connectionQuality`), so a
 * page that takes long, or a save that fails, has its reason on screen. The
 * slow notice can be closed for this visit; the lost one stays until the
 * connection is back, and both go away on their own when it recovers.
 */
export function ConnectionBanner() {
  const { t } = useTranslation();
  const quality = useConnectionQuality();
  const [slowDismissed, setSlowDismissed] = useState(false);

  if (quality === 'offline') {
    return (
      <div role="alert" className={cn(bannerClassName, 'border-destructive/40 bg-destructive/10')}>
        <WifiOff className="h-4 w-4 shrink-0 text-destructive" aria-hidden />
        <span className="min-w-0 flex-1">{t('connection.offline')}</span>
      </div>
    );
  }

  if (quality === 'slow' && !slowDismissed) {
    return (
      <div role="status" className={cn(bannerClassName, 'border-border bg-muted')}>
        <TriangleAlert className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden />
        <span className="min-w-0 flex-1">{t('connection.slow')}</span>
        <button type="button" className={actionClassName} onClick={() => setSlowDismissed(true)}>
          {t('common.close')}
        </button>
      </div>
    );
  }

  return null;
}
