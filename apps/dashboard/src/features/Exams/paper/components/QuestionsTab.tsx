'use client';

import { writingAt, type FreeSelection } from '../config/paperFreeText';
import { Fragment, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  closestCenter,
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { AlertTriangle, ArrowDown, ChevronDown, Copy, GripVertical, Plus, Scale, Trash2 } from 'lucide-react';
import { cn, Input, SimpleTooltip } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { EXAM_PAPER_LIMITS, EXAM_PAPER_NUMBER_STYLE_VALUES, EXAM_PAPER_NUMBERING_VALUES, EXAM_PAPER_SCORING_VALUES, EXAM_QUESTION_TYPE_VALUES, writingPoints, type ExamPaper, type ExamPaperNumbering, type ExamPaperNumberStyle, type ExamPaperPart, type ExamPaperScoring, type ExamQuestionType } from '@sms/contracts';
import {
  findQuestion, formatPoints, isMathSubject, MATH_QUESTION_TYPES, moveQuestion, movePart, partLanguage, partScore, questionNames, roundHalf, sectionScores, showsPoints, TEXT_FOLD, type QuestionIssue,
} from '../config/examPaperModel';
import { paperImageCount, paperItemPictureCount } from '../config/paperImage';
import { fieldDirection, NumberField } from './paperFields';
import { QuestionRow, type QuestionChange, type QuestionChangeOptions } from './QuestionRow';
import { QuestionTypesDialog } from './QuestionTypesDialog';
import { ReadingTextCard } from './ReadingTextCard';
import { PartLanguage, usePartTranslation, type PartLanguageCode } from './partLanguage';
import { sectionsMatch, useSectionLine } from './useSectionLine';

const PART = 'part:';
const partKey = (id: string) => `${PART}${id}`;
const order = (paper: ExamPaper) => paper.parts.map((part) => `${part.id}:${part.questions.map((question) => question.id).join(',')}`).join('|');

export type QuestionsTabActions = {
  openQuestion: (questionId: string | null, options?: { focus?: boolean }) => void;
  changeQuestion: (questionId: string, change: QuestionChange, options?: QuestionChangeOptions) => void;
  duplicateQuestion: (questionId: string) => void;
  deleteQuestion: (questionId: string) => void;
  addQuestion: (partId: string, type: ExamQuestionType) => void;
  changePart: (partId: string, patch: Partial<Pick<ExamPaperPart, 'title' | 'planned'>>) => void;
  /** The part's planned points shared evenly among its questions, undoably. */
  spreadPart: (partId: string) => void;
  deletePart: (partId: string) => void;
  /** A copy of the part, its questions with it, right after it. */
  duplicatePart: (partId: string) => void;
  addPart: () => void;
  /** Questions numbered across the paper or from 1 in each part. */
  setNumbering: (numbering: ExamPaperNumbering) => void;
  /** Whether the paper prints « Exercice 2 : » over a question, or its number in a circle. */
  setNumberStyle: (style: ExamPaperNumberStyle) => void;
  /** The exam's total marks for the whole paper, or for the first part, the others scored on their own. */
  setScoring: (scoring: ExamPaperScoring) => void;
  /** A question or part dropped somewhere else: one undoable change. */
  openWriting?: (at: FreeSelection) => void;
  move: (next: ExamPaper, kind: 'question' | 'part') => void;
  toggleFold: (partId: string, folded?: boolean) => void;
};

type Props = {
  paper: ExamPaper;
  numbers: Map<string, number>;
  issues: Map<string, QuestionIssue[]>;
  openQuestionId: string | null;
  focusQuestionId: string | null;
  folded: ReadonlySet<string>;
  actions: QuestionsTabActions;
  /** The reading text changed; `none` adds or removes it. */
  onText: (patch: Partial<ExamPaper['text']>) => void;
  /** The question bank's tab in a part's add-question dialog; `close` closes the dialog. */
  bankFor?: (part: ExamPaperPart, close: () => void) => ReactNode;
};

type Drag = { kind: 'question' | 'part'; id: string; start: ExamPaper; paper: ExamPaper };

/** Questions follow the pointer over questions first, then over the part under it; parts over parts. */
const collision: CollisionDetection = (args) => {
  const ofType = (type: string) => args.droppableContainers.filter((container) => container.data.current?.type === type);
  if (args.active.data.current?.type === 'part') return closestCenter({ ...args, droppableContainers: ofType('part') });
  const questions = ofType('question');
  const overQuestion = pointerWithin({ ...args, droppableContainers: questions });
  if (overQuestion.length) return overQuestion;
  const overPart = pointerWithin({ ...args, droppableContainers: ofType('part') });
  if (overPart.length) return overPart;
  return closestCenter({ ...args, droppableContainers: questions.length ? questions : ofType('part') });
};

function SortableQuestion(props: Omit<React.ComponentProps<typeof QuestionRow>, 'handle'> & { partId: string }) {
  const { partId, ...row } = props;
  const sortable = useSortable({ id: row.question.id, data: { type: 'question', partId } });
  return (
    <div ref={sortable.setNodeRef} style={{ transform: CSS.Translate.toString(sortable.transform), transition: sortable.transition }}
      className={cn('min-w-0', sortable.isDragging && 'rounded-lg border-2 border-dashed border-primary/70 bg-primary/5 [&>*]:invisible')}>
      <QuestionRow {...row} handle={{ ref: sortable.setActivatorNodeRef, attributes: sortable.attributes, listeners: sortable.listeners }} />
    </div>
  );
}

function WritingRows({ paper, partId, before = null, actions }: {
  paper: ExamPaper; partId: string | null; before?: string | null; actions: QuestionsTabActions;
}) {
  const { t } = usePartTranslation();
  return writingAt(paper, partId, before).map((block) => (
    <button type="button" key={block.id} className="flex min-w-0 items-center gap-2 rounded-md border-s-2 px-3 py-2 text-start text-sm hover:bg-muted"
      onClick={() => actions.openWriting?.({ ...block, start: 0, end: 0 })}>
      <span className="shrink-0 text-xs text-muted-foreground">
        {t(block.kind === 'table' ? 'examPaper.grid.label' : block.kind === 'image' ? 'examPaper.picture.label'
          : block.kind === 'lines' ? 'examPaper.answer.label' : 'examPaper.writing.label')}
      </span>
      {block.kind === 'image'
        // eslint-disable-next-line @next/next/no-img-element -- a data: URL kept in the paper
        ? <img src={block.src} alt="" className="h-8 max-w-24 rounded-sm border object-contain" />
        : block.kind === 'lines'
          ? <span className="truncate">{t('examPaper.answer.summary', { count: block.count })} · {t(block.ruling === 'box' ? 'examPaper.answer.box' : `examPaper.question.rulings.${block.ruling}`)}</span>
          : <span dir="auto" className="truncate">{block.kind === 'table' ? block.rows[0].join(' · ') : block.paragraphs.join(' ')}</span>}
      {block.kind === 'text' && writingPoints([block]) > 0 && (
        <span className="ms-auto shrink-0 text-xs font-semibold tabular-nums">{t('examPaper.pointsShort', { count: writingPoints([block]) })}</span>
      )}
    </button>
  ));
}

type PartCardProps = {
  paper: ExamPaper;
  part: ExamPaperPart;
  /** A mathematics paper offers every type; another keeps operations, figures and charts under "more". */
  mathPaper: boolean;
  index: number;
  numbers: Map<string, number>;
  issues: Map<string, QuestionIssue[]>;
  openQuestionId: string | null;
  focusQuestionId: string | null;
  folded: boolean;
  dropTarget: boolean;
  /** Whether the paper may take one more picture. */
  canAddImage: boolean;
  /** Whether the paper may take one more small picture, on a choice or a matching row. */
  canAddItemPicture: boolean;
  actions: QuestionsTabActions;
  /** Offered among the question cards while the paper has no reading text. */
  onAddText?: () => void;
  bankFor?: Props['bankFor'];
};

/** The language a part's editor speaks: its own when it is not the interface's (an Arabic part in a French interface). */
function usePartLanguage(part: ExamPaperPart | undefined, paperLanguage: ExamPaper['language']): PartLanguageCode {
  const { language } = useTranslation();
  if (!part) return null;
  const own = partLanguage(part, paperLanguage);
  return own === language ? null : own;
}

/** A part in its own language: everything inside it, its questions' form and type picker included. */
function PartCard({ paperLanguage, ...props }: PartCardProps & { paperLanguage: ExamPaper['language'] }) {
  return <PartLanguage language={usePartLanguage(props.part, paperLanguage)}><PartCardBody {...props} language={partLanguage(props.part, paperLanguage)} /></PartLanguage>;
}

function PartCardBody({ paper, part, index, issues, openQuestionId, focusQuestionId, folded, dropTarget, mathPaper, canAddImage, canAddItemPicture, actions, onAddText, bankFor, language }: PartCardProps & { language: ExamPaper['language'] }) {
  const { t, words } = usePartTranslation();
  const sortable = useSortable({ id: partKey(part.id), data: { type: 'part', partId: part.id } });
  const points = partScore(paper, part);
  // A sub-question's letter after its head's number: « 3a ».
  const names = useMemo(() => questionNames(paper), [paper]);
  const planned = roundHalf(part.planned);
  const difference = planned > 0 ? roundHalf(points - planned) : 0;
  // Another subject's paper lists operations, figures and charts last, under "Other types".
  const types = mathPaper ? EXAM_QUESTION_TYPE_VALUES : EXAM_QUESTION_TYPE_VALUES.filter((type) => !MATH_QUESTION_TYPES.includes(type));
  const otherTypes = mathPaper ? [] : MATH_QUESTION_TYPES;
  const [choosing, setChoosing] = useState(false);

  return (
    <section {...words} ref={sortable.setNodeRef} style={{ transform: CSS.Translate.toString(sortable.transform), transition: sortable.transition }}
      className={cn(
        'min-w-0 overflow-hidden rounded-xl border bg-card max-sm:rounded-none max-sm:border-x-0',
        sortable.isDragging && 'border-2 border-dashed border-primary/70 opacity-60',
        dropTarget && 'outline-2 outline-dashed outline-offset-2 outline-primary',
      )}
      aria-label={part.title || t('examPaper.part.untitled', { number: index + 1 })}>
      {/* One row on a phone too: there the words beside the points hide, their tooltips and the box's grey sum remain. */}
      <header className="flex min-h-11 items-center gap-1 bg-muted/70 px-1 py-1 sm:flex-wrap sm:gap-1.5 sm:px-1.5">
        <SimpleTooltip content={t('examPaper.actions.drag')}>
          <button type="button" ref={sortable.setActivatorNodeRef} {...sortable.attributes} {...sortable.listeners}
            aria-label={t('examPaper.actions.dragPart')}
            className="flex size-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-background active:cursor-grabbing">
            <GripVertical className="size-4" aria-hidden />
          </button>
        </SimpleTooltip>
        <SimpleTooltip content={folded ? t('examPaper.actions.unfold') : t('examPaper.actions.fold')}>
          <button type="button" aria-expanded={!folded} aria-label={folded ? t('examPaper.actions.unfold') : t('examPaper.actions.fold')}
            onClick={() => actions.toggleFold(part.id)}
            className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-background">
            <ChevronDown className={cn('size-4 transition-transform', folded && '-rotate-90 rtl:rotate-90')} aria-hidden />
          </button>
        </SimpleTooltip>
        {/* Reads as the part's heading until hovered or focused. */}
        <Input dir={fieldDirection(part.title)} value={part.title} onChange={(event) => actions.changePart(part.id, { title: event.target.value })}
          placeholder={t('examPaper.part.titlePlaceholder')} aria-label={t('examPaper.part.title')}
          className="h-8 min-w-0 flex-1 basis-24 border-transparent bg-transparent px-1.5 text-sm font-semibold shadow-none placeholder:font-normal hover:border-input focus-visible:bg-background dark:bg-transparent" />
        {difference !== 0 ? (
          <>
            <SimpleTooltip content={difference < 0
              ? t('examPaper.part.missing', { count: Math.abs(difference), points, planned })
              : t('examPaper.part.extra', { count: difference, points, planned })}>
              <span className="flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                <AlertTriangle className="size-3" aria-hidden /><span className="hidden sm:inline">{t('examPaper.part.mismatch', { points, planned })}</span>
              </span>
            </SimpleTooltip>
            {part.questions.length > 0 && (
              <SimpleTooltip content={t('examPaper.part.spreadHint', { planned, count: part.questions.length })}>
                <button type="button" aria-label={t('examPaper.part.spread')} onClick={() => actions.spreadPart(part.id)}
                  className="flex h-7 shrink-0 items-center gap-1 rounded-md border border-input bg-background px-2 text-xs font-medium hover:border-primary hover:text-primary">
                  <Scale className="size-3.5" aria-hidden /><span className="hidden sm:inline">{t('examPaper.part.spread')}</span>
                </button>
              </SimpleTooltip>
            )}
          </>
        ) : (
          <span className="hidden shrink-0 text-xs tabular-nums text-muted-foreground sm:inline">
            {t('examPaper.part.summary', { points, count: part.questions.length })}
          </span>
        )}
        <label className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground" title={t('examPaper.part.plannedHint')}>
          <span className="hidden sm:inline">{t('examPaper.part.planned')}</span>
          {/* Nothing planned shows empty, the questions' sum in grey, rather than a « 0 » that reads as a mistake. */}
          <NumberField value={part.planned} step={0.5} max={1000} onValue={(value) => actions.changePart(part.id, { planned: value })}
            blankZero placeholder={String(points)}
            className="h-7 w-12 px-1 text-center text-xs placeholder:text-muted-foreground/60 sm:w-14 sm:px-1.5" aria-label={t('examPaper.part.plannedLabel')} />
        </label>
        <SimpleTooltip content={t('examPaper.actions.duplicatePart')}>
          <button type="button" aria-label={t('examPaper.actions.duplicatePart')} onClick={() => actions.duplicatePart(part.id)}
            className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-background hover:text-foreground">
            <Copy className="size-3.5" aria-hidden />
          </button>
        </SimpleTooltip>
        <SimpleTooltip content={t('examPaper.actions.deletePart')}>
          <button type="button" aria-label={t('examPaper.actions.deletePart')} onClick={() => actions.deletePart(part.id)}
            className="flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-background hover:text-destructive">
            <Trash2 className="size-3.5" aria-hidden />
          </button>
        </SimpleTooltip>
      </header>
      {!folded && (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-0.5 p-1.5 max-sm:px-0">
          <SortableContext items={part.questions.map((question) => question.id)} strategy={verticalListSortingStrategy}>
            {part.questions.map((question) => (
              <Fragment key={question.id}>
                <WritingRows paper={paper} partId={part.id} before={question.id} actions={actions} />
                <SortableQuestion
                  partId={part.id}
                  question={question}
                  number={names.get(question.id) ?? '0'}
                  open={openQuestionId === question.id}
                  focusPrompt={focusQuestionId === question.id}
                  issues={issues.get(question.id) ?? []}
                  canAddImage={canAddImage}
                  canAddItemPicture={canAddItemPicture}
                  mathPaper={mathPaper}
                  language={language}
                  onToggle={() => actions.openQuestion(openQuestionId === question.id ? null : question.id)}
                  onChange={(change, options) => actions.changeQuestion(question.id, change, options)}
                  onDuplicate={() => actions.duplicateQuestion(question.id)}
                  onDelete={() => actions.deleteQuestion(question.id)}
                />
              </Fragment>
            ))}
          </SortableContext>
          <WritingRows paper={paper} partId={part.id} actions={actions} />
          {!part.questions.length && !writingAt(paper, part.id).length && <p className="px-2 py-1.5 text-sm text-muted-foreground">{t('examPaper.part.empty')}</p>}
          {/* One button: the types open as cards showing each on the paper, not a row repeated under every part. */}
          <button type="button" aria-haspopup="dialog" onClick={() => setChoosing(true)}
            className="flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-muted-foreground/40 py-1.5 text-xs font-medium text-muted-foreground hover:border-primary hover:bg-primary/5 hover:text-primary max-sm:mx-2 max-sm:mt-2">
            <Plus className="size-3.5" aria-hidden />{t('examPaper.part.addQuestion')}
          </button>
          {choosing && (
            <QuestionTypesDialog open partName={part.title.trim() || t('examPaper.part.untitled', { number: index + 1 })}
              types={types} otherTypes={otherTypes} onClose={() => setChoosing(false)} onType={(type) => actions.addQuestion(part.id, type)} onText={onAddText}
              bank={bankFor?.(part, () => setChoosing(false))} />
          )}
        </div>
      )}
    </section>
  );
}

/** The Questions tab: the parts and their questions, reordered by dragging. */
/** « 6 à vérifier · 1 sans texte », and the way to the next one. */
function ReviewLine({ count, empty, next, onNext }: { count: number; empty: number; next: number; onNext: () => void }) {
  const { t, words } = usePartTranslation();
  return (
    <div role="status" {...words} className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
      <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1">
        {t('examPaper.question.toCheck', { count })}
        {empty > 0 && <span className="font-semibold"> · {t('examPaper.question.toCheckEmpty', { count: empty })}</span>}
      </span>
      <button type="button" onClick={onNext}
        className="flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/50">
        {t('examPaper.question.nextToCheck', { number: next })}<ArrowDown className="size-3.5" aria-hidden />
      </button>
    </div>
  );
}

/**
 * The paper's questions, in the paper's language: its review line, « Ajouter
 * une partie » and its numbering read as its parts do (« Ajouter une
 * question »), whatever the interface's. Each part may still speak its own.
 */
export function QuestionsTab(props: Props) {
  const { language } = useTranslation();
  return (
    <PartLanguage language={props.paper.language === language ? null : props.paper.language}>
      <QuestionsTabBody {...props} />
    </PartLanguage>
  );
}

/** One of two ways the paper prints its questions, or its parts go together. */
function PartChoice<T extends string>({ id, label, values, chosen, onChoose, name }: { id: string; label: string; values: readonly T[]; chosen: T; onChoose: (value: T) => void; name: (value: T) => string }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span id={id}>{label}</span>
      <div className="inline-flex overflow-hidden rounded-md border" role="radiogroup" aria-labelledby={id}>
        {values.map((value) => (
          <button key={value} type="button" role="radio" aria-checked={value === chosen} onClick={() => onChoose(value)}
            className={cn('px-2.5 py-1 font-medium', value === chosen ? 'bg-primary text-primary-foreground' : 'hover:bg-muted hover:text-foreground')}>
            {name(value)}
          </button>
        ))}
      </div>
    </div>
  );
}

