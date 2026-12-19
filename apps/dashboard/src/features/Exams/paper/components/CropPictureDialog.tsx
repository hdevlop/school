'use client';

import { useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { RotateCcw } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, NButton, cn } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { FREE_IMAGE_CROP_MAX, type FreeImageBlock, type FreeImageCrop } from '@sms/contracts';
import { cropImage, fullRatio, NO_CROP } from '../config/freeImage';

type Side = keyof FreeImageCrop;
const SIDES = ['left', 'top', 'right', 'bottom'] as const;
/** Each handle: the sides it moves, where it stands on the frame, its pointer. A corner is for the pointer alone: its two sides have the keys. */
const HANDLES: { sides: Side[]; x: number; y: number; cursor: string }[] = [
  { sides: ['left', 'top'], x: 0, y: 0, cursor: 'nwse-resize' }, { sides: ['right', 'top'], x: 100, y: 0, cursor: 'nesw-resize' },
  { sides: ['left', 'bottom'], x: 0, y: 100, cursor: 'nesw-resize' }, { sides: ['right', 'bottom'], x: 100, y: 100, cursor: 'nwse-resize' },
  { sides: ['left'], x: 0, y: 50, cursor: 'ew-resize' }, { sides: ['right'], x: 100, y: 50, cursor: 'ew-resize' },
  { sides: ['top'], x: 50, y: 0, cursor: 'ns-resize' }, { sides: ['bottom'], x: 50, y: 100, cursor: 'ns-resize' },
];
const OPPOSITE: Record<Side, Side> = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' };
const within = (value: number, most: number) => Math.round(Math.min(Math.max(0, value), most) * 10) / 10;

/**
 * What of a picture the paper shows: a frame over the whole picture, its
 * edges and corners dragged, or moved with the arrow keys. The picture itself
 * is kept whole, so a crop is undone or changed at any time.
 */
export function CropPictureDialog({ image, open, onClose, onCrop }: {
  image: FreeImageBlock; open: boolean; onClose: () => void;
  /** The sides cut, or none: the whole picture. */
  onCrop: (crop: FreeImageCrop | null) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      {open && <CropContent image={image} onClose={onClose} onCrop={onCrop} />}
    </Dialog>
  );
}

