'use client';

import { useLayoutEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { EXAM_PAPER_LIMITS, freeImageMaxWidth, type ExamPaper, type FreeImageBlock } from '@sms/contracts';
import { BLOCK } from '../config/paperPages';
import {
  editImage, fitImageWidth, hasPictureRoom, insertFreeImage, moveFreeImage, newFreeImage, pictureRatio, updateFreeImage, type ImageAction,
} from '../config/freeImage';
import { isPictureFile, paperImageData } from '../config/paperImage';
import { freeValue, writingAt, type FreeSelection } from '../config/paperFreeText';

export type ImageCommand = ImageAction | 'remove' | 'exit';

export type ImageEditor = {
  active: string | null;
  label: string;
  resizeLabel: string;
  choose: (id: string) => void;
  action: (id: string, action: ImageCommand) => void;
  /** A drag's widths are one change: `drag` names it, and the last width closes it. */
  resize: (id: string, width: number, drag: string) => void;
  insert: (at: FreeSelection, file: Blob) => Promise<void>;
};

export function imageEditor(input: {
  active: string | null;
  label: string;
  resizeLabel: string;
  choose: (id: string) => void;
  latest: () => ExamPaper;
  save: (paper: ExamPaper, typingId?: string) => void;
  write: (at: FreeSelection) => void;
  /** Says why nothing changed: no room left, not a picture, unreadable, too large. */
  refuse: (reason: 'noRoom' | 'notPicture' | 'unreadable' | 'limit') => void;
  /** The picture is taller than a page at the usual width: asked before it goes in smaller. */
  confirmReduced: (width: number) => boolean;
}): ImageEditor {
  const { active, label, resizeLabel, choose, latest, save, write, refuse, confirmReduced } = input;
  const find = (id: string) => {
    const block = latest().freeBlocks?.find((item) => item.id === id);
    return block?.kind === 'image' ? block : null;
  };
  return {
    active, label, resizeLabel, choose,
    async insert(at, file) {
      if (!isPictureFile(file)) return refuse('notPicture');
      if (!hasPictureRoom(latest())) return refuse('noRoom');
      let src: string;
      let ratio: number;
      try {
        src = await paperImageData(file);
        ratio = await pictureRatio(src);
      } catch {
        return refuse('unreadable');
      }
      const { image, reduced } = newFreeImage(src, ratio);
      if (reduced && !confirmReduced(image.width)) return;
      const next = insertFreeImage(latest(), at, image);
      if (!next) return refuse(hasPictureRoom(latest()) ? 'limit' : 'noRoom');
      save(next);
      choose(image.id);
    },
    resize(id, width, drag) {
      const image = find(id);
      if (!image) return;
      const fitted = fitImageWidth(width, image.ratio);
      if (fitted === image.width) return;
      const next = updateFreeImage(latest(), id, { ...image, width: fitted });
      if (next) save(next, drag);
    },
    action(id, action) {
      const paper = latest();
      const image = find(id);
      if (!image) return;
      if (action === 'exit' || action === 'remove') {
        const { partId, beforeQuestionId } = image;
        const siblings = writingAt(paper, partId, beforeQuestionId);
        const index = siblings.indexOf(image);
        const after = siblings[index + 1];
        const before = siblings[index - 1];
        if (action === 'remove') {
          const next = updateFreeImage(paper, id, null);
          if (!next) return refuse('limit');
          save(next);
        }
        // The caret goes where writing continues: the text after it, else (removed) the end of the text before it.
        const text = after?.kind === 'text' ? after : action === 'remove' && before?.kind === 'text' ? before : null;
        const offset = text && text === before ? freeValue(text).length : 0;
        write({ partId, beforeQuestionId, id: text?.id, beforeBlockId: text ? undefined : after?.id, start: offset, end: offset });
        return;
      }
      const next = action === 'up' || action === 'down'
        ? moveFreeImage(paper, id, action)
        : updateFreeImage(paper, id, editImage(image, action));
      if (!next) return;
      save(next);
      choose(id);
    },
  };
}

/** The picture as it prints; chosen on screen, its outline and a corner to resize it by. */
export function FreeImage({ block, edit }: { block: FreeImageBlock; edit?: ImageEditor }) {
  const frame = useRef<HTMLSpanElement>(null);
  const selected = edit?.active === block.id;
  useLayoutEffect(() => {
    if (selected && frame.current && document.activeElement !== frame.current) {
      frame.current.focus({ preventScroll: true });
      frame.current.scrollIntoView({ block: 'nearest' });
    }
  }, [selected, block.partId, block.beforeQuestionId]);

  // The width follows the pointer from the picture's fixed edge; a centred picture grows on both sides.
  const drag = (event: ReactPointerEvent<HTMLSpanElement>) => {
    if (!edit || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const handle = event.currentTarget;
    const row = handle.closest<HTMLElement>('.free-image');
    const picture = frame.current;
    if (!row || !picture) return;
    handle.setPointerCapture(event.pointerId);
    const id = `pic:${block.id}:${event.timeStamp}`;
    const move = (pointer: PointerEvent) => {
      const room = row.getBoundingClientRect();
      const box = picture.getBoundingClientRect();
      const px = block.align === 'left' ? pointer.clientX - box.left
        : block.align === 'right' ? box.right - pointer.clientX
          : 2 * Math.abs(pointer.clientX - (box.left + box.right) / 2);
      edit.resize(block.id, (px / room.width) * 100, id);
    };
    const stop = () => {
      handle.removeEventListener('pointermove', move);
      handle.removeEventListener('pointerup', stop);
      handle.removeEventListener('pointercancel', stop);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', stop);
    handle.addEventListener('pointercancel', stop);
  };

  return (
    <div className="free-image" data-block={BLOCK.image(block.id)} style={{ textAlign: block.align }}>
      <span ref={frame} className="free-pic" style={{ width: `${block.width}%` }}
        data-selected={selected ? '' : undefined}
        tabIndex={edit ? 0 : undefined} role={edit ? 'button' : undefined} aria-label={edit?.label} aria-pressed={edit ? selected : undefined}
        onClick={edit ? (event) => { event.stopPropagation(); if (!selected) edit.choose(block.id); } : undefined}
        onKeyDown={edit ? (event) => {
          const key = event.key;
          const act = (action: ImageCommand) => { event.preventDefault(); event.stopPropagation(); edit.action(block.id, action); };
          if (key === 'Delete' || key === 'Backspace') act('remove');
          else if (key === 'Escape' || key === 'Enter') act('exit');
          else if (event.altKey && key === 'ArrowUp') act('up');
          else if (event.altKey && key === 'ArrowDown') act('down');
          else if (key === '+' || key === '=') act('larger');
          else if (key === '-') act('smaller');
        } : undefined}>
        {/* eslint-disable-next-line @next/next/no-img-element -- a data: URL kept in the paper */}
        <img src={block.src} alt="" draggable={false} style={{ aspectRatio: String(block.ratio) }} />
        {edit && selected && (
          <span className="free-pic-handle" data-screen-only="" role="slider" tabIndex={-1} aria-label={edit.resizeLabel}
            aria-valuemin={EXAM_PAPER_LIMITS.imageWidthMin} aria-valuemax={freeImageMaxWidth(block.ratio)} aria-valuenow={block.width}
            style={block.align === 'right' ? { left: -7 } : { right: -7 }} onPointerDown={drag} />
        )}
      </span>
    </div>
  );
}