function QuestionsTabBody({ paper, numbers, issues, openQuestionId, focusQuestionId, folded, actions, onText, bankFor }: Props) {
  const { t, words } = usePartTranslation();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  const dragRef = useRef<Drag | null>(null);
  const [drag, setDragState] = useState<Drag | null>(null);
  const [dropPart, setDropPart] = useState<string | null>(null);
  const setDrag = (next: Drag | null) => { dragRef.current = next; setDragState(next); };
  const shown = drag?.paper ?? paper;
  // A paper without a subject yet offers every type.
  // Parts with a score each, never one sum.
  const sections = useMemo(() => sectionScores(paper), [paper]);
  const sectionLine = useSectionLine();
  const mathPaper = !paper.header.subject.trim() || isMathSubject(paper.header.subject);
  const canAddImage = paperImageCount(paper) < EXAM_PAPER_LIMITS.images;
  const canAddItemPicture = paperItemPictureCount(paper) < EXAM_PAPER_LIMITS.itemPictures;

  const onDragStart = ({ active }: DragStartEvent) => {
    const kind = active.data.current?.type === 'part' ? 'part' : 'question';
    const id = kind === 'part' ? String(active.id).slice(PART.length) : String(active.id);
    actions.openQuestion(null);
    setDrag({ kind, id, start: paper, paper });
  };

  const onDragOver = ({ over }: DragOverEvent) => {
    const current = dragRef.current;
    if (!current || current.kind !== 'question' || !over) { setDropPart(null); return; }
    const data = over.data.current as { type?: string; partId?: string } | undefined;
    const toPartId = data?.type === 'question' ? findQuestion(current.paper, String(over.id))?.part.id : data?.partId;
    setDropPart(data?.type === 'part' && toPartId && folded.has(toPartId) ? toPartId : null);
    const from = findQuestion(current.paper, current.id);
    if (!from || !toPartId || from.part.id === toPartId) return;
    const target = current.paper.parts.find((part) => part.id === toPartId);
    if (!target) return;
    const at = data?.type === 'question' ? target.questions.findIndex((question) => question.id === over.id) : target.questions.length;
    setDrag({ ...current, paper: moveQuestion(current.paper, current.id, toPartId, at < 0 ? target.questions.length : at) });
  };

  const onDragEnd = ({ over }: DragEndEvent) => {
    const current = dragRef.current;
    setDrag(null);
    setDropPart(null);
    if (!current) return;
    let next = current.paper;
    if (current.kind === 'part') {
      const to = over ? current.start.parts.findIndex((part) => partKey(part.id) === over.id) : -1;
      if (to >= 0) next = movePart(current.start, current.id, to);
    } else if (over) {
      const data = over.data.current as { type?: string; partId?: string } | undefined;
      if (data?.type === 'question' && over.id !== current.id) {
        const place = findQuestion(next, current.id), target = findQuestion(next, String(over.id));
        if (place && target && place.part.id === target.part.id) next = moveQuestion(next, current.id, place.part.id, target.index);
      }
      const landed = findQuestion(next, current.id)?.part.id;
      // Dropped on a folded part: it opens on its new last question.
      if (landed && folded.has(landed)) actions.toggleFold(landed, false);
    }
    if (order(next) !== order(current.start)) actions.move(next, current.kind);
  };

  const active = drag?.kind === 'question' ? findQuestion(shown, drag.id) : null;
  const activePart = drag?.kind === 'part' ? shown.parts.find((part) => part.id === drag.id) : null;
  // The question dragged reads as it did in its part.
  const activeLanguage = usePartLanguage(active?.part, paper.language);

  // The questions with an orange number, in the paper's order; the next one after the open one, round to the first.
  const toCheck = paper.parts.flatMap((part) => part.questions).filter((question) => issues.has(question.id));
  const openAt = toCheck.findIndex((question) => question.id === openQuestionId);
  const nextToCheck = toCheck.length ? toCheck[(openAt + 1) % toCheck.length] : null;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      {/* What an orange number means, and the way to each one: in the paper's language, as the parts below it. */}
      {nextToCheck && (
        <ReviewLine count={toCheck.length} empty={toCheck.filter((question) => issues.get(question.id)?.includes('prompt')).length}
          next={numbers.get(nextToCheck.id) ?? 0} onNext={() => actions.openQuestion(nextToCheck.id, { focus: true })} />
      )}
      {/* The reading text prints before the questions: its card comes first. */}
      {!paper.text.none && (
        <ReadingTextCard paper={paper} folded={drag?.kind === 'part' || folded.has(TEXT_FOLD)} onToggle={() => actions.toggleFold(TEXT_FOLD)}
          onText={onText} onRemove={() => onText({ none: true })} />
      )}
      <WritingRows paper={shown} partId={null} actions={actions} />
      <DndContext sensors={sensors} collisionDetection={collision} onDragStart={onDragStart} onDragOver={onDragOver} onDragEnd={onDragEnd}
        onDragCancel={() => { setDrag(null); setDropPart(null); }}>
        <SortableContext items={shown.parts.map((part) => partKey(part.id))} strategy={verticalListSortingStrategy}>
          {shown.parts.map((part, index) => (
            <PartCard
              key={part.id}
              paper={shown}
              mathPaper={mathPaper}
              part={part}
              paperLanguage={paper.language}
              index={index}
              numbers={numbers}
              issues={issues}
              openQuestionId={openQuestionId}
              focusQuestionId={focusQuestionId}
              // While a part is dragged every part folds, so they are small and easy to reorder.
              folded={drag?.kind === 'part' || folded.has(part.id)}
              dropTarget={dropPart === part.id}
              canAddImage={canAddImage}
              canAddItemPicture={canAddItemPicture}
              actions={actions}
              onAddText={paper.text.none ? () => onText({ none: false }) : undefined}
              bankFor={bankFor}
            />
          ))}
        </SortableContext>
        <DragOverlay dropAnimation={null}>
          {active && (
            <PartLanguage language={activeLanguage}>
              <QuestionRow question={active.question} number={numbers.get(active.question.id) ?? 0} open={false} overlay
                issues={issues.get(active.question.id) ?? []} onToggle={() => {}} onChange={() => {}} onDuplicate={() => {}} onDelete={() => {}} />
            </PartLanguage>
          )}
          {activePart && (
            <div className="flex min-h-11 rotate-[1deg] items-center gap-2 rounded-xl border bg-muted px-3 text-sm font-semibold shadow-xl">
              <GripVertical className="size-4 text-muted-foreground" aria-hidden />
              <span dir="auto" className="truncate">{activePart.title || t('examPaper.part.untitled', { number: shown.parts.indexOf(activePart) + 1 })}</span>
            </div>
          )}
        </DragOverlay>
      </DndContext>
      <button type="button" onClick={actions.addPart} {...words}
        className="flex items-center justify-center gap-1.5 rounded-xl border border-dashed border-muted-foreground/40 py-2.5 text-sm font-medium text-muted-foreground hover:border-primary hover:bg-primary/5 hover:text-primary max-sm:mx-2">
        <Plus className="size-4" aria-hidden />{t('examPaper.part.addPart')}
      </button>
      {paper.parts.some((part) => part.questions.length) && (
        <div {...words} className="text-xs text-muted-foreground max-sm:px-2">
          <PartChoice id="paper-number-style" label={t('examPaper.part.numberStyle')} values={EXAM_PAPER_NUMBER_STYLE_VALUES} chosen={paper.header.numberStyle ?? 'circle'} onChoose={actions.setNumberStyle}
            name={(style) => t(style === 'exercise' ? 'examPaper.part.numberStyleExercise' : 'examPaper.part.numberStyleCircle')} />
        </div>
      )}
      {/* With one part both numberings print the same: the choice shows once there are two. */}
      {paper.parts.length > 1 && (
        <div {...words} className="grid gap-2 text-xs text-muted-foreground max-sm:px-2">
          {sections && <p data-section-scores="" className={cn('font-semibold tabular-nums', sectionsMatch(sections) ? 'text-foreground' : 'text-amber-700 dark:text-amber-300')}>{sectionLine(sections, paper)}</p>}
          <PartChoice id="paper-numbering" label={t('examPaper.part.numbering')} values={EXAM_PAPER_NUMBERING_VALUES} chosen={paper.header.numbering ?? 'paper'} onChoose={actions.setNumbering}
            name={(numbering) => t(numbering === 'part' ? 'examPaper.part.numberingPart' : 'examPaper.part.numberingPaper')} />
          {showsPoints(paper) && (
            <PartChoice id="paper-scoring" label={t('examPaper.part.scoring', { total: formatPoints(paper.header.totalPoints, paper.language) })} values={EXAM_PAPER_SCORING_VALUES} chosen={paper.header.scoring ?? 'paper'} onChoose={actions.setScoring}
              name={(scoring) => t(scoring === 'part' ? 'examPaper.part.scoringPart' : 'examPaper.part.scoringPaper')} />
          )}
        </div>
      )}
    </div>
  );
}
