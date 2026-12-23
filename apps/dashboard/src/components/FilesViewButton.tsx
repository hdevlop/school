'use client';

import { FolderOpen, LayoutGrid } from 'lucide-react';
import { NButton } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';

/** On a phone, turns a list between its folders and its cards. */
export function FilesViewButton({ isFiles, onChange }: { isFiles: boolean; onChange: (mode: 'cards' | 'files') => void }) {
  const { t } = useTranslation();
  const label = t('common.table.modeOption', { mode: t(isFiles ? 'common.table.modeCards' : 'common.table.modeFiles') });
  const Icon = isFiles ? LayoutGrid : FolderOpen;
  return (
    <NButton type="button" size="icon" variant="outline" className="size-10 shrink-0 p-0" aria-label={label} title={label} onClick={() => onChange(isFiles ? 'cards' : 'files')}>
      <Icon className="size-5" aria-hidden />
    </NButton>
  );
}
