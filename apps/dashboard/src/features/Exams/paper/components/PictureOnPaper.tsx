'use client';

import { useLayoutEffect, useRef, useState, type DragEvent, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { EXAM_PAPER_LIMITS, type ExamPaperImage, type ExamPaperLabel, type ExamPaperQuestion } from '@sms/contracts';
import { labelPlace, newPaperId } from '../config/examPaperModel';
import { addPoint, movePoint, removePoint, withImageWidth, withoutImage, withPointName } from '../config/paperEdits';
import type { RowRange } from '../config/paperPages';
import { pictureMoved, picturedParagraph, pictureUnder } from '../config/pictureLine';
import { pictureShape, UNREAD_SHAPE } from '../config/pictureSize';
import { ASKED_TEXT } from '../adapter/nativeWords';
import { followPointer } from './blockDrag';
import { CutFromPaperDialog, useImportPages } from './CutFromPaperDialog';
import { Hint, leaveField, PaperTools, RemoveRow } from './OnPaperTools';
import { EditableText, fieldKey, usePaperEdit, type FieldRow, type PaperEdit } from './PaperEditing';
import { Words } from './Words';
import { usePartTranslation } from './partLanguage';
import { SizedPicture } from './SizedPicture';

/**
 * A question's picture, set where it prints on najm-editor's sheet: chosen or
 * dropped in its place, made wider or narrower by its corner, and, for a
 * « label » question, its numbered points put by a click, pulled, and named
 * under it. No panel opens beside the paper. Where the pages are measured,
 * the same is drawn with nothing to click.
 */

/** The place under the pointer, in per cent of the picture. */
function placeIn(frame: Element, clientX: number, clientY: number) {
  const box = frame.getBoundingClientRect();
  return { x: labelPlace(((clientX - box.left) / Math.max(1, box.width)) * 100), y: labelPlace(((clientY - box.top) / Math.max(1, box.height)) * 100) };
}

const keep = (event: MouseEvent) => event.preventDefault();
/** CSS pixels in a millimetre. */
const PX_MM = 96 / 25.4;

/** Where the picture goes, while there is none. */
export function EmptyPicture({ question }: { question: ExamPaperQuestion }) {
  const { t } = usePartTranslation();
  const edit = usePaperEdit();
  const [over, setOver] = useState(false);
  const take = (event: DragEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setOver(false);
    const file = event.dataTransfer.files[0];
    if (file) edit?.setPicture?.(question.id, file);
  };
  return (
    <button type="button" className="w-empty-pic" data-screen-only="" data-over={over ? '' : undefined} onMouseDown={keep}
      onClick={(event) => { event.stopPropagation(); edit?.pickPicture?.(question.id); }}
      onDragOver={(event) => { event.preventDefault(); event.stopPropagation(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={take}>
      <b>+ {t('examPaper.question.picture')}</b>
      <span>{t('examPaper.onPaper.pictureDrop')}</span>
    </button>
  );
}

/** Its corner, pulled for its width; the picture stays centred, so each side moves as far. */
function SizeGrip({ question, image }: { question: ExamPaperQuestion; image: ExamPaperImage }) {
  const { t } = usePartTranslation();
  const edit = usePaperEdit();
  const pull = (event: PointerEvent<HTMLElement>) => {
    const frame = event.currentTarget.parentElement?.getBoundingClientRect();
    const room = event.currentTarget.parentElement?.parentElement?.getBoundingClientRect().width;
    if (event.button !== 0 || !edit || !frame || !room) return;
    event.preventDefault();
    event.stopPropagation();
    leaveField();
    const { clientX } = event;
    const drag = `drag:picture:${question.id}:${event.timeStamp}`;
    // From the width it shows at: a tall picture is held to its page's height.
    const shown = (frame.width / room) * 100;
    followPointer(event, {
      move: (x) => edit.question(question.id, withImageWidth(shown + ((x - clientX) * 200) / room), drag),
      end: (dropped) => { if (!dropped) edit.question(question.id, withImageWidth(image.width), drag); },
    });
  };
  const nudge = (event: KeyboardEvent) => {
    const by = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[event.key];
    if (!by || !edit) return;
    event.preventDefault();
    event.stopPropagation();
    edit.question(question.id, withImageWidth(image.width + by));
  };
  const name = t('examPaper.onPaper.pictureSize');
  return (
    // A button: the sheet begins a selection of its words at a press on anything else, and this one stands over them.
    <button type="button" className="w-size" data-screen-only="" role="slider" tabIndex={edit ? 0 : undefined} title={name} aria-label={name}
      aria-valuemin={EXAM_PAPER_LIMITS.imageWidthMin} aria-valuemax={EXAM_PAPER_LIMITS.imageWidthMax} aria-valuenow={image.width}
      onMouseDown={keep} onClick={(event) => event.stopPropagation()} onPointerDown={pull} onKeyDown={nudge} />
  );
}

/** What is done to the picture, in the ribbon; `place`: it may go among the words, and after the answer. */
export function PictureTools({ question, place }: { question: ExamPaperQuestion; place?: boolean }) {
  const edit = usePaperEdit();
  // The pages of the paper just imported, to cut the picture from again.
  const pages = useImportPages();
  const [cutting, setCutting] = useState(false);
  const after = question.mediaPlace === 'after';
  const [up, down] = [pictureMoved(question, -1), pictureMoved(question, 1)];
  const moving = (delta: -1 | 1) => (target: PaperEdit) => target.question(question.id, (current) => pictureMoved(current, delta) ?? current);
  return (
    <>
      <PaperTools tools={[
        ...(question.image ? [
          { name: 'examPaper.question.pictureReplace', plain: true, run: (target: PaperEdit) => target.pickPicture?.(question.id) },
          { name: 'examPaper.question.pictureRemove', plain: true, run: (target: PaperEdit) => target.question(question.id, withoutImage) },
          ...(place && up ? [{ name: 'examPaper.question.pictureUp', plain: true, run: moving(-1) }] : []),
          ...(place && down ? [{ name: 'examPaper.question.pictureDown', plain: true, run: moving(1) }] : []),
          ...(place && pictureUnder(question) === null ? [{ name: after ? 'examPaper.onPaper.pictureBefore' : 'examPaper.onPaper.pictureAfter', plain: true, run: (target: PaperEdit) => target.question(question.id, (current) => ({ ...current, mediaPlace: after ? undefined : 'after' })) }] : []),
        ] : []),
        ...(pages ? [{ name: question.image ? 'examPaper.question.cutAgain' : 'examPaper.question.cutFromPaper', plain: true, run: () => setCutting(true) }] : []),
      ]} />
      {edit && pages && (
        <CutFromPaperDialog open={cutting} from={question.image?.src} onClose={() => setCutting(false)}
          // Cut by the teacher, it needs no more checking.
          onCut={(image) => edit.question(question.id, ({ review, ...current }) => ({ ...current, ...(review === undefined || review === 'picture' || review === 'cropped' ? {} : { review }), image }))} />
      )}
    </>
  );
}

/** `among`: between two paragraphs of its words (`nativeCss` draws that one itself). */
export const pictureClass = (question: ExamPaperQuestion) => (pictureUnder(question) === null ? 'q-pic' : 'q-pic among');
/** A picture under the question's instruction, between two of its paragraphs, or after its answer. */
export function MediaPicture({ question, image }: { question: ExamPaperQuestion; image: ExamPaperImage }) {
  return (
    <span className={pictureClass(question)}>
      <SizedPicture className="w-sized" src={image.src} width={image.width}><SizeGrip question={question} image={image} /></SizedPicture>
    </span>
  );
}

/**
 * The corner of a picture between two paragraphs that are the document's own
 * text: the text's style draws the picture (`nativeCss`), and this stands
 * over it, wherever the page puts it. Nothing where School draws the words.
 */
export function PictureAmong({ question, image }: { question: ExamPaperQuestion; image: ExamPaperImage }) {
  const frame = useRef<HTMLSpanElement>(null);
  const at = picturedParagraph(question.prompt, pictureUnder(question) ?? 0);
  const shape = pictureShape(image.src) ?? UNREAD_SHAPE;
  const [place, setPlace] = useState<{ left: number; top: number; room: number; width: number; height: number } | null>(null);
  useLayoutEffect(() => {
    let frameId = 0;
    const follow = () => {
      const own = frame.current?.offsetParent as HTMLElement | null | undefined;
      const words = own?.closest('.ne-extension')?.previousElementSibling;
      const over = words?.matches(ASKED_TEXT) ? words.querySelector<HTMLElement>(`:scope > [data-paragraph="${at.offset}"]`) : null;
      if (own && over) {
        const [box, base] = [over.getBoundingClientRect(), own.getBoundingClientRect()];
        const scale = base.width / own.offsetWidth || 1;
        // The room under the words, less what is left between them and the picture.
        const height = parseFloat(getComputedStyle(over).paddingBottom) - at.room * PX_MM;
        const next = { left: (box.left - base.left) / scale, top: (box.bottom - base.top) / scale - height - at.under * PX_MM, room: box.width / scale, width: height * shape, height };
        setPlace((was) => (was && Object.entries(next).every(([name, value]) => Math.abs(was[name as keyof typeof next] - value) < 0.5) ? was : next));
      } else setPlace(null);
      frameId = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frameId);
  }, [at.offset, at.room, at.under, shape]);
  return (
    <span ref={frame} className={place ? 'w-among' : 'w-among unplaced'} data-screen-only="" style={place ? { left: place.left, top: place.top, width: place.room, height: place.height } : undefined}>
      <span className="w-sized" style={place ? { width: place.width } : undefined}><SizeGrip question={question} image={image} /></span>
    </span>
  );
}

/** A « label » question's picture and points: its rows are the picture, then a line for each point's name. */
export function PointsOnPaper({ question, range, showKey }: { question: ExamPaperQuestion; range: RowRange; showKey: boolean }) {
  const { t } = usePartTranslation();
  const edit = usePaperEdit();
  const image = question.image;
  const points = question.labels ?? [];
  const first = image ? 1 : 0;
  const shown = (index: number) => index >= range.from && (range.to === null || index < range.to);

  // A name is an answer: opened, the answer key shows. One already written is not shown by a click on its point.
  const openName = (point: ExamPaperLabel) => { if (showKey || !point.text.trim()) edit?.open?.(fieldKey(question.id, `label:${point.id}`), 'all'); };
  const add = (event: MouseEvent<HTMLElement>) => {
    event.stopPropagation();
    if (!edit || points.length >= EXAM_PAPER_LIMITS.labels) return;
    const { x, y } = placeIn(event.currentTarget, event.clientX, event.clientY);
    leaveField();
    const id = newPaperId();
    edit.question(question.id, addPoint(id, x, y));
    edit.open?.(fieldKey(question.id, `label:${id}`), 'all');
  };
  const pull = (event: PointerEvent<HTMLElement>, point: ExamPaperLabel) => {
    const frame = event.currentTarget.parentElement;
    if (event.button !== 0 || !edit || !frame) return;
    event.preventDefault();
    event.stopPropagation();
    leaveField();
    const box = event.currentTarget.getBoundingClientRect();
    // Held where it was taken, not by its middle.
    const [offX, offY] = [event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2];
    const drag = `drag:point:${point.id}:${event.timeStamp}`;
    followPointer(event, {
      move: (x, y) => { const to = placeIn(frame, x - offX, y - offY); edit.question(question.id, movePoint(point.id, to.x, to.y), drag); },
      end: (dropped) => { if (!dropped) edit.question(question.id, movePoint(point.id, point.x, point.y), drag); },
    });
  };
  const onKey = (event: KeyboardEvent, point: ExamPaperLabel) => {
    if (!edit) return;
    const step = event.shiftKey ? 5 : 1;
    const by = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    const remove = event.key === 'Delete' || event.key === 'Backspace';
    if (!remove && !by && event.key !== 'Enter') return;
    event.preventDefault();
    event.stopPropagation();
    if (remove) edit.question(question.id, removePoint(point.id));
    else if (by) edit.question(question.id, movePoint(point.id, point.x + by[0], point.y + by[1]));
    else openName(point);
  };
  const row = (index: number): FieldRow => ({
    // No line more here: a point is put on the picture. Enter goes on to the next name.
    add: (target, typed) => {
      target.question(question.id, withPointName(points[index].id, typed));
      const next = points[index + 1];
      if (next) target.open?.(fieldKey(question.id, `label:${next.id}`), 'all');
    },
    remove: (target) => target.question(question.id, removePoint(points[index].id)),
  });

  return (
    <>
      {image && shown(0) && (
        <div className="pic" data-row>
          <SizedPicture className="pic-frame" src={image.src} width={image.width}>
            <span className={points.length < EXAM_PAPER_LIMITS.labels ? 'w-place' : 'w-place full'} data-screen-only="" title={t('examPaper.onPaper.pointsHint')} onMouseDown={keep} onClick={add} />
            {points.map((point, index) => {
              const name = t('examPaper.question.pointMove', { number: index + 1 });
              return (
                <span key={point.id} className={point.text.trim() ? 'pic-pt w-pt' : 'pic-pt w-pt unnamed'} data-point={point.id} style={{ left: `${point.x}%`, top: `${point.y}%` }}
                  role="button" tabIndex={edit ? 0 : undefined} title={name} aria-label={name} onMouseDown={keep}
                  onPointerDown={(event) => pull(event, point)} onKeyDown={(event) => onKey(event, point)}
                  onClick={(event) => { event.stopPropagation(); openName(point); }}>
                  {index + 1}
                </span>
              );
            })}
            <SizeGrip question={question} image={image} />
          </SizedPicture>
        </div>
      )}
      {points.some((_, index) => shown(index + first)) && (
        <ol className="pic-names">
          {points.map((point, index) => shown(index + first) && (
            <li key={point.id} data-row>
              <span className="pic-no">{index + 1}</span>
              <span className="write" dir="auto">
                {showKey && <EditableText at={`label:${point.id}`} value={point.text} row={row(index)} onCommit={(target, text) => target.question(question.id, withPointName(point.id, text))}>
                  {point.text.trim() ? <Words at={`label:${point.id}`} text={point.text} /> : <Hint name="examPaper.question.pointName" number={index + 1} />}
                </EditableText>}
              </span>
              <RemoveRow name="examPaper.question.removePoint" number={index + 1} onRemove={(target) => target.question(question.id, removePoint(point.id))} />
            </li>
          ))}
        </ol>
      )}
      {range.to === null && <PictureTools question={question} />}
    </>
  );
}

export const PICTURE_ON_PAPER_CSS = `
.exam-paper .w-empty-pic{all:unset;box-sizing:border-box;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1mm;width:70%;height:36mm;margin:2mm auto 1mm;border:1.2pt dashed #9ca3af;border-radius:2mm;color:#6b7280;font:400 9.5pt/1.3 system-ui,sans-serif;text-align:center;cursor:pointer}
.exam-paper .w-empty-pic b{color:#374151;font-size:11pt}
.exam-paper .w-empty-pic:is(:hover,:focus-visible,[data-over]){border-color:#15803d;background:#f0fdf4;color:#15803d}
.exam-paper .w-sized{position:relative}
.exam-paper .q:has(>.q-head .w-among){position:relative}
.exam-paper .w-among{position:absolute;z-index:2;display:flex;justify-content:center;pointer-events:none}
.exam-paper .w-among.unplaced{visibility:hidden}
.exam-paper .w-among>.w-sized{display:block;height:100%}
.exam-paper .w-among .w-size{pointer-events:auto}
.exam-paper .w-place{position:absolute;inset:0;cursor:crosshair}
.exam-paper .w-place.full{cursor:default}
.exam-paper .w-pt{cursor:grab;touch-action:none;user-select:none;outline-offset:0.6mm}
.exam-paper .w-pt::after{content:'';position:absolute;inset:-1.8mm;border-radius:999px}
.exam-paper .w-pt:is(:hover,:focus-visible){border-color:#15803d;color:#15803d}
.exam-paper .w-pt.unnamed{border-color:#d97706;color:#b45309;background:#fffbeb}
.exam-paper .w-size{position:absolute;right:-1.6mm;bottom:-1.6mm;width:3.2mm;height:3.2mm;margin:0;padding:0;box-sizing:border-box;border:0.9pt solid #15803d;border-radius:0.8mm;background:#fff;cursor:nwse-resize;touch-action:none}
.exam-paper .w-size::after{content:'';position:absolute;inset:-2mm}
.exam-paper .pic-names .write>.ed{min-width:0;line-height:5.5mm}
`;
