'use client';

import { useState } from 'react';
import { TriangleAlert, WifiOff } from 'lucide-react';
import { cn } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { useConnectionQuality } from '@/lib/connectionQuality';

const bannerClassName =
  'pointer-events-auto flex max-w-[calc(100vw-1rem)] items-center gap-x-3 rounded-full border px-4 py-2 text-sm text-foreground shadow-lg';
const actionClassName = 'shrink-0 font-medium text-primary underline-offset-2 hover:underline';

/**
 * Says when the connection is slow or lost (`lib/connectionQuality`), so a
 * page that takes long, or a save that fails, has its reason on screen. The
 * slow notice can be closed for this visit; the lost one stays until the
 * connection is back, and both go away on their own when it recovers.
 *
 * It floats over the top of the page, as a notification does, so coming and
 * going it never moves the page under the pointer.
 */
function Floating({ children }: { children: React.ReactNode }) {
  return <div className="pointer-events-none fixed inset-x-0 top-2 z-[60] flex justify-center px-2">{children}</div>;
}

export function ConnectionBanner() {
  const { t } = useTranslation();
  const quality = useConnectionQuality();
  const [slowDismissed, setSlowDismissed] = useState(false);

  if (quality === 'offline') {
    return (
      <Floating>
        <div role="alert" className={cn(bannerClassName, 'border-destructive/40 bg-background')}>
          <WifiOff className="h-4 w-4 shrink-0 text-destructive" aria-hidden />
          <span className="min-w-0">{t('connection.offline')}</span>
        </div>
      </Floating>
    );
  }

  if (quality === 'slow' && !slowDismissed) {
    return (
      <Floating>
        <div role="status" className={cn(bannerClassName, 'border-amber-300 bg-background dark:border-amber-800')}>
          <TriangleAlert className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden />
          <span className="min-w-0">{t('connection.slow')}</span>
          <button type="button" className={actionClassName} onClick={() => setSlowDismissed(true)}>
            {t('common.close')}
          </button>
        </div>
      </Floating>
    );
  }

  return null;
}
