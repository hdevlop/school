'use client'

import React from 'react';
import { Paperclip } from 'lucide-react';
import { NButton } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { openReceipt } from './ReceiptPicker';

/** Opens a record's kept invoice or ticket. */
export const ReceiptLink = ({ fetchBlob }: { fetchBlob: () => Promise<Blob> }) => {
  const { t } = useTranslation();
  return (
    <NButton type="button" variant="outline" size="sm" className="w-fit" onClick={(event) => { event.stopPropagation(); void openReceipt(fetchBlob, t('fleet.receipt.openFailed')); }}>
      <Paperclip className="h-4 w-4" />
      {t('fleet.receipt.view')}
    </NButton>
  );
};
