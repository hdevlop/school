'use client';

import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type FocusEvent, type HTMLAttributes, type KeyboardEvent, type ReactNode, type Ref, type RefObject } from 'react';
import { AlertTriangle, BetweenHorizontalEnd, BetweenVerticalEnd, Braces, Calculator, Check, CircleCheck, Copy, Eraser, Grid3x3, GripVertical, Highlighter, ImagePlus, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { Checkbox, cn, Input, NajmScroll, Popover, PopoverContent, PopoverTrigger, RadioGroup, RadioGroupItem, SimpleTooltip } from 'najm-kit';
import { usePartTranslation } from './partLanguage';
import { EXAM_PAPER_CHART_VALUES, EXAM_PAPER_FIGURE_AXIS_VALUES, EXAM_PAPER_LIMITS, EXAM_PAPER_MARK_VALUES, EXAM_PAPER_MATCH_VALUES, EXAM_PAPER_MEDIA_PLACE_VALUES, EXAM_PAPER_RULING_VALUES, EXAM_QUESTION_TYPE_VALUES, EXAM_PAPER_TEXT_STYLES, styledPiecesAt, type ExamPaperBold, type ExamPaperStyles, type ExamPaperTextStyle, type ExamPaperFigureAxis, type ExamPaperLanguage, type ExamPaperPair, type ExamPaperQuestion, type ExamQuestionType } from '@sms/contracts';
import {
  blankOffsets, cellAnswer, cellPieces, changeQuestionType, markBlanks, markOf, MATH_QUESTION_TYPES, newPaperId, PAIRED_TYPES, pointsMissing, problemBox,
  toAnswerCell, toTextCell, toggleMarkAt, unmarkBlanks, withLinePicture, type QuestionIssue,
} from '../config/examPaperModel';
import { isBoldAt, toggleBold } from '../config/paperBold';
import { problemPairs, removeChoice, withCorrectChoice, withSeveralCorrect } from '../config/paperEdits';
import { readMark } from '../config/paperMarks';
import { pictureUnder } from '../config/pictureLine';
import { correctedKey, keyStatus, operationChecks, promptCalculations, readCalculation, resultText } from '../config/paperCalc';
import { PAPER_LABELS } from '../config/paperLabels';
import { axisRange, figureAxis, figureSizeLimits, figureSquare, middleAxis } from '../config/paperMath';
import { MathKeys, type TextInput } from './MathKeys';
import { PerLineChoice } from './PaperFormat';
import { ItemPicture } from './ItemPicture';
import { mirrorStyle, STYLE_ICONS, STYLE_KEYS } from './BoldTextArea';
import { refreshStyleTarget, useFieldStyleTarget } from './styleTarget';
import { PictureEditor } from './PictureEditor';
import { AreaField, Field, fieldDirection, NumberField, SelectField, TextField } from './paperFields';

export type QuestionChange = Partial<ExamPaperQuestion> | ((question: ExamPaperQuestion) => ExamPaperQuestion);
/** `undoable`: a step of its own for Undo (a drawing cleared, a shape or picture removed, the type changed); without it, a change made while typing goes on joins the typing's step. */
export type QuestionChangeOptions = { undoable?: boolean };
export type OnQuestionChange = (change: QuestionChange, options?: QuestionChangeOptions) => void;

/** A choice or a matching row with one of its pictures set, or taken away (the key then goes, as on a paper saved before). */
function withPicture<T extends object>(item: T, key: string, picture: string | undefined): T {
  if (picture) return { ...item, [key]: picture };
  const { [key]: _gone, ...rest } = item as Record<string, unknown>;
  return rest as T;
}

export type DragHandleProps = {
  ref?: Ref<HTMLButtonElement>;
  attributes?: HTMLAttributes<HTMLElement>;
  listeners?: Record<string, unknown>;
};

type Props = {
  question: ExamPaperQuestion;
  /** As the list shows it: « 3 », or « 3a » for a sub-question. */
  number: number | string;
  open: boolean;
  issues: QuestionIssue[];
  /** Puts the cursor in the question field when the row opens. */
  focusPrompt?: boolean;
  onToggle: () => void;
  onChange: OnQuestionChange;
  onDuplicate: () => void;
  onDelete: () => void;
  handle?: DragHandleProps;
  /** The floating copy that follows the pointer while dragging. */
  overlay?: boolean;
  /** Whether the paper may take one more picture. */
  canAddImage?: boolean;
  /** Whether the paper may take one more small picture: on a choice, a row, a statement or beside a line. */
  canAddItemPicture?: boolean;
  /** A mathematics paper: its questions' fields get the signs a keyboard lacks. */
  mathPaper?: boolean;
  /** The language the question's part prints in: the answer key's words, « reste » or « الباقي ». */
  language?: ExamPaperLanguage;
};

function IconButton({ label, onClick, children, className, skipTab }: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
  /** Left out of the Tab order: a button shown on hover between fields that Tab goes through. */
  skipTab?: boolean;
}) {
  return (
    <SimpleTooltip content={label}>
      <button type="button" aria-label={label} tabIndex={skipTab ? -1 : undefined} onClick={(event) => { event.stopPropagation(); onClick(); }}
        className={cn('flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground', className)}>
        {children}
      </button>
    </SimpleTooltip>
  );
}

/** Adds a line to a list: a full-width dashed button under it, easy to hit and always in the same place. */
function AddLineButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick}
      className="flex h-8 w-full items-center justify-center gap-1.5 rounded-md border border-dashed text-xs font-medium text-muted-foreground hover:border-primary hover:bg-primary/5 hover:text-primary">
      <Plus className="size-3.5" aria-hidden />{children}
    </button>
  );
}

/** Vrai / Faux, the one chosen in green. */
function TrueFalse({ value, onValue }: { value: boolean | null; onValue: (value: boolean) => void }) {
  const { t } = usePartTranslation();
  return (
    <div className="inline-flex w-fit shrink-0 overflow-hidden rounded-md border" role="radiogroup">
      {([true, false] as const).map((option) => (
        <button key={String(option)} type="button" role="radio" aria-checked={value === option}
          onClick={() => onValue(option)}
          className={cn('px-3 py-1.5 text-sm', value === option ? 'bg-green-600 text-white' : 'hover:bg-muted')}>
          {option ? t('examPaper.question.true') : t('examPaper.question.false')}
        </button>
      ))}
    </div>
  );
}

/** What each paired type's rows are called, and what stands between their two sides. */
const PAIR_WORDS: Record<string, { title: string; left: string; right: string; between: string; hint: string }> = {
  matching: { title: 'pairs', left: 'matchLeft', right: 'matchRight', between: '—', hint: 'pairsHint' },
  transform: { title: 'transformRows', left: 'transformGiven', right: 'transformAnswer', between: '→', hint: 'transformHint' },
  operations: { title: 'operations', left: 'operationLeft', right: 'operationRight', between: '=', hint: 'operationsHint' },
  chart: { title: 'bars', left: 'barLabel', right: 'barValue', between: ':', hint: 'chartHint' },
  problem: { title: 'problemQuestions', left: 'problemQuestion', right: 'problemAnswer', between: '→', hint: 'problemHint' },
};

/** The axis choices: none, or which way it runs. */
const AXIS_CHOICES = ['none', ...EXAM_PAPER_FIGURE_AXIS_VALUES] as const;
const AXIS_WORDS: Record<(typeof AXIS_CHOICES)[number], string> = {
  none: 'figureAxisNone', vertical: 'figureAxisVertical', horizontal: 'figureAxisHorizontal', diagonal_down: 'figureAxisDiagonalDown', diagonal_up: 'figureAxisDiagonalUp',
};
/** What the axis's place is counted in: a column, a row, or the top edge's column a diagonal starts from. */
const AXIS_PLACE: Record<ExamPaperFigureAxis, string> = {
  vertical: 'figureAxisColumn', horizontal: 'figureAxisRow', diagonal_down: 'figureAxisStart', diagonal_up: 'figureAxisStart',
};

/**
 * Squared paper or a blank box, its size, its axis and the shapes it gives,
 * drawn on the grid; and on the key's layer, what only the answer key draws.
 * With an axis, the key can draw the shapes' mirror image.
 */
/**
 * A figure's settings: its squares and their size, its frame's columns and
 * rows, its axis and mirror. In its form, and behind the ⚙ of its tools on
 * the paper, where it is drawn.
 */
