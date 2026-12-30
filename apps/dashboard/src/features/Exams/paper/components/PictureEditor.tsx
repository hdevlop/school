'use client';

import { useRef, useState, type ClipboardEvent, type DragEvent, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { ImagePlus, Loader2, RefreshCw, Scissors, Trash2, X } from 'lucide-react';
import { cn, SimpleTooltip } from 'najm-kit';
import { EXAM_PAPER_LIMITS, type ExamPaperImage, type ExamPaperQuestion } from '@sms/contracts';
import { addLabel, DEFAULT_IMAGE_WIDTH, labelPlace } from '../config/examPaperModel';
import { isPictureFile, paperImageData } from '../config/paperImage';
import { copiedPictures } from '../config/writingPaste';
import { CutFromPaperDialog, useImportPages } from './CutFromPaperDialog';
import { usePartTranslation } from './partLanguage';
import { Field, NumberField, TextField } from './paperFields';
import type { OnQuestionChange } from './QuestionRow';

type Props = {
  question: ExamPaperQuestion;
  onChange: OnQuestionChange;
  /** Whether the paper may take one more picture: false once it holds as many as it may. */
  canAddImage: boolean;
  /** A « label » picture takes numbered points; any other question's picture is only printed under its instruction. */
  points?: boolean;
};

/** The picture's place under the pointer, in per cent of its width and height. */
function placeIn(frame: HTMLElement, event: { clientX: number; clientY: number }) {
  const box = frame.getBoundingClientRect();
  return {
    x: labelPlace(((event.clientX - box.left) / Math.max(1, box.width)) * 100),
    y: labelPlace(((event.clientY - box.top) / Math.max(1, box.height)) * 100),
  };
}

/**
 * A « label » question's picture and its numbered points. The picture is
 * chosen, dropped or pasted; the browser makes it small enough to keep in the
 * paper (paperImage). A click on it places the next point, a point is dragged
 * (or moved with the arrow keys) to where it belongs, and each point's name is
 * typed below it: the answer key writes it, the pupil's paper leaves its line
 * empty.
 */
export function PictureEditor({ question, onChange, canAddImage, points = true }: Props) {
  const { t } = usePartTranslation();
  const image = question.image;
  const labels = question.labels ?? [];
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const names = useRef(new Map<string, HTMLInputElement>());
  // The point being dragged; a drag that ended is not also a click that adds one.
  const dragging = useRef<string | null>(null);
  const moved = useRef(false);
  const may = canAddImage || Boolean(image);
  // The pages of the paper just imported, to cut the picture from; a picture the teacher cut needs no more checking.
  const pages = useImportPages();
  const [cutting, setCutting] = useState(false);
  const cutFromPaper = (picture: ExamPaperImage) => onChange(({ review, ...current }) => ({
    ...current,
    ...(review === undefined || review === 'picture' || review === 'cropped' ? {} : { review }),
    image: picture,
  }));
  const cutDialog = pages && (
    <CutFromPaperDialog open={cutting} from={image?.src} onClose={() => setCutting(false)} onCut={cutFromPaper} />
  );
  const cutButton = pages && may && (
    <button type="button" disabled={busy} onClick={() => setCutting(true)}
      className="flex h-9 items-center justify-center gap-1.5 rounded-md border px-2.5 text-sm hover:bg-muted disabled:opacity-60">
      <Scissors className="size-4" aria-hidden />
      {image ? t('examPaper.question.cutAgain') : t('examPaper.question.cutFromPaper')}
    </button>
  );

  const take = async (file: Blob | null | undefined) => {
    if (!file || !may) return;
    if (!isPictureFile(file)) { setError(t('examPaper.question.pictureNotPicture')); return; }
    setBusy(true);
    setError(null);
    try {
      const src = await paperImageData(file);
      onChange((current) => ({ ...current, image: { src, width: current.image?.width ?? DEFAULT_IMAGE_WIDTH } }));
    } catch {
      setError(t('examPaper.question.pictureUnreadable'));
    } finally {
      setBusy(false);
    }
  };
  const onPaste = (event: ClipboardEvent) => {
    // A picture's name typed or pasted in a field here is text: only a picture is taken.
    const file = Array.from(event.clipboardData.files).find(isPictureFile) ?? copiedPictures(event.clipboardData)[0];
    if (!file) return;
    event.preventDefault();
    void take(file);
  };
  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragOver(false);
    void take(Array.from(event.dataTransfer.files).find(isPictureFile) ?? event.dataTransfer.files[0]);
  };
  const dropProps = {
    onDragOver: (event: DragEvent) => { event.preventDefault(); setDragOver(true); },
    onDragLeave: () => setDragOver(false),
    onDrop,
  };

  const setLabels = (change: (labels: NonNullable<ExamPaperQuestion['labels']>) => NonNullable<ExamPaperQuestion['labels']>) =>
    onChange((current) => ({ ...current, labels: change(current.labels ?? []) }));
  const focusName = (id: string) => requestAnimationFrame(() => names.current.get(id)?.focus());
  const addAt = (event: MouseEvent<HTMLDivElement>) => {
    if (!points) return;
    if (moved.current) { moved.current = false; return; }
    if (!frame.current) return;
    const place = placeIn(frame.current, event);
    const result = addLabel(question, place.x, place.y);
    if (!result) return;
    onChange({ labels: result.question.labels });
    focusName(result.id);
  };
  const startDrag = (id: string) => (event: PointerEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragging.current = id;
    moved.current = false;
  };
  const drag = (event: PointerEvent<HTMLButtonElement>) => {
    const id = dragging.current;
    if (!id || !frame.current) return;
    moved.current = true;
    const place = placeIn(frame.current, event);
    setLabels((all) => all.map((label) => (label.id === id ? { ...label, ...place } : label)));
  };
  const endDrag = () => { dragging.current = null; };
  const nudge = (id: string) => (event: KeyboardEvent<HTMLButtonElement>) => {
    const step = event.shiftKey ? 5 : 1;
    const by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      setLabels((all) => all.filter((label) => label.id !== id));
      return;
    }
    if (!by) return;
    event.preventDefault();
    setLabels((all) => all.map((label) => (label.id === id ? { ...label, x: labelPlace(label.x + by[0]), y: labelPlace(label.y + by[1]) } : label)));
  };

  const fileInput = (
    <input ref={picker} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden"
      onChange={(event) => { void take(event.target.files?.[0]); event.target.value = ''; }} />
  );

  if (!image) {
    return (
      <div className="grid gap-1.5">
        <span className="text-xs font-medium text-muted-foreground">{t('examPaper.question.picture')}</span>
        <button type="button" disabled={!may || busy} onClick={() => picker.current?.click()} onPaste={onPaste} {...dropProps}
          className={cn('flex min-h-28 flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed px-4 py-5 text-center text-sm text-muted-foreground transition-colors',
            'hover:border-primary hover:bg-primary/5 hover:text-primary focus-visible:border-primary focus-visible:outline-none disabled:pointer-events-none disabled:opacity-60',
            dragOver && 'border-primary bg-primary/5 text-primary')}>
          {busy ? <Loader2 className="size-6 animate-spin" aria-hidden /> : <ImagePlus className="size-6" aria-hidden />}
          <span className="font-medium">{busy ? t('examPaper.question.pictureLoading') : t('examPaper.question.pictureAdd')}</span>
          <span className="text-xs">{may ? t('examPaper.question.pictureDrop') : t('examPaper.question.pictureFull', { count: EXAM_PAPER_LIMITS.images })}</span>
        </button>
        {cutButton}
        {fileInput}
        {cutDialog}
        {error && <p className="text-xs font-medium text-destructive">{error}</p>}
      </div>
    );
  }

  return (
    <div className="grid gap-2" onPaste={onPaste}>
      <div className="flex flex-wrap items-end gap-2">
        <span className="me-auto self-center text-xs font-medium text-muted-foreground">{t('examPaper.question.picture')}</span>
        <Field label={t('examPaper.question.pictureWidth')} className="w-28">
          {(id) => <NumberField id={id} value={image.width} step={5} min={EXAM_PAPER_LIMITS.imageWidthMin} max={EXAM_PAPER_LIMITS.imageWidthMax}
            onValue={(width) => onChange((current) => (current.image ? { ...current, image: { ...current.image, width: Math.round(width) } } : current))} />}
        </Field>
        <button type="button" disabled={busy} onClick={() => picker.current?.click()}
          className="flex h-9 items-center gap-1.5 rounded-md border px-2.5 text-sm hover:bg-muted disabled:opacity-60">
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <RefreshCw className="size-4" aria-hidden />}
          {t('examPaper.question.pictureReplace')}
        </button>
        {cutButton}
        <SimpleTooltip content={t('examPaper.question.pictureRemove')}>
          <button type="button" aria-label={t('examPaper.question.pictureRemove')}
            onClick={() => onChange((current) => { const { image: _removed, pictureLine: _line, ...rest } = current; return rest; }, { undoable: true })}
            className="flex size-9 items-center justify-center rounded-md border text-destructive hover:bg-destructive/10">
            <Trash2 className="size-4" aria-hidden />
          </button>
        </SimpleTooltip>
        {fileInput}
        {cutDialog}
      </div>
      {error && <p className="text-xs font-medium text-destructive">{error}</p>}

      {/* The picture at the editor's width, its points where the paper prints them: places are in per cent, left to right. */}
      <div className={cn('flex justify-center rounded-lg border bg-muted/30 p-2', dragOver && 'border-primary')} {...dropProps}>
        <div ref={frame} dir="ltr" role="presentation" onClick={addAt}
          className={cn('relative max-w-full', points && labels.length < EXAM_PAPER_LIMITS.labels ? 'cursor-crosshair' : 'cursor-default')}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image.src} alt="" draggable={false} className="block max-h-112 w-auto max-w-full select-none" />
          {points && labels.map((label, index) => (
            <SimpleTooltip key={label.id} content={t('examPaper.question.pointMove', { number: index + 1 })}>
              <button type="button" aria-label={t('examPaper.question.pointMove', { number: index + 1 })}
                onClick={(event) => { event.stopPropagation(); focusName(label.id); }}
                onPointerDown={startDrag(label.id)} onPointerMove={drag} onPointerUp={endDrag} onPointerCancel={endDrag}
                onKeyDown={nudge(label.id)}
                style={{ left: `${label.x}%`, top: `${label.y}%` }}
                className={cn('absolute flex h-6 min-w-6 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none items-center justify-center rounded-full border-2 px-1 text-xs font-bold shadow active:cursor-grabbing',
                  label.text.trim() ? 'border-foreground bg-background text-foreground' : 'border-amber-500 bg-amber-50 text-amber-700')}>
                {index + 1}
              </button>
            </SimpleTooltip>
          ))}
        </div>
      </div>

      {points ? (
      <div className="grid gap-1.5">
        <span className="text-xs font-medium text-muted-foreground">{t('examPaper.question.picturePoints')}</span>
        {labels.length > 0 && (
          <div className="grid gap-1.5 sm:grid-cols-2">
            {labels.map((label, index) => (
              <div key={label.id} className="flex items-center gap-1.5">
                <span className="flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full border-2 border-foreground px-1 text-xs font-bold">{index + 1}</span>
                <TextField className="min-w-0 flex-1" value={label.text} maxLength={EXAM_PAPER_LIMITS.pairText}
                  ref={(input) => { if (input) names.current.set(label.id, input); else names.current.delete(label.id); }}
                  aria-label={t('examPaper.question.pointName', { number: index + 1 })}
                  placeholder={t('examPaper.question.pointName', { number: index + 1 })}
                  onChange={(event) => setLabels((all) => all.map((item) => (item.id === label.id ? { ...item, text: event.target.value } : item)))} />
                <SimpleTooltip content={t('examPaper.question.removePoint', { number: index + 1 })}>
                  <button type="button" aria-label={t('examPaper.question.removePoint', { number: index + 1 })}
                    onClick={() => setLabels((all) => all.filter((item) => item.id !== label.id))}
                    className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground">
                    <X className="size-3.5" aria-hidden />
                  </button>
                </SimpleTooltip>
              </div>
            ))}
          </div>
        )}
        <p className="text-xs text-muted-foreground">{t('examPaper.question.pictureHint')}</p>
      </div>
      ) : (
        <p className="text-xs text-muted-foreground">{t('examPaper.question.pictureUnderHint')}</p>
      )}
    </div>
  );
}
