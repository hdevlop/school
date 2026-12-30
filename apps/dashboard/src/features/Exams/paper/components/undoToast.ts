import { useCallback } from 'react';
import { toast } from 'sonner';
import { useTranslation } from 'najm-i18n/react';

/** Says a change was made, with the way to take it back. */
export function useUndoToast() {
  const { t } = useTranslation();
  return useCallback((message: string, undo?: () => void) => {
    toast(message, {
      position: 'bottom-center',
      duration: undo ? 5000 : 2000,
      className: '!border-neutral-800 !bg-neutral-900 !text-white',
      action: undo ? { label: t('examPaper.undo'), onClick: undo } : undefined,
    });
  }, [t]);
}