export function FigureSettings({ question, onChange }: Pick<Props, 'question' | 'onChange'>) {
  const { t } = usePartTranslation();
  const { figure } = question;
  const set = (change: Partial<ExamPaperQuestion['figure']>, options?: QuestionChangeOptions) =>
    onChange((current) => ({ ...current, figure: { ...current.figure, ...change } }), options);
  const square = figureSquare(figure);
  const most = figureSizeLimits(square, EXAM_PAPER_LIMITS);
  const axis = figureAxis(figure);
  // The axis kept inside a frame resized: on its last column or row.
  const fitAxis = (columns: number, rows: number) => {
    if (!axis) return {};
    const range = axisRange(axis.direction, columns, rows);
    return { axis: Math.min(range.max, Math.max(range.min, axis.at)) };
  };
  const resize = (columns: number, rows: number) => set({ columns, rows, ...fitAxis(columns, rows) });
  // 1 cm squares print at their real size: a figure wider than the page would be shrunk, so it is cut to fit.
  const setSquare = (next: 5 | 10) => {
    const fit = figureSizeLimits(next, EXAM_PAPER_LIMITS);
    const columns = Math.min(figure.columns, fit.columns);
    const rows = Math.min(figure.rows, fit.rows);
    set({ square: next, columns, rows, ...fitAxis(columns, rows) });
  };
  // A new axis, or one turned another way, goes through the frame's middle.
  const setDirection = (choice: (typeof AXIS_CHOICES)[number]) => {
    if (choice === 'none') { set({ axis: null }); return; }
    set({ axis: middleAxis(choice, figure.columns, figure.rows), axisDirection: choice });
  };
  const range = axis && axisRange(axis.direction, figure.columns, figure.rows);
  // Behind the canvas's ⚙: the squares, the size and the axis, set once, the drawing keeping the room.
  const settings = (
    <div className="grid grid-cols-2 items-end gap-3">
      <label className="col-span-2 flex h-8 cursor-pointer items-center gap-2 text-sm">
        <Checkbox checked={figure.grid} onCheckedChange={(checked) => set({ grid: checked === true })} />
        {t('examPaper.question.figureGrid')}
      </label>
      <SimpleTooltip content={t('examPaper.question.figureSquareHint')}>
        <div className="col-span-2">
          <Field label={t('examPaper.question.figureSquare')}>
            {(id) => <SelectField id={id} value={String(square) as '5' | '10'} onValue={(value) => setSquare(value === '10' ? 10 : 5)}
              options={[{ value: '5', label: t('examPaper.question.figureSquare5') }, { value: '10', label: t('examPaper.question.figureSquare10') }]} />}
          </Field>
        </div>
      </SimpleTooltip>
      <Field label={t('examPaper.question.figureColumns')}>
        {(id) => <NumberField id={id} value={figure.columns} min={1} max={most.columns} onValue={(columns) => resize(Math.min(most.columns, Math.max(1, Math.round(columns))), figure.rows)} />}
      </Field>
      <Field label={t('examPaper.question.figureRows')}>
        {(id) => <NumberField id={id} value={figure.rows} min={1} max={most.rows} onValue={(rows) => resize(figure.columns, Math.min(most.rows, Math.max(1, Math.round(rows))))} />}
      </Field>
      <Field label={t('examPaper.question.figureAxis')} className={axis ? undefined : 'col-span-2'}>
        {(id) => <SelectField id={id} value={axis?.direction ?? 'none'} onValue={setDirection}
          options={AXIS_CHOICES.map((choice) => ({ value: choice, label: t(`examPaper.question.${AXIS_WORDS[choice]}`) }))} />}
      </Field>
      {axis && range && (
        <Field label={t(`examPaper.question.${AXIS_PLACE[axis.direction]}`)}>
          {(id) => <NumberField id={id} value={axis.at} min={range.min} max={range.max}
            onValue={(at) => set({ axis: Math.min(range.max, Math.max(range.min, Math.round(at))) })} />}
        </Field>
      )}
      {axis && (
        <SimpleTooltip content={t('examPaper.question.figureMirrorHint')}>
          <label className="col-span-2 flex h-8 cursor-pointer items-center gap-2 text-sm">
            <Checkbox checked={figure.mirror === true} onCheckedChange={(checked) => set({ mirror: checked === true })} />
            {t('examPaper.question.figureMirror')}
          </label>
        </SimpleTooltip>
      )}
    </div>
  );
  return settings;
}

/**
 * A figure's form: it is drawn on the paper itself, its tools above it once
 * chosen; here its settings and the answer key's correction criteria.
 */
function FigureEditor({ question, onChange }: Pick<Props, 'question' | 'onChange'>) {
  const { t } = usePartTranslation();
  return (
    <div className="grid gap-3">
      <p className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">{t('examPaper.question.figureOnPaperHint')}</p>
      <FigureSettings question={question} onChange={onChange} />
      <Field label={t('examPaper.question.criteria')}>
        {(id) => <AreaField id={id} value={question.expected} rows={2} onChange={(event) => onChange({ expected: event.target.value })} />}
      </Field>
    </div>
  );
}

/**
 * The question's words in one field: its first line is the instruction, which
 * the paper prints in bold, and what follows Enter is the text under it (a
 * sentence to complete, a passage, a calculation), as the prompt keeps them.
 *
 * The textarea's own letters are transparent over a copy of the text that
 * shows the first line bold, each {blank} tinted and the underlined words
 * underlined. The bold is drawn with a shadow, not a heavier weight, so both
 * layers keep the same letter widths and the cursor stays on the letters it
 * sits between.
 *
 * A fill-in question is written with each blank's answer between braces where
 * it stands, « Le chat {saute} sur le mur », so the text and its key are one
 * field: the paper prints a blank, the key prints the word. The toolbar's
 * braces type a blank where the cursor is, or turn the selected word into
 * one: an Arabic keyboard has no handy brace, and a blank may sit inside a
 * word (اقتنـ{ى}). A « mark » question writes its words to mark the same way,
 * « Le chat {mange} la souris », which its toolbar button marks and unmarks.
 *
 * Words printed bold, italic or underlined for the pupil (« le mot
 * souligné ») toggle with their buttons, Ctrl/Cmd+B, I and U, or the paper's
 * bar; the field marks them on its copy behind the text (mirrorStyle). They
 * are kept beside the prompt as it is stored; a fill-in question's are moved
 * between its stored blanks and the braces shown here (blankOffsets).
 */