function CropContent({ image, onClose, onCrop }: { image: FreeImageBlock; onClose: () => void; onCrop: (crop: FreeImageCrop | null) => void }) {
  const { t } = useTranslation();
  const [crop, setCrop] = useState<FreeImageCrop>(image.crop ?? NO_CROP);
  const stage = useRef<HTMLDivElement>(null);
  const ratio = fullRatio(image);
  const whole = SIDES.every((side) => !crop[side]);
  const allowed = cropImage(image, whole ? null : crop) !== null;
  const frame = { left: `${crop.left}%`, top: `${crop.top}%`, right: `${crop.right}%`, bottom: `${crop.bottom}%` };

  /** The sides moved by a share of the picture, each stopping before the one across from it. */
  const moved = (from: FreeImageCrop, sides: readonly Side[], dx: number, dy: number) => {
    const next = { ...from };
    for (const side of sides) {
      const by = side === 'left' ? dx : side === 'right' ? -dx : side === 'top' ? dy : -dy;
      next[side] = within(from[side] + by, FREE_IMAGE_CROP_MAX - from[OPPOSITE[side]]);
    }
    return next;
  };
  const drag = (event: ReactPointerEvent<HTMLElement>, sides: readonly Side[] | 'frame') => {
    const box = stage.current?.getBoundingClientRect();
    if (!box || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget;
    const from = crop;
    const { clientX, clientY } = event;
    target.setPointerCapture(event.pointerId);
    const move = (pointer: PointerEvent) => {
      const dx = ((pointer.clientX - clientX) / box.width) * 100;
      const dy = ((pointer.clientY - clientY) / box.height) * 100;
      if (sides !== 'frame') { setCrop(moved(from, sides, dx, dy)); return; }
      // The frame moved whole: its size kept, inside the picture.
      const x = Math.min(Math.max(dx, -from.left), from.right);
      const y = Math.min(Math.max(dy, -from.top), from.bottom);
      setCrop({ left: within(from.left + x, 100), right: within(from.right - x, 100), top: within(from.top + y, 100), bottom: within(from.bottom - y, 100) });
    };
    const stop = () => target.removeEventListener('pointermove', move);
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', stop, { once: true });
    target.addEventListener('pointercancel', stop, { once: true });
  };
  const key = (event: ReactKeyboardEvent, side: Side) => {
    const by = event.shiftKey ? 5 : 1;
    const steps: Record<string, [number, number]> = { ArrowLeft: [-by, 0], ArrowRight: [by, 0], ArrowUp: [0, -by], ArrowDown: [0, by] };
    const step = steps[event.key];
    if (!step) return;
    event.preventDefault();
    setCrop((current) => moved(current, [side], step[0], step[1]));
  };

  return (
    <DialogContent className="max-h-[92dvh] w-[min(96vw,44rem)] max-w-none overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{t('examPaper.picture.crop')}</DialogTitle>
        <DialogDescription>{t('examPaper.picture.cropHint')}</DialogDescription>
      </DialogHeader>
      <div className="grid place-items-center rounded-lg bg-muted p-5">
        <div ref={stage} dir="ltr" data-crop-stage="" className="relative select-none" style={{ aspectRatio: String(ratio), width: `min(100%, calc(55dvh * ${ratio}))` }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a data: URL kept in the paper */}
          <img src={image.src} alt="" draggable={false} className="size-full max-w-none bg-white object-contain" />
          <div className="absolute inset-0 overflow-hidden">
            <div className="absolute cursor-move touch-none outline-2 outline-primary [box-shadow:0_0_0_9999px_rgb(0_0_0/0.45)]" style={frame}
              onPointerDown={(event) => drag(event, 'frame')} />
          </div>
          <div className="pointer-events-none absolute" style={frame}>
            {HANDLES.map(({ sides, x, y, cursor }) => {
              const side = sides.length === 1 ? sides[0] : null;
              return (
                <span key={sides.join('-')} data-cut={sides.join('-')} onPointerDown={(event) => drag(event, sides)} style={{ left: `${x}%`, top: `${y}%`, cursor }}
                  className={cn('pointer-events-auto absolute grid size-5 -translate-x-1/2 -translate-y-1/2 touch-none place-items-center rounded-full pointer-coarse:size-10',
                    'after:size-3 after:rounded-sm after:border-2 after:border-primary after:bg-white focus-visible:ring-2 focus-visible:ring-primary')}
                  {...(side ? {
                    role: 'slider', tabIndex: 0, 'aria-label': t(`examPaper.picture.cut.${side}`),
                    'aria-orientation': side === 'left' || side === 'right' ? 'horizontal' as const : 'vertical' as const,
                    'aria-valuemin': 0, 'aria-valuemax': within(FREE_IMAGE_CROP_MAX - crop[OPPOSITE[side]], 100), 'aria-valuenow': crop[side], 'aria-valuetext': `${Math.round(crop[side])} %`,
                    onKeyDown: (event: ReactKeyboardEvent) => key(event, side),
                  } : { 'aria-hidden': true })} />
              );
            })}
          </div>
        </div>
      </div>
      {!allowed && <p role="alert" className="text-sm text-destructive">{t('examPaper.picture.cropThin')}</p>}
      <DialogFooter className="gap-2">
        <NButton type="button" variant="ghost" autoLoading={false} disabled={whole} onClick={() => setCrop(NO_CROP)} className="sm:me-auto">
          <RotateCcw className="size-4" aria-hidden />{t('examPaper.picture.cropReset')}
        </NButton>
        <NButton type="button" variant="outline" autoLoading={false} onClick={onClose}>{t('examPaper.grid.cancel')}</NButton>
        <NButton type="button" autoLoading={false} disabled={!allowed} onClick={() => { onCrop(whole ? null : crop); onClose(); }}>{t('examPaper.picture.cropApply')}</NButton>
      </DialogFooter>
    </DialogContent>
  );
}
