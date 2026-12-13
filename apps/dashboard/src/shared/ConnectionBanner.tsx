'use client';

import { useEffect, useState } from 'react';
import { toast } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { useConnectionQuality } from '@/lib/connectionQuality';

/** One toast id, so "slow" turns into "offline" (and back) in place. */
const CONNECTION_TOAST = 'connection-quality';

/**
 * Says when the connection is slow or lost (`lib/connectionQuality`), so a
 * page that takes long, or a save that fails, has its reason on screen. It is
 * the app's own toast (the `Toaster` in `NajmClientRoot`), so it looks like
 * every other message and floats over the page instead of moving it.
 *
 * The slow notice can be closed for this visit; the lost one stays until the
 * connection is back, and both go away on their own when it recovers.
 */
export function ConnectionBanner() {
  const { t } = useTranslation();
  const quality = useConnectionQuality();
  const [slowDismissed, setSlowDismissed] = useState(false);

  useEffect(() => {
    if (quality === 'offline') {
      toast.error(t('connection.offline'), { id: CONNECTION_TOAST, duration: Infinity, dismissible: false, action: undefined });
    } else if (quality === 'slow' && !slowDismissed) {
      toast.warning(t('connection.slow'), {
        id: CONNECTION_TOAST,
        duration: Infinity,
        action: { label: t('common.close'), onClick: () => setSlowDismissed(true) },
      });
    } else {
      toast.dismiss(CONNECTION_TOAST);
    }
  }, [quality, slowDismissed, t]);

  useEffect(() => () => void toast.dismiss(CONNECTION_TOAST), []);

  return null;
}