function PromptField({ question, onChange, field, keys, canAddItemPicture = true }: Pick<Props, 'question' | 'onChange' | 'canAddItemPicture'> & {
  field: RefObject<HTMLTextAreaElement | null>; keys?: ReactNode;
}) {
  const { t } = usePartTranslation();
  const id = useId();
  const fill = question.type === 'fill_blank';
  const marking = question.type === 'mark';
  const marked = fill ? markBlanks(question) : question.prompt;
  // What the teacher typed, kept while it says what the question says: a bare ___ is not rewritten to {} under the cursor.
  const [draft, setDraft] = useState(marked);
  const text = fill ? (markBlanks(unmarkBlanks(draft)) === marked ? draft : marked) : question.prompt;
  const setText = (next: string) => {
    if (!fill) return onChange({ prompt: next });
    setDraft(next);
    onChange(unmarkBlanks(next));
  };
  const select = (start: number, end: number) => {
    const input = field.current;
    requestAnimationFrame(() => { input?.focus(); input?.setSelectionRange(start, end); });
  };
  const insertBlank = () => {
    const input = field.current;
    const typed = withBlankAt(text, input?.selectionStart ?? text.length, input?.selectionEnd ?? text.length);
    setText(typed.value);
    select(typed.caret, typed.caret);
  };
  const toggleMark = () => {
    const input = field.current;
    const result = toggleMarkAt(text, input?.selectionStart ?? 0, input?.selectionEnd ?? 0);
    if (!result) return;
    setText(result.value);
    select(result.start, result.end);
  };

  // The styled runs where this field shows them, and back: the same offsets but in a fill-in question.
  const offsets = fill ? blankOffsets(question.prompt, text) : null;
  const shownRuns = (runs: readonly ExamPaperBold[] | undefined): ExamPaperBold[] => (!runs?.length ? []
    : !fill ? [...runs]
      : offsets ? runs.map((run) => ({ start: offsets.toShown(run.start, 'start'), end: offsets.toShown(run.end, 'end') })) : []);
  const shownStyles: ExamPaperStyles = { bold: shownRuns(question.bold), italic: shownRuns(question.italic), underline: shownRuns(question.underline) };
  const stored = (start: number, end: number) => (!fill ? { start, end }
    : offsets ? { start: offsets.toStored(start, 'start'), end: offsets.toStored(end, 'end') } : null);
  const stylesAt = (start: number, end: number) => {
    const at = stored(start, end);
    return Object.fromEntries(EXAM_PAPER_TEXT_STYLES.map((style) =>
      [style, Boolean(at) && isBoldAt(question.prompt, question[style], at!.start, at!.end)])) as Record<ExamPaperTextStyle, boolean>;
  };
  const [active, setActive] = useState<Record<ExamPaperTextStyle, boolean>>({ bold: false, italic: false, underline: false });
  const readSelection = () => {
    const input = field.current;
    if (input) setActive(stylesAt(input.selectionStart, input.selectionEnd));
    refreshStyleTarget();
  };
  const toggleStyle = (style: ExamPaperTextStyle) => {
    const input = field.current;
    const at = input && stored(input.selectionStart, input.selectionEnd);
    if (!at) return;
    const result = toggleBold(question.prompt, question[style], at.start, at.end);
    if (!result) return;
    onChange({ [style]: result.runs.length ? result.runs : undefined });
    setActive((current) => ({ ...current, [style]: isBoldAt(question.prompt, result.runs, result.range.start, result.range.end) }));
    select(fill && offsets ? offsets.toShown(result.range.start, 'start') : result.range.start,
      fill && offsets ? offsets.toShown(result.range.end, 'end') : result.range.end);
  };
  const target = useFieldStyleTarget({
    active: () => {
      const input = field.current;
      return input ? stylesAt(input.selectionStart, input.selectionEnd) : { bold: false, italic: false, underline: false };
    },
    toggle: toggleStyle,
  });
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
    const style = STYLE_KEYS[event.key.toLowerCase()];
    if (!style) return;
    // Firefox opens its bookmarks on Ctrl+B, and every browser the page's source on Ctrl+U.
    event.preventDefault();
    toggleStyle(style);
  };

  const dir = fieldDirection(text);
  const layer = 'col-start-1 row-start-1 min-h-[4.75rem] w-full whitespace-pre-wrap break-words rounded-md border px-3 py-2 text-base leading-7 md:text-sm md:leading-7';
  const label = question.type === 'true_false' && question.pairs.length === 0 ? t('examPaper.question.statement') : t('examPaper.question.promptLabel');
  const placeholder = fill ? 'examPaper.question.blankPromptPlaceholder'
    : marking ? 'examPaper.question.markPromptPlaceholder'
      : question.type === 'problem' ? 'examPaper.question.problemPromptPlaceholder'
        : question.type === 'label' ? 'examPaper.question.labelPromptPlaceholder'
          : 'examPaper.question.promptPlaceholder';
  const lines = text.split('\n');
  // A picture beside each sentence: asked for from the bar, and shown for good once a line has one.
  const [addingLinePictures, setAddingLinePictures] = useState(false);
  const hasLinePictures = Boolean(question.linePictures?.some(Boolean));
  const showsLinePictures = hasLinePictures || (addingLinePictures && lines.length > 1);
  const setLinePicture = (line: number, picture: string | undefined) =>
    onChange((current) => ({ ...current, ...withLinePicture(current, line, picture) }), picture ? undefined : { undoable: true });
  const lineStarts: number[] = [];
  lines.reduce((start, line) => { lineStarts.push(start); return start + line.length + 1; }, 0);
  return (
    <div className="grid gap-1">
      <div className="flex min-h-7 flex-wrap items-center gap-0.5">
        <label htmlFor={id} className="me-auto text-xs font-medium text-muted-foreground">{label}</label>
        {keys}
        {fill && (
          <ToolButton label={t('examPaper.question.insertBlank')} onClick={insertBlank}>
            <Braces className="size-4" aria-hidden />{t('examPaper.question.blank')}
          </ToolButton>
        )}
        {marking && (
          <ToolButton label={t('examPaper.question.markWordHint')} onClick={toggleMark}>
            <Highlighter className="size-4" aria-hidden />{t('examPaper.question.markWord')}
          </ToolButton>
        )}
        {EXAM_PAPER_TEXT_STYLES.map((style) => {
          const Icon = STYLE_ICONS[style];
          return (
            <ToolButton key={style} label={t(`examPaper.question.${style}Shortcut`)} onClick={() => toggleStyle(style)} pressed={active[style]}>
              <Icon className="size-4" aria-hidden />
            </ToolButton>
          );
        })}
        {!hasLinePictures && lines.length > 1 && (
          <ToolButton label={t('examPaper.question.linePictures')} onClick={() => setAddingLinePictures((adding) => !adding)} pressed={addingLinePictures}>
            <ImagePlus className="size-4" aria-hidden />
          </ToolButton>
        )}
      </div>
      <div className="grid rounded-md dark:bg-input/30">
        <div aria-hidden dir={dir} className={cn(layer, 'pointer-events-none select-none border-transparent text-foreground')}>
          {lines.map((line, index) => {
            // A blank or a marked word is one piece: its braces are never cut apart.
            const pieces = fill || marking ? line.split(/(\{[^{}\n]*\})/u) : [line];
            let at = lineStarts[index];
            return (
              <Fragment key={index}>
                {index > 0 && '\n'}
                <span className={index === 0 ? '[text-shadow:0.4px_0_0_currentColor,-0.4px_0_0_currentColor]' : undefined}>
                  {pieces.map((piece, number) => {
                    const from = at;
                    at += piece.length;
                    const shown = styledPiecesAt(piece, from, shownStyles).map((part, key) => {
                      const look = mirrorStyle(part);
                      return look ? <span key={key} className={look}>{part.text}</span> : <Fragment key={key}>{part.text}</Fragment>;
                    });
                    if (number % 2 === 0) return <Fragment key={number}>{shown}</Fragment>;
                    return (
                      <mark key={number} className={cn('rounded-sm', piece.slice(1, -1).trim()
                        ? 'bg-green-100 text-green-700 dark:bg-green-900/50 dark:text-green-300'
                        : 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300')}>{shown}</mark>
                    );
                  })}
                </span>
              </Fragment>
            );
          })}
          {'​'}
        </div>
        <textarea id={id} ref={field} dir={dir} value={text}
          placeholder={t(placeholder)}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={onKeyDown}
          onSelect={readSelection}
          onFocus={target.onFocus}
          onBlur={target.onBlur}
          style={{ caretColor: 'CanvasText' }}
          className={cn(layer, 'h-full resize-none overflow-hidden border-input bg-transparent text-transparent shadow-xs outline-none transition-[color,box-shadow]',
            'selection:bg-primary/25 selection:text-transparent placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50')} />
      </div>
      {showsLinePictures && (
        <div className="grid gap-1 rounded-md border border-dashed p-2">
          <span className="text-xs font-medium text-muted-foreground">{t('examPaper.question.linePictures')}</span>
          {/* A line emptied of its words still lists its picture, to take it away. */}
          {lines.map((line, index) => (line.trim() || question.linePictures?.[index]) && (
            <div key={index} className="flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-sm" dir="auto">{line.trim() || '…'}</span>
              <ItemPicture picture={question.linePictures?.[index] || undefined} canAdd={canAddItemPicture} onPicture={(picture) => setLinePicture(index, picture)} />
            </div>
          ))}
          <p className="text-xs text-muted-foreground">{t('examPaper.question.linePicturesHint')}</p>
        </div>
      )}
    </div>
  );
}

/**
 * `value` with a blank typed at the selection: {} with the cursor inside, or
 * the selected word between braces, made the blank's answer.
 */
function withBlankAt(value: string, start: number, end: number) {
  const word = value.slice(start, end).replace(/[{}\n]/g, '').trim();
  return { value: `${value.slice(0, start)}{${word}}${value.slice(end)}`, caret: word ? start + word.length + 2 : start + 1 };
}

/** A table cell with a blank: green once each has an answer, amber while one is empty. */
function blankCellTint(cell: string) {
  const answers = cellPieces(cell).filter((_, index) => index % 2 === 1);
  if (answers.length === 0) return undefined;
  return answers.every((answer) => answer.trim())
    ? 'border-green-500 bg-green-50 dark:bg-green-950/40'
    : 'border-amber-500 bg-amber-50 dark:bg-amber-950/40';
}

const TOOL_BUTTON = 'flex h-7 shrink-0 items-center gap-1 rounded-md px-1.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40';
/** The grid the table's size is picked on: as many columns as a table takes, and rows enough for most. */
const SIZE_GRID = { columns: 8, rows: 10 } as const;

/**
 * The table's size picked on a grid, as in a word processor: the squares under
 * the pointer show it, a click sets it. What is typed stays where it still fits.
 */
export function TableSizePicker({ columns, rows, onSize }: { columns: number; rows: number; onSize: (columns: number, rows: number) => void }) {
  const { t, words } = usePartTranslation();
  const [open, setOpen] = useState(false);
  const [hover, setHover] = useState<{ columns: number; rows: number } | null>(null);
  const shown = hover ?? { columns, rows };
  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); setHover(null); }}>
      <SimpleTooltip content={t('examPaper.question.tableSize')}>
        <PopoverTrigger asChild>
          <button type="button" aria-label={t('examPaper.question.tableSize')} onMouseDown={(event) => event.preventDefault()} className={TOOL_BUTTON}>
            <Grid3x3 className="size-4" aria-hidden />
            <span dir="ltr" className="tabular-nums">{columns}×{rows}</span>
          </button>
        </PopoverTrigger>
      </SimpleTooltip>
      <PopoverContent {...words} align="end" className="w-auto p-2">
        <div dir="ltr" className="grid grid-cols-8 gap-0.5" onMouseLeave={() => setHover(null)}>
          {Array.from({ length: SIZE_GRID.columns * SIZE_GRID.rows }, (_, index) => {
            const size = { columns: (index % SIZE_GRID.columns) + 1, rows: Math.floor(index / SIZE_GRID.columns) + 1 };
            const on = size.columns <= shown.columns && size.rows <= shown.rows;
            return (
              <button key={index} type="button" aria-label={`${size.columns} × ${size.rows}`}
                onMouseEnter={() => setHover(size)} onFocus={() => setHover(size)}
                onClick={() => { onSize(size.columns, size.rows); setOpen(false); }}
                className={cn('size-4 rounded-[3px] border', on ? 'border-primary bg-primary/25' : 'border-border bg-background')} />
            );
          })}
        </div>
        <p dir="ltr" className="mt-1.5 text-center text-xs tabular-nums text-muted-foreground">
          {t('examPaper.question.tableSizeValue', { columns: shown.columns, rows: shown.rows })}
        </p>
      </PopoverContent>
    </Popover>
  );
}

/** The narrowest a table column gets, in pixels: below it the table scrolls sideways instead of hiding its words. */
const COLUMN_MIN_WIDTH = 88;

/**
 * A column's name on as many lines as it takes, so a long one (« Est divisible
 * par 3 ») shows whole in a narrow column. One line all the same: Enter adds
 * none, a pasted line break becomes a space.
 */
function HeaderField({ value, onValue, className, ...props }: Omit<ComponentProps<'textarea'>, 'value' | 'onChange'> & { value: string; onValue: (value: string) => void }) {
  const own = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const field = own.current;
    if (!field) return;
    const fit = () => { field.style.height = 'auto'; field.style.height = `${field.scrollHeight}px`; };
    fit();
    // The column narrows with the panel: its words wrap again. Only a new width: the height set here is no change to answer.
    let width = field.clientWidth;
    const observer = new ResizeObserver(() => {
      if (field.clientWidth === width) return;
      width = field.clientWidth;
      fit();
    });
    observer.observe(field);
    return () => observer.disconnect();
  }, [value]);
  return (
    <textarea ref={own} rows={1} value={value} {...props}
      className={cn(className, 'block resize-none overflow-hidden break-words leading-snug')}
      onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault(); }}
      onChange={(event) => onValue(event.target.value.replace(/\s*\n\s*/gu, ' '))} />
  );
}

