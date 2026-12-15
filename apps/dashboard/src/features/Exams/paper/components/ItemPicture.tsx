'use client';

import { useRef, useState, type DragEvent } from 'react';
import { ImagePlus, Loader2, X } from 'lucide-react';
import { cn, SimpleTooltip, toast } from 'najm-kit';
import { EXAM_PAPER_LIMITS } from '@sms/contracts';
import { isPictureFile, itemPictureData } from '../config/paperImage';
import { usePartTranslation } from './partLanguage';

type Props = {
  /** The picture as the paper keeps it, a data: URL; absent when there is none. */
  picture: string | undefined;
  /** Sets the picture, or takes it away with undefined. */
  onPicture: (picture: string | undefined) => void;
  /** Whether the paper may take one more small picture: false once it holds as many as it may. */
  canAdd: boolean;
};

/**
 * The picture beside an answer choice or one side of a matching row: a button
 * to choose one (or drop one on it), then its thumbnail, a click on which
 * changes it, with a cross that takes it away. The browser makes it small, as
 * it prints a few centimetres wide.
 */
export function ItemPicture({ picture, onPicture, canAdd }: Props) {
  const { t } = usePartTranslation();
  const picker = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const may = canAdd || Boolean(picture);

  const take = async (file: Blob | null | undefined) => {
    if (!file) return;
    if (!may) { toast.error(t('examPaper.question.pictureFull', { count: EXAM_PAPER_LIMITS.itemPictures })); return; }
    if (!isPictureFile(file)) { toast.error(t('examPaper.question.pictureNotPicture')); return; }
    setBusy(true);
    try {
      onPicture(await itemPictureData(file));
    } catch {
      toast.error(t('examPaper.question.pictureUnreadable'));
    } finally {
      setBusy(false);
    }
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragOver(false);
    void take(Array.from(event.dataTransfer.files).find(isPictureFile) ?? event.dataTransfer.files[0]);
  };
  const label = picture ? t('examPaper.question.itemPictureChange') : t('examPaper.question.itemPictureAdd');

  return (
    <span className="relative shrink-0">
      <input ref={picker} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden"
        onChange={(event) => { void take(event.target.files?.[0]); event.target.value = ''; }} />
      <SimpleTooltip content={may ? label : t('examPaper.question.pictureFull', { count: EXAM_PAPER_LIMITS.itemPictures })}>
        <button type="button" aria-label={label} disabled={busy} onClick={() => (may ? picker.current?.click() : void take(null))}
          onDragOver={(event) => { event.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)} onDrop={onDrop}
          className={cn('flex size-9 items-center justify-center overflow-hidden rounded-md border bg-background text-muted-foreground transition-colors',
            'hover:border-primary hover:text-primary focus-visible:border-primary focus-visible:outline-none disabled:opacity-60',
            !picture && 'border-dashed', !may && 'opacity-50', dragOver && 'border-primary bg-primary/5 text-primary')}>
          {busy
            ? <Loader2 className="size-4 animate-spin" aria-hidden />
            // A data: URL chosen here: next/image has nothing to optimise.
            // eslint-disable-next-line @next/next/no-img-element
            : picture ? <img src={picture} alt="" className="size-full bg-white object-contain" draggable={false} /> : <ImagePlus className="size-4" aria-hidden />}
        </button>
      </SimpleTooltip>
      {picture && !busy && (
        <button type="button" aria-label={t('examPaper.question.itemPictureRemove')} title={t('examPaper.question.itemPictureRemove')}
          onClick={() => onPicture(undefined)}
          className="absolute -end-1.5 -top-1.5 flex size-4 items-center justify-center rounded-full border bg-background text-muted-foreground shadow-sm hover:text-destructive">
          <X className="size-2.5" aria-hidden />
        </button>
      )}
    </span>
  );
}
