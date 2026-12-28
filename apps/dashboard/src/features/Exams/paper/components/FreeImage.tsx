'use client';

import { useLayoutEffect, useRef, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import type { ExamPaper, FreeImageBlock, FreeImageCrop } from '@sms/contracts';
import { BLOCK } from '../config/paperPages';
import {
  cropImage, editImage, hasPictureRoom, imageMaxWidth, imageMinWidth, insertFreeImage, newFreeImage, pictureRatio, shownImage, shownShare, sizeImage, updateFreeImage,
  wrapImage, type ImageAction,
} from '../config/freeImage';
import { isPictureFile, paperImageData } from '../config/paperImage';
import { moveFreeBlock } from '../config/paperMove';
import { partLanguage } from '../config/examPaperModel';
import { freeValue, writingAt, type FreeSelection } from '../config/paperFreeText';
import { pageSetup } from '../config/paperPage';
import { dragBlock, keepFocusUntilClick, MoveGrip, type BlockMover } from './blockDrag';

export type ImageCommand = ImageAction | 'wrap' | 'remove' | 'exit';

export type ImageEditor = {
  active: string | null;
  label: string;
  resizeLabel: string;
  choose: (id: string) => void;
  action: (id: string, action: ImageCommand) => void;
  /** A drag's widths are one change: `drag` names it, and the last width closes it. */
  resize: (id: string, width: number, drag: string) => void;
  /** The sides cut from the picture, none for the whole of it. */
  crop: (id: string, crop: FreeImageCrop | null) => void;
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
      const setup = pageSetup(latest().header);
      const fitted = shownImage({ ...image, width: sizeImage(image, width) }, setup).width;
      if (fitted === image.width || fitted === shownImage(image, setup).width) return;
      const next = updateFreeImage(latest(), id, { ...image, width: fitted });
      if (next) save(next, drag);
    },
    crop(id, crop) {
      const image = find(id);
      const cropped = image && cropImage(image, crop);
      const next = cropped && updateFreeImage(latest(), id, cropped);
      if (!next) return;
      save(next);
      choose(id);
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
      let next: ExamPaper | null;
      if (action === 'up' || action === 'down') next = moveFreeBlock(paper, id, action);
      else if (action === 'smaller' || action === 'larger') {
        // On a page that shows it narrower than asked (one on its side), sizes go from what is shown.
        const setup = pageSetup(paper.header);
        const shown = shownImage(image, setup);
        const sized = shownImage(editImage(shown, action), setup);
        next = sized.width === shown.width ? null : updateFreeImage(paper, id, sized);
      } else {
        // Anything else keeps the width asked for, whatever this page shows of it: turned back, the picture is as it was.
        next = updateFreeImage(paper, id, action === 'wrap' ? wrapImage(image, endSide(paper, image)) : editImage(image, action));
      }
      if (!next) return;
      save(next);
      choose(id);
    },
  };
}

/** The side a line ends at where the picture stands: text beside it then still starts at the margin. */
function endSide(paper: ExamPaper, image: FreeImageBlock): 'left' | 'right' {
  const part = paper.parts.find((item) => item.id === image.partId);
  return (part ? partLanguage(part, paper.language) : paper.language) === 'ar' ? 'left' : 'right';
}

/** Room for a picture with text beside it, on the picture and on the text typed around it alike. */
export const wrapStyle = (image: FreeImageBlock) => ({
  '--wrap-w': `${image.width}%`, '--wrap-ratio': image.ratio, '--wrap-h': `calc(var(--text-w,192mm) * ${image.width / 100 / image.ratio})`,
} as CSSProperties);

/** The whole picture drawn larger than its frame, what is cut falling outside it. */
const cropStyle = (crop: FreeImageCrop): CSSProperties => {
  const { across, down } = shownShare(crop);
  return {
    position: 'absolute', maxWidth: 'none', maxHeight: 'none',
    width: `${100 / across}%`, height: `${100 / down}%`, left: `${-crop.left / across}%`, top: `${-crop.top / down}%`,
  };
};

/** The picture as it prints; on screen, dragged to another place with the mouse, and chosen, its outline and the handles to move and resize it by. */
export function FreeImage({ block, edit, mover, beside }: {
  block: FreeImageBlock; edit?: ImageEditor; mover?: BlockMover;
  /** The text after it runs beside it. */
  beside?: boolean;
}) {
  const frame = useRef<HTMLSpanElement>(null);
  const selected = edit?.active === block.id;
  // The picture as drawn now, for a drag begun before its last width.
  const find = useRef(block);
  useLayoutEffect(() => { find.current = block; }, [block]);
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
    const own = handle.closest<HTMLElement>('.free-image');
    const picture = frame.current;
    if (!own || !picture) return;
    handle.setPointerCapture(event.pointerId);
    const id = `drag:${block.id}:${event.timeStamp}`;
    const move = (pointer: PointerEvent) => {
      const box = picture.getBoundingClientRect();
      // The writing width: the row's, or, text beside the picture, what its share of it says.
      const room = beside ? (box.width * 100) / find.current.width : own.getBoundingClientRect().width;
      const px = block.align === 'left' ? pointer.clientX - box.left
        : block.align === 'right' ? box.right - pointer.clientX
          : 2 * Math.abs(pointer.clientX - (box.left + box.right) / 2);
      edit.resize(block.id, (px / room) * 100, id);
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
    <div className="free-image" data-block={BLOCK.image(block.id)} data-wrap={beside ? block.align : undefined} data-over={beside ? undefined : block.over}
      style={beside ? wrapStyle(block) : block.over ? { textAlign: 'left' } : block.inset ? { textAlign: 'left', paddingTop: `${block.inset.top}mm` } : { textAlign: block.align }}>
      <span ref={frame} className="free-pic" style={{ width: beside ? '100%' : `${block.width}%`, ...(block.border ? { isolation: 'isolate', outline: `${block.border.width}pt solid #${block.border.color}`, outlineOffset: `${-block.border.width / 2}pt` } : {}), ...(block.inset && !beside ? { marginLeft: `${Math.max(0, Math.min(100 - block.width, block.inset.left))}%`, ...(block.over ? { top: `${block.inset.top}mm` } : {}) } : {}) }}
        data-selected={selected ? '' : undefined}
        tabIndex={edit ? 0 : undefined} role={edit ? 'button' : undefined} aria-label={edit?.label} aria-pressed={edit ? selected : undefined}
        // A finger on it scrolls the paper: the handle moves it there.
        onPointerDown={mover ? (event) => { if (event.pointerType === 'mouse') dragBlock(event, block.id, mover); } : undefined}
        onMouseDown={edit ? keepFocusUntilClick : undefined}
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
        {block.crop ? (
          <span className="free-crop" style={{ aspectRatio: String(block.ratio) }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- a data: URL kept in the paper */}
            <img src={block.src} alt="" draggable={false} style={cropStyle(block.crop)} />
          </span>
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- a data: URL kept in the paper
          <img src={block.src} alt="" draggable={false} style={{ aspectRatio: String(block.ratio) }} />
        )}
        {selected && mover && <MoveGrip id={block.id} mover={mover} />}
        {edit && selected && (
          <span className="free-pic-handle" data-screen-only="" role="slider" tabIndex={-1} aria-label={edit.resizeLabel}
            aria-valuemin={imageMinWidth(block)} aria-valuemax={imageMaxWidth(block)} aria-valuenow={block.width} aria-valuetext={`${Math.round(block.width)} %`}
            style={{ [block.align === 'right' ? 'left' : 'right']: 'calc(var(--size) / -2)' }} onPointerDown={drag} />
        )}
      </span>
    </div>
  );
}