/** A small toolbar button that keeps the cell's focus and selection. */
function ToolButton({ label, onClick, disabled, pressed, children }: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
  children: React.ReactNode;
}) {
  return (
    <SimpleTooltip content={label}>
      <button type="button" aria-label={label} aria-pressed={pressed} disabled={disabled}
        onMouseDown={(event) => event.preventDefault()} onClick={onClick}
        className={cn(TOOL_BUTTON,
          pressed && 'bg-green-100 text-green-700 hover:bg-green-100 hover:text-green-800 dark:bg-green-900/50 dark:text-green-300')}>
        {children}
      </button>
    </SimpleTooltip>
  );
}

/**
 * A table to fill in, edited as the paper prints it: one grid, headers on
 * grey, each cell typed in place. The toolbar above it adds rows and columns,
 * and its « Réponse » makes the cell the cursor is in one the pupil fills in,
 * or the whole column from its header: what is typed in it is then its
 * answer, tinted green, which the paper dots and the answer key writes.
 * Tab goes from cell to cell, and from the last one opens a new row.
 *
 * A « classify » question is typed in the same grid: each column's name in
 * its header and the words that go in it down its cells. Every word is an
 * answer there (the paper mixes them in a list above empty columns, the key
 * writes each in its column), so it has no answer or blank button.
 */
function TableEditor({ question, onChange }: Pick<Props, 'question' | 'onChange'>) {
  const { t } = usePartTranslation();
  const sorting = question.type === 'classify';
  const { columns, rows } = question.table;
  const setTable = (change: (table: ExamPaperQuestion['table']) => ExamPaperQuestion['table']) =>
    onChange((current) => ({ ...current, table: change(current.table) }));
  const setCell = (row: number, cell: number, value: string) => setTable((table) => ({
    ...table,
    rows: table.rows.map((item, at) => (at === row ? table.columns.map((_, c) => (c === cell ? value : item[c] ?? '')) : item)),
  }));
  // The cell the cursor is in, or was last: row -1 is the header.
  const [place, setPlace] = useState<{ row: number; cell: number } | null>(null);
  const field = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const focusAt = (row: number, cell: number) => (event: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    field.current = event.currentTarget;
    setPlace({ row, cell });
  };
  const grid = useRef<HTMLTableElement>(null);
  const tabFromLast = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Tab' || event.shiftKey || event.ctrlKey || event.altKey || rows.length >= 20) return;
    event.preventDefault();
    setTable((table) => ({ ...table, rows: [...table.rows, table.columns.map(() => '')] }));
    requestAnimationFrame(() => grid.current?.querySelector<HTMLInputElement>('tbody tr:last-child input')?.focus());
  };
  const at = place && place.cell < columns.length && place.row < rows.length ? place : null;
  const inHeader = at?.row === -1;
  const columnAnswers = (cell: number) => rows.length > 0 && rows.every((row) => cellAnswer(row[cell] ?? '') !== null);
  const value = at && !inHeader ? rows[at.row]?.[at.cell] ?? '' : '';
  const answerOn = at ? (inHeader ? columnAnswers(at.cell) : cellAnswer(value) !== null) : false;
  const answerLabel = !at ? t('examPaper.question.answerPick')
    : inHeader ? t(answerOn ? 'examPaper.question.answerColumnOff' : 'examPaper.question.answerColumn')
      : t(answerOn ? 'examPaper.question.answerCellOff' : 'examPaper.question.answerCell');

  const toggleAnswer = () => {
    if (!at) return;
    if (!inHeader) return setCell(at.row, at.cell, answerOn ? toTextCell(value) : toAnswerCell(value));
    setTable((table) => ({
      ...table,
      rows: table.rows.map((row) => table.columns.map((_, c) => (c === at.cell ? (answerOn ? toTextCell : toAnswerCell)(row[c] ?? '') : row[c] ?? ''))),
    }));
  };
  // A blank inside a word, where the cursor is, or the selected letters made its answer.
  const insertBlank = () => {
    const input = field.current;
    if (!at || inHeader || answerOn || !input) return;
    const typed = withBlankAt(input.value, input.selectionStart ?? input.value.length, input.selectionEnd ?? input.value.length);
    setCell(at.row, at.cell, typed.value);
    requestAnimationFrame(() => { input.focus(); input.setSelectionRange(typed.caret, typed.caret); });
  };
  const input = 'w-full min-w-0 bg-transparent px-6 py-2 text-center outline-none placeholder:font-normal placeholder:text-muted-foreground/70';
  const edge = 'border border-foreground/25 p-0 focus-within:outline-2 focus-within:-outline-offset-2 focus-within:outline-primary';

  return (
    <div className="grid gap-1">
      <div className="flex items-center gap-0.5">
        <span className="me-auto text-xs font-medium text-muted-foreground">{t(sorting ? 'examPaper.question.classifyColumns' : 'examPaper.question.table')}</span>
        <TableSizePicker columns={columns.length} rows={rows.length} onSize={(width, height) => setTable((table) => ({
          columns: Array.from({ length: width }, (_, c) => table.columns[c] ?? ''),
          rows: Array.from({ length: height }, (_, r) => Array.from({ length: width }, (_, c) => table.rows[r]?.[c] ?? '')),
        }))} />
        {rows.length < 20 && (
          <ToolButton label={t('examPaper.question.addRow')} onClick={() => setTable((table) => ({ ...table, rows: [...table.rows, table.columns.map(() => '')] }))}>
            <BetweenHorizontalEnd className="size-4" aria-hidden />
          </ToolButton>
        )}
        {columns.length < 8 && (
          <ToolButton label={t('examPaper.question.addColumn')} onClick={() => setTable((table) => ({ columns: [...table.columns, ''], rows: table.rows.map((row) => [...row, '']) }))}>
            <BetweenVerticalEnd className="size-4" aria-hidden />
          </ToolButton>
        )}
        {/* Emptied, the table keeps its shape and which cells the pupil fills, for another set of words. */}
        <ToolButton label={t('examPaper.question.clearTable')} disabled={![...columns, ...rows.flat()].some((cell) => (cellAnswer(cell) ?? cell).trim())}
          onClick={() => setTable((table) => ({
            columns: table.columns.map(() => ''),
            rows: table.rows.map((row) => row.map((cell) => (cellAnswer(cell) !== null ? '{}' : ''))),
          }))}>
          <Eraser className="size-4" aria-hidden />
        </ToolButton>
        {!sorting && (
          <>
            <span className="mx-1 h-4 w-px bg-border" aria-hidden />
            <ToolButton label={t('examPaper.question.insertBlank')} onClick={insertBlank} disabled={!at || inHeader || answerOn}>
              <Braces className="size-4" aria-hidden />
            </ToolButton>
            <ToolButton label={answerLabel} onClick={toggleAnswer} disabled={!at || (inHeader && rows.length === 0)} pressed={answerOn}>
              <CircleCheck className="size-4" aria-hidden />{t('examPaper.question.answerPlaceholder')}
            </ToolButton>
          </>
        )}
      </div>
      {/* The editor's own scrollbar, as the panel's: it floats over the table, shown while scrolling. */}
      <NajmScroll axis="x" autoHide="scroll">
        <table ref={grid} dir={fieldDirection([...columns, ...rows.flat()].join(' '))} className="w-[calc(100%-1px)] table-fixed border-collapse text-sm"
          style={{ minWidth: columns.length * COLUMN_MIN_WIDTH + 24 }}>
          <thead>
            <tr>
              {columns.map((column, index) => (
                <th key={index} className={cn('group/cell relative bg-muted font-semibold', edge, !sorting && columnAnswers(index) && 'bg-green-100/70 dark:bg-green-900/40')}>
                  <HeaderField dir={fieldDirection(column)} value={column} className={cn(input, 'px-2 font-semibold placeholder:text-muted-foreground/35')}
                    placeholder={t(sorting ? 'examPaper.question.classifyCategory' : 'examPaper.question.columnPlaceholder', { number: index + 1 })}
                    onFocus={focusAt(-1, index)}
                    onValue={(value) => setTable((table) => ({ ...table, columns: table.columns.map((item, c) => (c === index ? value : item)) }))} />
                  {/* Words are sorted into two columns at least. */}
                  {columns.length > (sorting ? 2 : 1) && (
                    <IconButton skipTab label={t('examPaper.question.removeColumn')} className="absolute inset-y-0 end-0.5 my-auto size-6 text-destructive opacity-0 hover:bg-destructive/10 hover:text-destructive focus-visible:opacity-100 group-hover/cell:opacity-100"
                      onClick={() => setTable((table) => ({
                        columns: table.columns.filter((_, c) => c !== index),
                        rows: table.rows.map((row) => row.filter((_, c) => c !== index)),
                      }))}><Trash2 className="size-3.5" aria-hidden /></IconButton>
                  )}
                </th>
              ))}
              <th className="w-6 p-0" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="group/row">
                {columns.map((_, cell) => {
                  const text = row[cell] ?? '';
                  const answer = sorting ? null : cellAnswer(text);
                  const isAnswer = answer !== null;
                  return (
                    <td key={cell} className={cn(edge,
                      isAnswer && (answer.trim() ? 'bg-green-50 dark:bg-green-950/40' : 'bg-amber-50 dark:bg-amber-950/40'),
                      !isAnswer && !sorting && blankCellTint(text) && 'bg-amber-50/60 dark:bg-amber-950/30')}>
                      <input dir={fieldDirection(answer ?? text)} value={answer ?? text}
                        placeholder={isAnswer ? t('examPaper.question.answerPlaceholder') : sorting ? t('examPaper.question.classifyWord') : '……'}
                        aria-label={isAnswer ? t('examPaper.question.answerPlaceholder') : undefined}
                        className={cn(input, isAnswer && 'font-semibold text-green-700 dark:text-green-300')}
                        onFocus={focusAt(rowIndex, cell)}
                        onKeyDown={rowIndex === rows.length - 1 && cell === columns.length - 1 ? tabFromLast : undefined}
                        onChange={(event) => setCell(rowIndex, cell, isAnswer ? `{${event.target.value.replace(/[{}]/g, '')}}` : event.target.value)} />
                    </td>
                  );
                })}
                <td className="p-0">
                  <IconButton skipTab label={t('examPaper.question.removeRow')} className="mx-auto size-6 text-destructive opacity-0 hover:bg-destructive/10 hover:text-destructive focus-visible:opacity-100 group-hover/row:opacity-100"
                    onClick={() => setTable((table) => ({ ...table, rows: table.rows.filter((_, r) => r !== rowIndex) }))}>
                    <Trash2 className="size-3.5" aria-hidden />
                  </IconButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </NajmScroll>
      {sorting && <p className="text-xs text-muted-foreground">{t('examPaper.question.classifyHint')}</p>}
    </div>
  );
}

