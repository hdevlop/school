'use client'

import React, { useEffect, useRef, useState } from 'react';
import { Camera, Eye, FileText, Loader2, Paperclip, X } from 'lucide-react';
import { toast } from 'sonner';
import { NButton } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { compressImage } from '@/lib/compressImage';
import type { ReceiptChange } from '../hooks/useFleet';

/** Images and PDFs, as the server keeps them; a phone may also take a photo. */
const ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf';
const MAX_BYTES = 15 * 1024 * 1024;

/** Opens a stored receipt in a new tab, read with the sign-in and the selected year. */
export async function openReceipt(fetchBlob: () => Promise<Blob>, failedText: string) {
  // Opened before the request so the browser does not block it as a pop-up.
  const tab = window.open('', '_blank');
  try {
    const url = URL.createObjectURL(await fetchBlob());
    if (tab) tab.location.href = url;
    else window.location.assign(url);
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  } catch {
    tab?.close();
    toast.error(failedText);
  }
}

type Props = {
  /** The record already has one stored. */
  stored: boolean;
  onView?: () => void;
  value: ReceiptChange;
  onChange: (change: ReceiptChange) => void;
};

/**
 * The invoice or ticket of a visit or a fill-up. A photo is reduced here
 * before it is sent; the server reduces it again and decides what is kept.
 */
const ReceiptPicker = ({ stored, onView, value, onChange }: Props) => {
  const { t } = useTranslation();
  const [preparing, setPreparing] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!value.file || !value.file.type.startsWith('image/')) { setPreview(null); return; }
    const url = URL.createObjectURL(value.file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [value.file]);

  const pick = async (input: HTMLInputElement | null) => {
    const file = input?.files?.[0];
    if (input) input.value = '';
    if (!file) return;
    if (file.size > MAX_BYTES) { toast.error(t('fleet.errors.receiptTooLarge')); return; }
    setPreparing(true);
    try {
      const prepared = file.type.startsWith('image/') ? await compressImage(file, { maxEdge: 2000 }).catch(() => file) : file;
      onChange({ file: prepared, remove: false });
    } finally {
      setPreparing(false);
    }
  };

  const showsStored = stored && !value.file && !value.remove;

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-dashed p-3">
      <span className="text-sm font-medium">{t('fleet.receipt.label')}</span>
      {value.file ? (
        <div className="flex items-center gap-3">
          <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-md bg-muted">
            {/* eslint-disable-next-line @next/next/no-img-element -- a local preview of a file not uploaded yet */}
            {preview ? <img src={preview} alt="" className="h-full w-full object-cover" /> : <FileText className="h-6 w-6 text-primary" aria-hidden />}
          </div>
          <span className="min-w-0 flex-1 truncate text-sm">{value.file.name}</span>
          <NButton type="button" variant="ghost" size="sm" onClick={() => onChange({})} aria-label={t('fleet.receipt.remove')}>
            <X className="h-4 w-4" />
          </NButton>
        </div>
      ) : showsStored ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1 text-sm text-muted-foreground"><Paperclip className="h-4 w-4" />{t('fleet.receipt.attached')}</span>
          {onView && (
            <NButton type="button" variant="outline" size="sm" onClick={onView}>
              <Eye className="h-4 w-4" />{t('fleet.receipt.view')}
            </NButton>
          )}
          <NButton type="button" variant="ghost" size="sm" onClick={() => onChange({ remove: true })}>
            <X className="h-4 w-4" />{t('fleet.receipt.remove')}
          </NButton>
        </div>
      ) : value.remove ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          {t('fleet.receipt.willBeRemoved')}
          <NButton type="button" variant="ghost" size="sm" onClick={() => onChange({})}>{t('common.cancel')}</NButton>
        </div>
      ) : null}
      {!value.file && (
        <div className="flex flex-wrap gap-2">
          <NButton type="button" variant="outline" size="sm" disabled={preparing} onClick={() => cameraInput.current?.click()}>
            {preparing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Camera className="h-4 w-4" />}
            {t('fleet.receipt.takePhoto')}
          </NButton>
          <NButton type="button" variant="outline" size="sm" disabled={preparing} onClick={() => fileInput.current?.click()}>
            <Paperclip className="h-4 w-4" />{t('fleet.receipt.chooseFile')}
          </NButton>
        </div>
      )}
      <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={(event) => pick(event.currentTarget)} />
      <input ref={fileInput} type="file" accept={ACCEPT} className="hidden" onChange={(event) => pick(event.currentTarget)} />
    </div>
  );
};

export default ReceiptPicker;