/**
 * A question the AI import read, for the teacher to check: the model's note,
 * or what it did (proposed the answer key), and a button to mark it checked.
 */
export function ReviewNotice({ question, onChange }: Pick<Props, 'question' | 'onChange'>) {
  const { t } = usePartTranslation();
  if (question.review === undefined) return null;
  const reason = t(`examPaper.review.reasons.${question.review}`);
  // Marked by the teacher, or by what read the paper.
  const by = t(question.review === 'marked' ? 'examPaper.review.badge' : 'examPaper.review.ai');
  return (
    <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 py-1 pe-1 ps-2.5 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-100">
      <Sparkles className="size-3.5 shrink-0 text-amber-600" aria-hidden />
      <span className="min-w-0 flex-1 truncate font-medium" title={`${by}: ${reason}`}>
        <span className="font-bold">{by}:</span> {reason}
      </span>
      <button type="button" onClick={() => onChange(({ review: _review, ...rest }) => rest)}
        className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/40">
        <Check className="size-3.5" aria-hidden />{t('examPaper.review.done')}
      </button>
    </div>
  );
}

/**
 * A question's form: its type and points, its words, and what its type asks for. Under its row in the
 * paper's plan, or alone (`bare`) in the builder's side panel and a phone's sheet, which frame it.
 */
export function QuestionEditor({ question, onChange, focusPrompt, focusIssue, onShowKey, canAddImage = true, canAddItemPicture = true, mathPaper = false, language = 'fr', bare = false }: Pick<Props, 'question' | 'onChange' | 'focusPrompt' | 'canAddImage' | 'canAddItemPicture' | 'mathPaper' | 'language'> & {
  bare?: boolean;
  /** With `focusPrompt`, what the form opens on instead of the question's words: the field a warning is about, or the answer key's (`key`). */
  focusIssue?: QuestionIssue | 'key' | null;
  /** Shows the answer key on the paper, where a problem's answers and solution are typed. */
  onShowKey?: () => void;
}) {
  const { t } = usePartTranslation();
  const prompt = useRef<HTMLTextAreaElement>(null);
  const form = useRef<HTMLDivElement>(null);
  // The text field the cursor was last in, where the signs are typed: the question's words until another is chosen.
  const lastField = useRef<TextInput | null>(null);
  const rememberField = (event: FocusEvent<HTMLDivElement>) => {
    const field = event.target;
    if (field instanceof HTMLTextAreaElement || (field instanceof HTMLInputElement && field.type === 'text' && field.inputMode !== 'decimal')) lastField.current = field;
  };
  const signTarget = () => (lastField.current?.isConnected ? lastField.current : prompt.current);
  const remainder = PAPER_LABELS[language].remainder;
  // Opened to mend something: on the field it is about (each marked data-issue), its first empty one for the key; else on its words.
  useEffect(() => {
    if (!focusPrompt) return;
    const area = focusIssue ? form.current?.querySelector<HTMLElement>(`[data-issue~="${focusIssue}"]`) : null;
    if (area) {
      const fields = Array.from(area.querySelectorAll<HTMLElement>('input:not([type="hidden"]), textarea, button, [role="radio"]'));
      const empty = fields.find((field) => (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) && !field.value.trim());
      area.scrollIntoView({ block: 'center' });
      (focusIssue === 'key' && empty ? empty : fields[0])?.focus({ preventScroll: true });
      return;
    }
    prompt.current?.focus();
    // Its words to write: a new question's instruction comes selected, what is typed takes its place.
    if (focusIssue === 'prompt') prompt.current?.select();
    prompt.current?.scrollIntoView({ block: 'nearest' });
  }, [focusPrompt, focusIssue]);
  const typeOptions = EXAM_QUESTION_TYPE_VALUES.map((type) => ({ value: type, label: t(`examPaper.types.${type}`) }));
  // A picture is put in from the bar's Insert menu and set in its own panel; here only the one the import asks for, until it is added.
  const showsPicture = question.type !== 'label' && !question.image && question.review === 'picture';
  const setChoices = (change: (choices: ExamPaperQuestion['choices']) => ExamPaperQuestion['choices'], options?: QuestionChangeOptions) =>
    onChange((current) => ({ ...current, choices: change(current.choices) }), options);
  const setSentences = (change: (sentences: string[]) => string[]) =>
    onChange((current) => ({ ...current, sentences: change(current.sentences) }));
  const setPairs = (change: (pairs: ExamPaperQuestion['pairs']) => ExamPaperQuestion['pairs'], options?: QuestionChangeOptions) =>
    onChange((current) => ({ ...current, pairs: change(current.pairs) }), options);
  // Answered on ruled lines: their count beside their ruling, at the form's end. A calculation or a chart has a height
  // in lines and no ruling: its count beside the points. A problem's boxes each have theirs, on their row.
  const ruled = (['short_answer', 'writing', 'label'] as ExamQuestionType[]).includes(question.type);
  const takesLines = (['operations', 'chart'] as ExamQuestionType[]).includes(question.type);
  // A picture taken away is one step Undo brings back.
  const pictureChange = (picture: string | undefined): QuestionChangeOptions | undefined => (picture ? undefined : { undoable: true });

  return (
    <div ref={form} className={cn('grid min-w-0 grid-cols-[minmax(0,1fr)] gap-3', !bare && 'border-t px-3 pb-3 pt-3 max-sm:px-2')} onClick={(event) => event.stopPropagation()} onFocus={rememberField}>
      <ReviewNotice question={question} onChange={onChange} />
      <div className={cn('grid items-end gap-3', takesLines ? 'grid-cols-[minmax(0,1fr)_5.5rem_5.5rem]' : 'grid-cols-[minmax(0,1fr)_7rem]')}>
        <Field label={t('examPaper.question.type')}>
          {(id) => <SelectField id={id} value={question.type} options={typeOptions}
            onValue={(type: ExamQuestionType) => onChange((current) => changeQuestionType(current, type), { undoable: true })} />}
        </Field>
        <div data-issue="points" className="grid">
          <Field label={t('examPaper.question.points')}>
            {(id) => <NumberField id={id} value={question.points} step={0.5} max={100} onValue={(points) => onChange({ points })} />}
          </Field>
        </div>
        {/* Its lines (to answer on, to work out, a problem's box) beside its points: two numbers set together. */}
        {takesLines && (
          <Field label={question.type === 'operations' ? t('examPaper.question.workingLines') : question.type === 'problem' ? t('examPaper.question.boxLines') : t('examPaper.question.lines')}>
            {(id) => <NumberField id={id} value={question.lines} max={30} onValue={(lines) => onChange({ lines: Math.round(lines) })} />}
          </Field>
        )}
      </div>

      <PromptField question={question} onChange={onChange} field={prompt} canAddItemPicture={canAddItemPicture}
        keys={(mathPaper || MATH_QUESTION_TYPES.includes(question.type)) && <MathKeys target={signTarget} />} />

      {question.type === 'mcq' && (
        <RadioGroup data-issue="choices correct" value={question.correctChoiceId ?? ''} onValueChange={(correctChoiceId) => onChange(withCorrectChoice(correctChoiceId, true))} className="grid gap-1.5">
          <span className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
            {t(question.correctChoiceIds ? 'examPaper.question.choicesSeveral' : 'examPaper.question.choices')}
            <label className="flex items-center gap-1.5 font-normal">
              <Checkbox checked={question.correctChoiceIds !== undefined} onCheckedChange={(checked) => onChange(withSeveralCorrect(checked === true), { undoable: true })} />
              {t('examPaper.question.severalCorrect')}
            </label>
          </span>
          {question.choices.map((choice, index) => (
            <div key={choice.id} className="flex items-center gap-2">
              {/* The correct choice, ticked in green as the answer key prints it. */}
              {question.correctChoiceIds ? (
                <Checkbox checked={question.correctChoiceIds.includes(choice.id)} onCheckedChange={(checked) => onChange(withCorrectChoice(choice.id, checked === true))}
                  aria-label={t('examPaper.question.markCorrect', { number: index + 1 })}
                  title={t('examPaper.question.markCorrect', { number: index + 1 })}
                  className="data-[state=checked]:border-green-600 data-[state=checked]:bg-green-600" />
              ) : (
                <RadioGroupItem value={choice.id}
                  aria-label={t('examPaper.question.markCorrect', { number: index + 1 })}
                  title={t('examPaper.question.markCorrect', { number: index + 1 })}
                  className="text-green-600 data-[state=checked]:border-green-600 [&_svg]:fill-green-600" />
              )}
              <TextField className="min-w-0 flex-1" value={choice.text} placeholder={t('examPaper.question.choicePlaceholder', { number: index + 1 })}
                onChange={(event) => setChoices((choices) => choices.map((item) => (item.id === choice.id ? { ...item, text: event.target.value } : item)))} />
              {/* A picture to tick or colour, its words under it on the paper. */}
              <ItemPicture picture={choice.picture} canAdd={canAddItemPicture}
                onPicture={(picture) => setChoices((choices) => choices.map((item) => (item.id === choice.id ? withPicture(item, 'picture', picture) : item)), pictureChange(picture))} />
              <IconButton label={t('examPaper.question.removeChoice')} onClick={() => onChange(removeChoice(choice.id))}><X className="size-3.5" aria-hidden /></IconButton>
            </div>
          ))}
          {question.choices.length < 8 && (
            <AddLineButton onClick={() => setChoices((choices) => [...choices, { id: newPaperId(), text: '' }])}>{t('examPaper.question.addChoice')}</AddLineButton>
          )}
        </RadioGroup>
      )}

      {question.type === 'true_false' && (question.pairs.length === 0 ? (
        <div data-issue="key" className="grid gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">{t('examPaper.question.correctAnswer')}</span>
          <TrueFalse value={question.answer} onValue={(answer) => onChange({ answer })} />
          <button type="button" className="w-fit text-xs font-medium text-primary hover:underline"
            onClick={() => onChange((current) => ({ ...current, pairs: [{ id: newPaperId(), left: '', right: '' }, { id: newPaperId(), left: '', right: '' }] }))}>
            + {t('examPaper.question.addStatements')}
          </button>
        </div>
      ) : (
        <div data-issue="key" className="grid gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">{t('examPaper.question.statements')}</span>
          {question.pairs.map((pair, index) => (
            <div key={pair.id} className="flex items-center gap-2">
              <span className="w-5 shrink-0 text-center text-xs tabular-nums text-muted-foreground">{index + 1}</span>
              <TextField className="min-w-0 flex-1" value={pair.left} placeholder={t('examPaper.question.statement')}
                onChange={(event) => setPairs((pairs) => pairs.map((item) => (item.id === pair.id ? { ...item, left: event.target.value } : item)))} />
              {/* A picture after the statement, as a sentence with its picture. */}
              <ItemPicture picture={pair.leftPicture} canAdd={canAddItemPicture}
                onPicture={(picture) => setPairs((pairs) => pairs.map((item) => (item.id === pair.id ? withPicture(item, 'leftPicture', picture) : item)), pictureChange(picture))} />
              <TrueFalse value={pair.right === 'true' ? true : pair.right === 'false' ? false : null}
                onValue={(answer) => setPairs((pairs) => pairs.map((item) => (item.id === pair.id ? { ...item, right: String(answer) } : item)))} />
              <IconButton label={t('examPaper.question.removeRow')} onClick={() => setPairs((pairs) => pairs.filter((item) => item.id !== pair.id))}>
                <X className="size-3.5" aria-hidden />
              </IconButton>
            </div>
          ))}
          {question.pairs.length < 20 && (
            <AddLineButton onClick={() => setPairs((pairs) => [...pairs, { id: newPaperId(), left: '', right: '' }])}>{t('examPaper.question.addStatement')}</AddLineButton>
          )}
          <p className="text-xs text-muted-foreground">{t('examPaper.question.statementsHint')}</p>
        </div>
      ))}

      {question.type === 'reorder' && (
        <div data-issue="sentences" className="grid gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">{t('examPaper.question.sentences')}</span>
          {question.sentences.map((sentence, index) => (
            <div key={index} className="flex items-center gap-2">
              <span className="w-5 shrink-0 text-center text-xs tabular-nums text-muted-foreground">{index + 1}</span>
              <TextField className="min-w-0 flex-1" value={sentence} onChange={(event) => setSentences((sentences) => sentences.map((item, at) => (at === index ? event.target.value : item)))} />
              <IconButton label={t('examPaper.question.removeSentence')} onClick={() => setSentences((sentences) => sentences.filter((_, at) => at !== index))}>
                <X className="size-3.5" aria-hidden />
              </IconButton>
            </div>
          ))}
          {question.sentences.length < 12 && (
            <AddLineButton onClick={() => setSentences((sentences) => [...sentences, ''])}>{t('examPaper.question.addSentence')}</AddLineButton>
          )}
        </div>
      )}

      {question.type === 'problem' && <ProblemRows question={question} onChange={onChange} onShowKey={onShowKey} />}

      {PAIRED_TYPES.includes(question.type) && question.type !== 'problem' && (() => {
        const words = PAIR_WORDS[question.type];
        // An operation's result, worked out: filled in where none is typed, and a typed one that differs is shown.
        const checks = question.type === 'operations' ? new Map(operationChecks(question).map((check) => [check.id, check])) : null;
        const calculated = (left: string) => { const calculation = readCalculation(left); return calculation && resultText(calculation, remainder); };
        const canCalculate = question.pairs.some((pair) => checks?.get(pair.id)?.status === 'empty' && calculated(pair.left));
        const calculateResults = () => setPairs((pairs) => pairs.map((pair) => {
          const result = pair.right.trim() ? null : calculated(pair.left);
          return result ? { ...pair, right: result } : pair;
        }));
        return (
          <div data-issue="pairs operations bars result key" className="grid gap-1.5">
            {question.type === 'transform' && (
              <label className="flex w-fit cursor-pointer items-center gap-2 text-xs">
                <Checkbox checked={question.example} onCheckedChange={(checked) => onChange({ example: checked === true })} />
                {t('examPaper.question.exampleFirst')}
              </label>
            )}
            {checks ? (
              <div className="flex min-h-7 items-center gap-0.5">
                <span className="me-auto text-xs font-medium text-muted-foreground">{t(`examPaper.question.${words.title}`)}</span>
                <ToolButton label={t('examPaper.math.calculateHint')} onClick={calculateResults} disabled={!canCalculate}>
                  <Calculator className="size-4" aria-hidden />{t('examPaper.math.calculate')}
                </ToolButton>
              </div>
            ) : <span className="text-xs font-medium text-muted-foreground">{t(`examPaper.question.${words.title}`)}</span>}
            {question.pairs.map((pair, index) => (
              <div key={pair.id} className="flex items-center gap-2">
                <span className="w-5 shrink-0 text-center text-xs tabular-nums text-muted-foreground">
                  {question.type === 'transform' && question.example && index === 0 ? '★' : index + 1}
                </span>
                {/* A matching row's side may be a picture, printed in place of its words or above them. */}
                {question.type === 'matching' && (
                  <ItemPicture picture={pair.leftPicture} canAdd={canAddItemPicture}
                    onPicture={(picture) => setPairs((pairs) => pairs.map((item) => (item.id === pair.id ? withPicture(item, 'leftPicture', picture) : item)), pictureChange(picture))} />
                )}
                {/* A transform's given, or a problem's question, is a sentence more often than a word: it takes twice its answer's room. */}
                <TextField className={cn('min-w-0', question.type === 'operations' || question.type === 'transform' || question.type === 'problem' ? 'flex-2' : 'flex-1')} value={pair.left}
                  dir={question.type === 'operations' ? 'ltr' : undefined}
                  placeholder={t(`examPaper.question.${words.left}`)}
                  onChange={(event) => setPairs((pairs) => pairs.map((item) => (item.id === pair.id ? { ...item, left: event.target.value } : item)))} />
                {/* A transform's given may have its picture, or be a picture alone (« name the picture »). */}
                {question.type === 'transform' && (
                  <ItemPicture picture={pair.leftPicture} canAdd={canAddItemPicture}
                    onPicture={(picture) => setPairs((pairs) => pairs.map((item) => (item.id === pair.id ? withPicture(item, 'leftPicture', picture) : item)), pictureChange(picture))} />
                )}
                <span className="shrink-0 text-muted-foreground" aria-hidden>{words.between}</span>
                <TextField className={cn('min-w-0 flex-1', checks?.get(pair.id)?.status === 'mismatch' && 'border-amber-500 focus-visible:border-amber-500 focus-visible:ring-amber-500/30')} value={pair.right}
                  dir={question.type === 'operations' || question.type === 'chart' ? 'ltr' : undefined}
                  placeholder={t(`examPaper.question.${words.right}`)}
                  onChange={(event) => setPairs((pairs) => pairs.map((item) => (item.id === pair.id ? { ...item, right: event.target.value } : item)))} />
                {question.type === 'matching' && (
                  <ItemPicture picture={pair.rightPicture} canAdd={canAddItemPicture}
                    onPicture={(picture) => setPairs((pairs) => pairs.map((item) => (item.id === pair.id ? withPicture(item, 'rightPicture', picture) : item)), pictureChange(picture))} />
                )}
                <IconButton label={t('examPaper.question.removeRow')} onClick={() => setPairs((pairs) => pairs.filter((item) => item.id !== pair.id))}>
                  <X className="size-3.5" aria-hidden />
                </IconButton>
              </div>
            ))}
            {checks && question.pairs.map((pair, index) => {
              if (checks.get(pair.id)?.status !== 'mismatch') return null;
              const result = calculated(pair.left);
              return (
                <ResultNote key={`result-${pair.id}`} tone="wrong" onAction={result ? () => setPairs((pairs) => pairs.map((item) => (item.id === pair.id ? { ...item, right: result } : item))) : undefined}
                  action={t('examPaper.math.correct')}>
                  {result ? t('examPaper.math.rowWrong', { number: index + 1, result }) : t('examPaper.math.rowWrongPlain', { number: index + 1 })}
                </ResultNote>
              );
            })}
            {question.pairs.length < 20 && (
              <AddLineButton onClick={() => setPairs((pairs) => [...pairs, { id: newPaperId(), left: '', right: '' }])}>{t('examPaper.question.addRow')}</AddLineButton>
            )}
            <p className="text-xs text-muted-foreground">{t(`examPaper.question.${question.type === 'chart' && question.chart === 'draw' ? 'chartDrawHint' : words.hint}`)}</p>
          </div>
        );
      })()}

      {question.type === 'figure' && <div data-issue="shapes key" className="grid"><FigureEditor question={question} onChange={onChange} /></div>}

      {/* An operation's result is its own answer, beside it: only a chart takes one for the whole question. */}
      {question.type === 'chart' && (
        <Field label={t('examPaper.question.expected')}>
          {(id) => <AreaField id={id} value={question.expected} rows={2} onChange={(event) => onChange({ expected: event.target.value })} />}
        </Field>
      )}

      {question.type === 'table' && <div data-issue="table key" className="grid"><TableEditor question={question} onChange={onChange} /></div>}

      {question.type === 'mark' && (
        <div className="grid gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">{t('examPaper.question.markMode')}</span>
          <div className="inline-flex w-fit overflow-hidden rounded-md border" role="radiogroup" aria-label={t('examPaper.question.markMode')}>
            {EXAM_PAPER_MARK_VALUES.map((mode) => {
              const on = (question.mark ?? 'underline') === mode;
              return (
                <button key={mode} type="button" role="radio" aria-checked={on} onClick={() => onChange({ mark: mode })}
                  className={cn('px-3 py-1.5 text-sm', on ? 'bg-primary text-primary-foreground' : 'hover:bg-muted')}>
                  {t(MARK_LABELS[mode])}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">{t('examPaper.question.markHint')}</p>
        </div>
      )}

      {question.type === 'matching' && (
        <div className="grid gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">{t('examPaper.question.markMode')}</span>
          <div className="inline-flex w-fit overflow-hidden rounded-md border" role="radiogroup" aria-label={t('examPaper.question.markMode')}>
            {EXAM_PAPER_MATCH_VALUES.map((mode) => {
              const on = (question.match ?? 'line') === mode;
              return (
                <button key={mode} type="button" role="radio" aria-checked={on} onClick={() => onChange({ match: mode })}
                  className={cn('px-3 py-1.5 text-sm', on ? 'bg-primary text-primary-foreground' : 'hover:bg-muted')}>
                  {t(MATCH_LABELS[mode])}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">{t('examPaper.question.matchHint')}</p>
        </div>
      )}

      {question.type === 'chart' && (
        <div className="grid gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">{t('examPaper.question.chartMode')}</span>
          <div className="inline-flex w-fit overflow-hidden rounded-md border" role="radiogroup" aria-label={t('examPaper.question.chartMode')}>
            {EXAM_PAPER_CHART_VALUES.map((mode) => {
              const on = (question.chart ?? 'read') === mode;
              return (
                <button key={mode} type="button" role="radio" aria-checked={on} onClick={() => onChange({ chart: mode })}
                  className={cn('px-3 py-1.5 text-sm', on ? 'bg-primary text-primary-foreground' : 'hover:bg-muted')}>
                  {t(CHART_LABELS[mode])}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {question.type === 'classify' && <div data-issue="classify" className="grid"><TableEditor question={question} onChange={onChange} /></div>}

      {question.type === 'label' && <div data-issue="image labels" className="grid"><PictureEditor question={question} onChange={onChange} canAddImage={canAddImage} /></div>}

      {/* How many of its answers go on a line: what the paper shows of them, so here with them, not a format of its own. */}
      <PerLineChoice question={question} onChange={(patch) => onChange(patch)} />

      {(question.type === 'short_answer' || question.type === 'writing' || question.type === 'label') && (
        <Field label={question.type === 'writing' ? t('examPaper.question.criteria') : t('examPaper.question.expected')}
          hint={question.type === 'short_answer' && <CalculatedKey question={question} remainder={remainder} onChange={onChange} />}>
          {(id) => <AreaField id={id} value={question.expected} rows={question.type === 'writing' ? 3 : 2} onChange={(event) => onChange({ expected: event.target.value })} />}
        </Field>
      )}
      {/* Dotted lines, or a Seyès ruling as in the pupils' exercise books, for handwriting, copying and dictation. */}
      {/* How many lines and which: their count and their ruling on one row, as one thing set. */}
      {ruled && (
        <div className="grid gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">{t('examPaper.question.ruling')}</span>
          <div className="flex flex-wrap items-center gap-2">
          <NumberField className="w-20" aria-label={t('examPaper.question.lines')} value={question.lines} max={30} onValue={(lines) => onChange({ lines: Math.round(lines) })} />
          {question.lines > 0 && (
          <div className="inline-flex w-fit overflow-hidden rounded-md border" role="radiogroup" aria-label={t('examPaper.question.ruling')}>
            {EXAM_PAPER_RULING_VALUES.map((ruling) => {
              const on = (question.ruling ?? 'dotted') === ruling;
              return (
                <button key={ruling} type="button" role="radio" aria-checked={on} onClick={() => onChange({ ruling: ruling === 'dotted' ? undefined : ruling })}
                  className={cn('px-3 py-1.5 text-sm', on ? 'bg-primary text-primary-foreground' : 'hover:bg-muted')}>
                  {t(`examPaper.question.rulings.${ruling}`)}
                </button>
              );
            })}
          </div>
          )}
          </div>
        </div>
      )}

      {/* A picture the AI import could not copy, to add here; once there, it has its own panel (a click on it on the paper). */}
      {showsPicture && <PictureEditor question={question} onChange={onChange} canAddImage={canAddImage} points={false} />}
    </div>
  );
}

/**
 * A problem as its teacher builds it: its questions and its answer boxes
 * (Opérations beside Réponse) in the order they print, one question then one
 * box or two, then the next. Each question is typed here or on the paper; its
 * answer and the solution on the paper, the answer key shown.
 */
function ProblemRows({ question, onChange, onShowKey }: Pick<Props, 'question' | 'onChange'> & { onShowKey?: () => void }) {
  const { t } = usePartTranslation();
  // A problem saved before boxes were rows: a box under each of its questions, as it printed, now rows of their own.
  const rows = problemPairs(question);
  const set = (next: ExamPaperPair[], options?: QuestionChangeOptions) => onChange((current) => ({ ...current, pairs: next }), options);
  // Each question's number among the questions alone.
  const numbers = rows.map((_, at) => rows.slice(0, at + 1).filter((row) => !row.box).length);
  return (
    <div className="grid gap-1.5">
      <span className="text-xs font-medium text-muted-foreground">{t('examPaper.question.problemRows')}</span>
      {rows.map((row) => {
        const remove = (
          <IconButton label={t('examPaper.question.removeRow')} onClick={() => set(rows.filter((item) => item.id !== row.id), { undoable: true })}>
            <X className="size-3.5" aria-hidden />
          </IconButton>
        );
        if (row.box) {
          return (
            <div key={row.id} className="flex items-center gap-2">
              <span className="w-5 shrink-0" />
              <div className="flex h-9 min-w-0 flex-1 overflow-hidden rounded-md border border-dashed text-xs text-muted-foreground">
                <span className="flex flex-1 items-center justify-center border-e border-dashed">{t('examPaper.question.problemBoxWorking')}</span>
                <span className="flex flex-1 items-center justify-center">{t('examPaper.question.problemBoxAnswer')}</span>
              </div>
              {/* Its height, on it: each box as tall as its working needs. */}
              <SimpleTooltip content={t('examPaper.question.boxLines')}>
                <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                  <NumberField className="h-9 w-16" aria-label={t('examPaper.question.boxLines')} value={row.lines ?? question.lines} min={1} max={EXAM_PAPER_LIMITS.lines}
                    onValue={(value) => set(rows.map((item) => (item.id === row.id ? { ...item, lines: Math.min(EXAM_PAPER_LIMITS.lines, Math.max(1, Math.round(value))) } : item)))} />
                  {t('examPaper.question.boxLinesShort')}
                </span>
              </SimpleTooltip>
              {remove}
            </div>
          );
        }
        return (
          <div key={row.id} className="flex items-center gap-2">
            <span className="w-5 shrink-0 text-center text-xs tabular-nums text-muted-foreground">{numbers[rows.indexOf(row)]}</span>
            <TextField className="min-w-0 flex-1" value={row.left} placeholder={t('examPaper.question.problemQuestion')}
              onChange={(event) => set(rows.map((item) => (item.id === row.id ? { ...item, left: event.target.value } : item)))} />
            {remove}
          </div>
        );
      })}
      {rows.length < EXAM_PAPER_LIMITS.pairs && (
        <div className="grid grid-cols-2 gap-2">
          <AddLineButton onClick={() => set([...rows, { id: newPaperId(), left: '', right: '' }], { undoable: true })}>{t('examPaper.question.problemAddQuestion')}</AddLineButton>
          <AddLineButton onClick={() => set([...rows, problemBox()], { undoable: true })}>{t('examPaper.question.problemAddBox')}</AddLineButton>
        </div>
      )}
      <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
        {t('examPaper.question.problemKeyHint')}
        {onShowKey && <button type="button" onClick={onShowKey} className="font-semibold text-primary hover:underline">{t('examPaper.question.showKey')}</button>}
      </p>
    </div>
  );
}

/** Where a question's picture and shape print, before or after its answer: in their own panels, as one setting of the two. */
export function MediaPlaceChoice({ question, onChange }: Pick<Props, 'question' | 'onChange'>) {
  const { t } = usePartTranslation();
  return (
    <div className="grid gap-1.5">
      <span className="text-xs font-medium text-muted-foreground">{t('examPaper.question.mediaPlace')}</span>
      <div className="inline-flex w-fit overflow-hidden rounded-md border" role="radiogroup" aria-label={t('examPaper.question.mediaPlace')}>
        {EXAM_PAPER_MEDIA_PLACE_VALUES.map((place) => {
          const on = (question.mediaPlace ?? 'before') === place && pictureUnder(question) === null;
          return (
            <button key={place} type="button" role="radio" aria-checked={on} onClick={() => onChange({ mediaPlace: place === 'before' ? undefined : place, pictureLine: undefined })}
              className={cn('px-3 py-1.5 text-sm', on ? 'bg-primary text-primary-foreground' : 'hover:bg-muted')}>
              {t(`examPaper.question.mediaPlaces.${place}`)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** A line under a result: what was calculated, a typed one that differs, or one that agrees; with the button that acts on it. */
function ResultNote({ tone, children, action, onAction }: { tone: 'calculated' | 'wrong' | 'right'; children: ReactNode; action?: string; onAction?: () => void }) {
  const Icon = tone === 'wrong' ? AlertTriangle : tone === 'right' ? CircleCheck : Calculator;
  return (
    <p className={cn('flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs',
      tone === 'wrong' ? 'text-amber-700 dark:text-amber-300' : tone === 'right' ? 'text-green-700 dark:text-green-400' : 'text-muted-foreground')}>
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span dir="auto">{children}</span>
      {action && onAction && <button type="button" onClick={onAction} className="font-semibold text-primary hover:underline">{action}</button>}
    </p>
  );
}

/**
 * Under a short answer's key, what the calculations its text asks for give
 * (« (1 – 3/4) : (2/3 + 5/6) = »): put in the key while it is empty, or set
 * against the result it gives, which it corrects keeping the working.
 */
function CalculatedKey({ question, remainder, onChange }: Pick<Props, 'question' | 'onChange'> & { remainder: string }) {
  const { t } = usePartTranslation();
  const calculations = promptCalculations(question.prompt);
  if (!calculations.length) return null;
  const texts = calculations.map((calculation) => resultText(calculation, remainder));
  const results = texts.every((text): text is string => text !== null) ? texts : null;
  const status = keyStatus(calculations, question.expected);
  if (status === 'match') return <ResultNote tone="right">{t('examPaper.math.keyRight')}</ResultNote>;
  if (status === 'mismatch') {
    return (
      <ResultNote tone="wrong" action={t('examPaper.math.correct')} onAction={results ? () => onChange({ expected: correctedKey(question.expected, results) }) : undefined}>
        {results ? t('examPaper.math.keyWrong', { result: results.join(' ; ') }) : t('examPaper.math.keyWrongPlain')}
      </ResultNote>
    );
  }
  if (!results) return null;
  return (
    <ResultNote tone="calculated" action={t('examPaper.math.putInKey')} onAction={status === 'empty' ? () => onChange({ expected: results.join(' ; ') }) : undefined}>
      {t('examPaper.math.calculated', { result: results.join(' ; ') })}
    </ResultNote>
  );
}

export const MARK_LABELS = { underline: 'examPaper.question.markUnderline', circle: 'examPaper.question.markCircle' } as const;
export const MATCH_LABELS = { line: 'examPaper.question.matchLine', color: 'examPaper.question.matchColor' } as const;
export const CHART_LABELS = { read: 'examPaper.question.chartRead', draw: 'examPaper.question.chartDraw' } as const;

/**
 * The question's points in its header, changed without opening it: a click
 * turns the label into a number field. The label takes its direction from its
 * own words, so « 1 p » never reads « p 1 » in a right-to-left page.
 */
/** A question's points, a click to change them. `compact`: in the narrow tools beside the paper. */
export function PointsBadge({ points, ungraded, onPoints, compact = false, className }: Pick<ExamPaperQuestion, 'points' | 'ungraded'> & {
  /** Told once the mark is kept, by Enter or by leaving it; Escape leaves it as it was. */
  onPoints: (mark: Pick<ExamPaperQuestion, 'points' | 'ungraded'>) => void; compact?: boolean; className?: string;
}) {
  const { t } = usePartTranslation();
  // What is typed stays here until it is kept.
  const [draft, setDraft] = useState<string | null>(null);
  if (draft !== null) {
    const now = pointsMissing({ points, ungraded }) ? null : points;
    const read = readMark(draft, { max: EXAM_PAPER_LIMITS.points, zero: true, required: false });
    const keep = () => { if ('value' in read && read.value !== now) onPoints(markOf(read.value)); setDraft(null); };
    return (
      <Input autoFocus type="text" inputMode="decimal" autoComplete="off" dir="ltr" aria-label={t('examPaper.question.points')} value={draft} aria-invalid={'refused' in read || undefined}
        onChange={(event) => setDraft(event.target.value)} onFocus={(event) => event.currentTarget.select()}
        onClick={(event) => event.stopPropagation()}
        onBlur={keep}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Enter') { event.preventDefault(); if ('value' in read) keep(); }
          else if (event.key === 'Escape') { event.preventDefault(); setDraft(null); }
          else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault();
            const from = 'value' in read ? read.value ?? 0 : points;
            setDraft(String(Math.min(EXAM_PAPER_LIMITS.points, Math.max(0, from + (event.key === 'ArrowUp' ? 0.5 : -0.5)))));
          }
        }}
        className={cn('h-7 min-w-0 shrink-0 text-center text-xs tabular-nums', compact ? 'w-12 px-1' : 'w-14 px-1.5')} />
    );
  }
  return (
    <SimpleTooltip content={t('examPaper.question.editPoints')}>
      <button type="button" dir="auto" onClick={(event) => { event.stopPropagation(); setDraft(pointsMissing({ points, ungraded }) ? '' : String(points)); }}
        className={cn('shrink-0 rounded-md border border-transparent py-0.5 font-medium tabular-nums text-muted-foreground hover:border-input hover:bg-background hover:text-foreground', compact ? 'px-0.5 text-[11px]' : 'px-1.5 text-xs', className)}>
        {t('examPaper.pointsShort', { count: points })}
      </button>
    </SimpleTooltip>
  );
}

/** One question of a part: a line that opens into its form. */
export function QuestionRow({ question, number, open, issues, focusPrompt, onToggle, onChange, onDuplicate, onDelete, handle, overlay, canAddImage, canAddItemPicture, mathPaper, language }: Props) {
  const { t } = usePartTranslation();
  const incomplete = issues.length > 0;
  const missing = issues.map((issue) => t(`examPaper.issues.${issue}`)).join(' · ');
  const preview = question.prompt.split('\n')[0].trim();

  return (
    <div className={cn(
      // A closed question is a line of the part's list, unframed: only the open one is framed, so the part's card is the one box around them.
      'min-w-0 rounded-lg border border-transparent transition-[background-color,box-shadow]',
      !open && !overlay && 'hover:bg-muted/60',
      open && 'border-primary bg-card shadow-[0_0_0_3px_color-mix(in_oklab,var(--primary)_14%,transparent)] max-sm:shadow-none',
      overlay && 'rotate-[1.5deg] border-border bg-card shadow-xl',
    )}>
      <div role="button" tabIndex={0} aria-expanded={open}
        onClick={onToggle}
        onKeyDown={(event) => { if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); onToggle(); } }}
        className="flex min-h-10 cursor-pointer items-center gap-1.5 px-1.5 py-1 outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
        <SimpleTooltip content={t('examPaper.actions.drag')}>
          <button type="button" ref={handle?.ref} {...handle?.attributes} {...(handle?.listeners ?? {})}
            aria-label={t('examPaper.actions.drag')} onClick={(event) => event.stopPropagation()}
            className="flex size-7 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-muted active:cursor-grabbing">
            <GripVertical className="size-4" aria-hidden />
          </button>
        </SimpleTooltip>
        <SimpleTooltip content={incomplete ? missing : t('examPaper.question.complete')}>
          <span className={cn(
            'flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums',
            incomplete ? 'bg-amber-500 text-white' : open ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground',
          )}>{number}</span>
        </SimpleTooltip>
        <span className="shrink-0 rounded bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
          {t(`examPaper.typeShort.${question.type}`)}
        </span>
        {question.review !== undefined && (
          <SimpleTooltip content={t(`examPaper.review.reasons.${question.review}`)}>
            <span className="flex shrink-0 items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-900/50 dark:text-amber-200">
              <Sparkles className="size-3" aria-hidden />{t('examPaper.review.badge')}
            </span>
          </SimpleTooltip>
        )}
        <span dir="auto" className={cn('min-w-0 flex-1 truncate text-sm', !preview && 'italic text-muted-foreground')}>
          {preview || t('examPaper.question.noPrompt')}
        </span>
        <PointsBadge points={question.points} ungraded={question.ungraded} onPoints={(mark) => onChange(mark, { undoable: true })} />
        <IconButton label={t('examPaper.actions.duplicate')} onClick={onDuplicate}><Copy className="size-3.5" aria-hidden /></IconButton>
        <IconButton label={t('examPaper.actions.deleteQuestion')} onClick={onDelete} className="hover:text-destructive"><Trash2 className="size-3.5" aria-hidden /></IconButton>
      </div>
      {open && !overlay && <QuestionEditor question={question} onChange={onChange} focusPrompt={focusPrompt} canAddImage={canAddImage} canAddItemPicture={canAddItemPicture} mathPaper={mathPaper} language={language} />}
    </div>
  );
}
