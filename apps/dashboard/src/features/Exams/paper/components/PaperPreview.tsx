'use client';

import { forwardRef, Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { correctChoicesOf, EXAM_PAPER_LIMITS, FREE_LINES, hasStyles, lookPieces, questionRuns, styledPieces, type WritingRun, type ExamPaper, type ExamPaperHeader, type FreeBlock, type FreeLinesBlock, type StyledPiece, type ExamPaperPair, type ExamPaperQuestion, type ExamPaperRuling } from '@sms/contracts';
import {
  blankAnswers, blankMarks, blankRoom, blankRooms, BOX_BLANK, cellPieces, choiceShown, classifyBankCells, classifyColumns, countBlanks, emptyPaper, headingLanguage, isBlankCell, isBoxAnswer, joinedToBlanks, formatPoints, languageDirection, markPieces, matchRowShown, newPaperId, ORDER_LETTERS, rowShown, partLanguage, partScore,
  problemBox, problemFlows, problemLettered, problemRows, questionCount, showsPoints, printOrder, splitBlanks,
  isSubQuestion, isUntitledHead, labelDirection, languageInPart, questionLetters, questionNumbers, shownPoints, subQuestionsOf,
} from '../config/examPaperModel';
import { PAPER_CSS } from '../config/paperDocument';
import { writingFontFaces } from '../config/writingFonts';
import { DRAG_CSS, dragBlock, keepFocusUntilClick, LinesGrip, MoveGrip, SHEET_GRIP_CSS, type BlockMover } from './blockDrag';
import { FreeTable } from './FreeTable';
import { FreeImage } from './FreeImage';
import { wrapsText } from '../config/freeImage';
import { exerciseHeading, headThemselves, namedNumber, partNumeral } from '../config/exerciseNames';
import type { LinesEditor } from './FreeLines';
import { FreeWriting } from './FreeWriting';
import { keepWritingUntilClick, writeWhereClicked } from './clickToWrite';
import { listStarts, writingAt } from '../config/paperFreeText';
import { numbersShown, pageNumberText, pageRoom, pageSetup, printedImage, PX_MM, sheetStyle } from '../config/paperPage';
import { pictureUnder } from '../config/pictureLine';
import { BESIDE_DOTS, linesUnder, printsBeside } from '../config/linesBeside';
import { BLOCK, measureWriting, writingPages, paginate, readKey, samePages, type MeasuredBlock, type RowRange, type RowSpan } from '../config/paperPages';
import { PAPER_LABELS, type PaperLabels } from '../config/paperLabels';
import { isMathLine, LONG_DOTS } from '../config/paperMath';
import { UNMARKED } from '../config/questionHead';
import {
  addChoice, addPair, addProblemRow, addSentence, printedSentences, promptSource, promptStyles, bankSeed, matchSeed, moveChoice, moveSentence, moveTableRow, removeChoice, removePair, removeSentence, stylesAt, together,
  withCell, withChoice, withCorrectChoice, withPair, withPrompt, withSentence, withStyleToggled, withTruth,
} from '../config/paperEdits';
import { textStylesAt } from '../config/paperBold';
import { WRITING_FONTS } from '../config/writingFonts';
import { paragraphBoxOf } from '../config/writingLayout';
import { writtenFont } from '../config/writtenFont';
import { Chart, Figure, MathText, Operations, ShapeFigure } from './PaperMath';
import { EDITABLE_CSS, EditableText, fieldKey, FigureOnPaper, OpenedText, PaperEditing, pickTableCell, QuestionFields, TableOnPaper, usePaperEdit, useTableCell, type FieldRow, type FieldStyling, type PaperEdit } from './PaperEditing';
import { ChartOnPaper, MATH_ON_PAPER_CSS, OperationsOnPaper } from './MathOnPaper';
import { EmptyPicture, MediaPicture, PICTURE_ON_PAPER_CSS, PictureAmong, pictureClass, PictureTools, PointsOnPaper } from './PictureOnPaper';
import { SizedPicture } from './SizedPicture';
import { moveMatched, movePairRow, movePrinted } from './rowMoves';
import { AskedBox, ChoiceBox, ExpectedLine, ExpectedTool, ExpectedOnLines, MixedNote, Hint, ON_PAPER_CSS, PaperTools, RemoveRow, TickBox } from './OnPaperTools';
import { PartLanguage } from './partLanguage';
import { inLook, QuestionWords, useLook, Words } from './Words';

/** A piece of the reading text in its styles: a plain `<b>`, `<i>` or `<u>` sets no direction of its own, so a run beside a comma or a year reads in the text's order. */
function inStyles(piece: StyledPiece, shown: ReactNode, key: number) {
  let styled = shown;
  if (piece.underline) styled = <u>{styled}</u>;
  if (piece.italic) styled = <i>{styled}</i>;
  if (piece.bold) styled = <b>{styled}</b>;
  return <Fragment key={key}>{styled}</Fragment>;
}

/** The reading text with its bold, italic and underlined words. A text without any prints as a single string, as before. */
function ReadingText({ text }: { text: ExamPaper['text'] }) {
  if (!hasStyles(text)) return <>{text.body}</>;
  return <>{styledPieces(text.body, text).map((piece, index) => inStyles(piece, piece.text, index))}</>;
}

/**
 * Every fifth line of the reading text numbered in its margin: numbers in
 * blocks five lines high, so they fall on the lines whatever the text's
 * wrapping, with no measuring. More than a page of text could hold; what the
 * text does not reach is cut off.
 */
/** A question's words, bold, italic or underlined from the paper. */
const promptStyling = (question: ExamPaperQuestion): FieldStyling => ({
  runs: promptStyles(question),
  at: (typed, start, end) => stylesAt(question, typed, start, end),
  toggle: (edit, typed, style, start, end) => edit.question(question.id, withStyleToggled(typed, style, start, end)),
});

/** The reading text's words, the same. */
const textStyling = (text: ExamPaper['text']): FieldStyling => ({
  runs: { bold: text.bold, italic: text.italic, underline: text.underline },
  at: (body, start, end) => textStylesAt(text, body, start, end),
  toggle: (edit, body, style, start, end) => edit.textStyle(body, style, start, end),
});

const LINE_NUMBERS = Array.from({ length: 40 }, (_, index) => (index + 1) * 5);

/**
 * A piece of a question's words in their looks:
 * `from` is where the piece starts in the prompt. `joinStart` and `joinEnd`
 * say a blank stands just before or after it, inside an Arabic word.
 */
function Styled({ text, from, styles, joinStart = false, joinEnd = false }: {
  text: string; from: number; styles: readonly WritingRun[]; joinStart?: boolean; joinEnd?: boolean;
}) {
  const pieces = lookPieces(text, from, styles);
  if (!pieces.some((piece) => piece.style)) return <MathText text={joinedToBlanks(text, joinStart, joinEnd)} />;
  return pieces.map((piece, index) => inLook(piece.style,
    <MathText text={joinedToBlanks(piece.text, joinStart && index === 0, joinEnd && index === pieces.length - 1)} />, index));
}

/** Where each piece starts in the prompt: the pieces of a line starting at `from`, with `between[i]` the length of what separates piece i from the next. */
function pieceStarts(pieces: readonly string[], from: number, between: (index: number) => number) {
  const starts: number[] = [];
  let at = from;
  pieces.forEach((piece, index) => { starts.push(at); at += piece.length + between(index); });
  return starts;
}

type Props = {
  paper: ExamPaper;
  numbers: Map<string, number>;
  activeQuestionId: string | null;
  /** The answer key: ticked boxes, expected answers and the order, in green. */
  showKey: boolean;
  logo?: string | null;
  /** The Ministry of Education's emblem, as an absolute address the print frame can reach. */
  ministry?: string | null;
  /** Shown on a paper with nothing on it yet, in the editor's language. */
  emptyText: string;
  onSelectQuestion?: (questionId: string) => void;
  /** A click on the paper's header: the exam's details it prints, to change them. */
  onSelectHeader?: () => void;
  /** A click on the reading text: its panel, its settings and its removal (where the screen has room for it). */
  onSelectText?: () => void;
  /** A click on a question's picture or shape: its own panel, apart from the question's form. */
  onSelectMedia?: (questionId: string, kind: 'image' | 'shape') => void;
  /** A writer's changes typed on the paper itself; absent, the paper is read only. */
  edit?: PaperEdit;
  /** What the screen shows where a writer is to type what is not there yet: a reading text added empty, a new part's title. */
  placeholders?: { text: string; part: string };
  /** The questions left to check, marked in the margin on screen: to correct, or their answer key incomplete. */
  flags?: ReadonlyMap<string, 'fix' | 'key'>;
  /** Told how many sheets the paper takes. */
  onPageCount?: (count: number) => void;
  /** Each page's blocks, as `readKey` reads them, once the paper is measured: where the Plan's headings are. */
  onPages?: (pages: string[][]) => void;
  style?: CSSProperties;
};

/** `editing`: the screen of the one who writes, where what the key lacks shows a line to type it on (never printed). */
type Context = {
  labels: PaperLabels; showKey: boolean; language: ExamPaper['language']; classTest: boolean; editing?: boolean;
  /** The question is open on the writer's screen: a figure is drawn on the paper there (FigureOnPaper). */
  open?: boolean;
  /** The question is open, in the measured flow as on the sheets: what it shows to type in takes its room in both. */
  chosen?: boolean;
  /** On najm-editor's sheet: its boxes are ticked where they print. */
  sheet?: boolean;
  /**
   * Chosen on najm-editor's sheet, in its measured flow too: its rows still
   * empty show to be typed, and what adds a row; its answers only with the
   * answer key (`showKey`). No form is open beside the paper there.
   */
  tools?: boolean;
};

/** A row added to the question after what was typed in the one before, open to type in: one change. */
const openRow = (edit: PaperEdit, questionId: string, at: string, change: Parameters<PaperEdit['question']>[1]) => {
  edit.question(questionId, change);
  edit.open?.(fieldKey(questionId, at), 'all');
};
/** A statement, a matching or a transform row: Enter on its last side adds one after it. */
const pairRow = (question: ExamPaperQuestion, pairId: string, side: 'left' | 'right', last: 'left' | 'right'): FieldRow => ({
  add: (edit, typed) => {
    const typedIn = withPair(pairId, side, typed);
    if (side !== last) { openRow(edit, question.id, `pair:${pairId}:right`, typedIn); return; }
    if (question.pairs.length >= EXAM_PAPER_LIMITS.pairs) { edit.question(question.id, typedIn); return; }
    const id = newPaperId();
    openRow(edit, question.id, `pair:${id}:left`, together(typedIn, addPair(id, pairId)));
  },
  remove: side === 'left' ? (edit) => edit.question(question.id, removePair(pairId)) : undefined,
  move: movePairRow(question, pairId, (typed) => withPair(pairId, side, typed)),
});
const addRow = (question: ExamPaperQuestion) => (edit: PaperEdit) => { const id = newPaperId(); openRow(edit, question.id, `pair:${id}:left`, addPair(id)); };

/** What the key prints of a question's answer, nothing where there is none. */
const expectedWords = (question: ExamPaperQuestion) => (question.expected.trim() ? <OpenedText at="expected" value={question.expected}><Words at="expected" text={question.expected} /></OpenedText> : undefined);

/** What the first of a question's lines holds with the answer key: its answer, to type while it is chosen. */
const onLines = (question: ExamPaperQuestion, showKey: boolean, tools: unknown) => (!showKey ? undefined : tools ? <ExpectedOnLines questionId={question.id} value={question.expected} /> : expectedWords(question));

const DOTS = '……';

/** The rows of a question this page shows: all of them, unless it continues across pages (paperPages). */
const ALL_ROWS: RowRange = { from: 0, to: null };
const inRange = (index: number, range: RowRange) => index >= range.from && (range.to === null || index < range.to);
/** A question's range as seen by its rows after the first `count`: a second list of rows goes on counting from there. */
const after = (range: RowRange, count: number): RowRange => ({ from: Math.max(0, range.from - count), to: range.to === null ? null : range.to - count });

/** A Seyès ruling's fine-line step, in mm: four to a writing line, 8 mm, or 12 mm for the youngest pupils. */
const SEYES_STEP = { seyes: 2, seyes_large: 3 } as const;
/** Squares drawn across a line: more than an A4 page's width takes, the rest cut off by the line's own width. */
const SEYES_SQUARES = 36;
/** Half a heavy line's width, in mm: the lines at a row's edges are drawn this far in, so the row does not cut them. */
const SEYES_EDGE = 0.125;

/**
 * One writing line of a Seyès ruling: the heavy line it is written on at its
 * foot (and at its head when it opens the block on its page), three fine lines
 * above, the squares, and the red margin two squares in from the start. The
 * paper's CSS mirrors it in a right-to-left question, the margin then on the right.
 */
function SeyesRow({ step, top }: { step: number; top: boolean }) {
  const height = step * 4;
  const mm = (value: number) => `${value}mm`;
  return (
    // Snapped to whole pixels: on screen, at any zoom, a hairline never fades between two.
    <svg className="srow-lines" width="100%" height={mm(height)} shapeRendering="crispEdges" aria-hidden>
      {Array.from({ length: SEYES_SQUARES }, (_, k) => <line key={`v${k}`} className="sv" x1={mm(k * height)} x2={mm(k * height)} y1="0" y2={mm(height)} />)}
      {[1, 2, 3].map((k) => <line key={`f${k}`} className="sf" x1="0" x2="100%" y1={mm(k * step)} y2={mm(k * step)} />)}
      {top && <line className="sh" x1="0" x2="100%" y1={mm(SEYES_EDGE)} y2={mm(SEYES_EDGE)} />}
      <line className="sh" x1="0" x2="100%" y1={mm(height - SEYES_EDGE)} y2={mm(height - SEYES_EDGE)} />
      <line className="sm" x1={mm(2 * height)} x2={mm(2 * height)} y1="0" y2={mm(height)} />
    </svg>
  );
}

/**
 * The lines to answer on, each a row the pages may break between: dotted, or
 * ruled as a Seyès exercise book is (`ruling`), the answer key's words on the first.
 */
function Lines({ count, first, range = ALL_ROWS, ruling }: { count: number; first?: ReactNode; range?: RowRange; ruling?: ExamPaperRuling }) {
  if (count <= 0) return null;
  if (ruling === 'seyes' || ruling === 'seyes_large') {
    const rows = Array.from({ length: count }, (_, index) => index).filter((index) => inRange(index, range));
    return (
      <div className={ruling === 'seyes_large' ? 'seyes large' : 'seyes'}>
        {rows.map((index, at) => (
          <div key={index} className="srow" data-row>
            <SeyesRow step={SEYES_STEP[ruling]} top={at === 0} />
            {index === 0 && first && <span className="srow-text" dir="auto">{first}</span>}
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="lines">
      {Array.from({ length: count }, (_, index) => index).filter((index) => inRange(index, range))
        .map((index) => <div key={index} className="line" dir="auto" data-row>{index === 0 ? first : null}</div>)}
    </div>
  );
}

/** A question's lines to answer on. Open on the writer's screen, their lower edge is dragged for more or fewer. */
function AnswerLines({ question, context, first, range }: { question: ExamPaperQuestion; context: Context; first?: ReactNode; range: RowRange }) {
  const edit = usePaperEdit();
  const count = linesUnder(question, context.showKey);
  const beside = question.lines - count;
  const lines = <Lines count={count} first={first} range={range} ruling={question.ruling} />;
  if (!context.open || !edit || count <= 0 || range.to !== null) return lines;
  return (
    <div data-lines="">
      {lines}
      <LinesGrip count={count} min={1} max={EXAM_PAPER_LIMITS.lines - beside} label={edit.writing?.lines?.resizeLabel ?? ''}
        onCount={(under, drag) => edit.question(question.id, (current) => ({ ...current, lines: under + beside }), drag)} />
    </div>
  );
}

/** An answer area's line height, in mm, as a question's dotted lines: an empty box is as tall as its lines would be. */
const ANSWER_LINE_MM = 7.5;

/**
 * Room to answer under an instruction, as it prints: lines, a Seyès ruling or
 * an empty box. On screen it is dragged to another place with the mouse, and chosen by a click:
 * its tools are then over the paper, its lower edge the handle for more lines.
 */
function FreeAnswer({ block, range, edit, mover, alone }: { block: FreeLinesBlock; range: RowRange; edit?: LinesEditor; mover?: BlockMover; alone?: boolean }) {
  const frame = useRef<HTMLDivElement>(null);
  const selected = edit?.active === block.id;
  const first = range.from === 0;
  useLayoutEffect(() => {
    if (selected && first && frame.current && document.activeElement !== frame.current) {
      frame.current.focus({ preventScroll: true });
      frame.current.scrollIntoView({ block: 'nearest' });
    }
  }, [selected, first, block.partId, block.beforeQuestionId]);
  return (
    <div ref={frame} className="free-lines" data-lines={edit ? '' : undefined} data-block={alone ? undefined : BLOCK.lines(block.id)} data-selected={selected ? '' : undefined} data-keep={block.keep ? '' : undefined}
      tabIndex={edit ? 0 : undefined} role={edit ? 'button' : undefined} aria-pressed={edit ? selected : undefined}
      aria-label={edit ? `${edit.label} · ${block.count}` : undefined}
      onPointerDown={mover ? (event) => { if (event.pointerType === 'mouse') dragBlock(event, block.id, mover); } : undefined}
      onMouseDown={edit ? keepFocusUntilClick : undefined}
      onClick={edit ? (event) => { event.stopPropagation(); if (!selected) edit.choose(block.id); } : undefined}
      onKeyDown={edit ? (event) => {
        const act = (command: Parameters<LinesEditor['action']>[1]) => { event.preventDefault(); event.stopPropagation(); edit.action(block.id, command); };
        const key = event.key;
        if (key === 'Delete' || key === 'Backspace') act('remove');
        else if (key === 'Escape' || key === 'Enter') act('exit');
        else if (event.altKey && key === 'ArrowUp') act('up');
        else if (event.altKey && key === 'ArrowDown') act('down');
        else if (key === '+' || key === '=') act('more');
        else if (key === '-') act('fewer');
      } : undefined}>
      {block.ruling === 'box'
        ? <div className="free-box" style={{ height: `${block.count * ANSWER_LINE_MM}mm` }} />
        : <Lines count={block.count} ruling={block.ruling} range={range} />}
      {selected && first && mover && <MoveGrip id={block.id} mover={mover} />}
      {edit && selected && range.to === null && (
        <LinesGrip count={block.count} min={FREE_LINES.min} max={FREE_LINES.max} label={edit.resizeLabel} onCount={(count, drag) => edit.count(block.id, count, drag)} />
      )}
    </div>
  );
}

function Box({ ticked }: { ticked: boolean }) {
  return <span className={ticked ? 'box ok' : 'box'}>{ticked ? '✓' : ''}</span>;
}

/**
 * The question's words, line by line: blanks drawn where a fill-in question
 * has them, fractions stacked, a calculation printed left to right, and
 * `after` (its points) right at the end of the first line, the instruction,
 * as the school's papers write them: "أضع وأنجز ما يلي: (7 ن)". `untitled`:
 * what stands for the words of a head that has none (isUntitledHead).
 */
function Prompt({ question, after, showKey = false, untitled, picture }: { question: ExamPaperQuestion; after?: ReactNode; showKey?: boolean; untitled?: ReactNode; /** Its picture, under the line `pictureUnder` says. */ picture?: ReactNode }) {
  const lines = question.prompt.split('\n');
  const beside = printsBeside(question, showKey);
  const lineStarts = pieceStarts(lines, 0, () => 1);
  const styles = questionRuns(question, 'prompt');
  // The answer key writes each blank's answer in it: a line's first blank is numbered after the lines above.
  const answers = showKey && question.type === 'fill_blank' ? blankAnswers(question) : [];
  const firstBlank = lines.map((_, index) => lines.slice(0, index).reduce((sum, line) => sum + countBlanks(line), 0));
  if (!question.prompt.trim() && untitled !== undefined) return <span className="pl">{untitled}{after}</span>;
  // A question not written yet prints dots after its number, not a lone number that reads as a stray mark.
  if (!question.prompt.trim()) return <span className="pl">{LONG_DOTS}{after}</span>;
  const printed = lines.map((line, index) => {
    const pieces = question.type === 'fill_blank' ? splitBlanks(line) : [line];
    const rooms = question.type === 'fill_blank' ? blankRooms(line) : [];
    const marks = question.type === 'fill_blank' ? blankMarks(line) : [];
    const boxes = marks.map((mark) => mark === BOX_BLANK);
    const starts = pieceStarts(pieces, lineStarts[index], (at) => marks[at]?.length ?? 0);
    const math = isMathLine(line);
    // A calculation stands centred and bold on its own; in a fill-in question it stays in line with the other items.
    const mathClass = index === 0 ? 'pl math-line lead' : question.type === 'fill_blank' ? 'pl math-line flat' : 'pl math-line';
    const content = (
      <>
        {question.type === 'mark' && <MarkedLine line={line} from={lineStarts[index]} styles={styles} mark={question.mark} showKey={showKey} />}
        {question.type !== 'mark' && pieces.map((piece, at) => (
          <Fragment key={at}>
            <Styled text={piece} from={starts[at]} styles={styles} joinStart={at > 0} joinEnd={at < pieces.length - 1} />
            {at < pieces.length - 1 && (answers[firstBlank[index] + at]?.trim()
              ? <span className={boxes[at] ? 'blank box filled' : 'blank filled'} dir="auto" style={roomStyle(rooms[at])}>{answers[firstBlank[index] + at].trim()}</span>
              : <span className={boxes[at] ? 'blank box' : 'blank'} style={roomStyle(rooms[at])} />)}
          </Fragment>
        ))}
        {/* An empty line keeps its height. */}
        {!line && ' '}
        {index === 0 && after}
        {beside && index === lines.length - 1 && <span className="beside-dots" aria-hidden="true">{BESIDE_DOTS}</span>}
      </>
    );
    const lineClass = math ? mathClass : beside && index === lines.length - 1 ? 'pl beside' : 'pl';
    const picture = question.linePictures?.[index];
    if (!picture) return <span key={index} className={lineClass} dir={math ? 'ltr' : undefined}>{content}</span>;
    // A plain image: the print frame copies the paper's markup, which next/image would not survive.
    // eslint-disable-next-line @next/next/no-img-element
    const image = <img className="line-pic" src={picture} alt="" />;
    // The instruction's picture floats at its end, first so it stands on the instruction's line, the lines under it beside it.
    if (index === 0) return <span key={index} className={`${lineClass} has-pic first`} dir={math ? 'ltr' : undefined}>{image}{content}</span>;
    // A sentence with its picture at the end of the line, as a Word paper sets one after each sentence.
    return (
      <span key={index} className={`${lineClass} has-pic`} dir={math ? 'ltr' : undefined}>
        <span className="pl-text">{content}</span>
        {image}
      </span>
    );
  });
  const under = picture ? pictureUnder(question) : null;
  // Its items several to a line: the lines under the instruction, which keeps a line of its own.
  if (question.perLine && (question.type === 'fill_blank' || question.type === 'mark') && printed.length > 1) {
    const items = (from: number, to?: number) => (from < (to ?? printed.length) ? <span {...perLineProps('pl-items', question.perLine)}>{printed.slice(from, to)}</span> : null);
    return <>{printed[0]}{under === null ? items(1) : <>{items(1, under + 1)}{picture}{items(under + 1)}</>}</>;
  }
  return <>{under === null ? printed : <>{printed.slice(0, under + 1)}{picture}{printed.slice(under + 1)}</>}</>;
}

/**
 * A line of a « mark » question: each word typed between braces prints plain
 * for the pupil to mark, and on the answer key underlined or circled in green.
 */
function MarkedLine({ line, from, styles, mark = 'underline', showKey }: {
  line: string; from: number; styles: readonly WritingRun[]; mark?: ExamPaperQuestion['mark']; showKey: boolean;
}) {
  const pieces = markPieces(line);
  // A marked word stands one character (its opening brace) after where its piece starts, and two (both braces) before the next.
  const starts = pieceStarts(pieces, from, (at) => (at % 2 === 1 ? 2 : 0)).map((start, at) => (at % 2 === 1 ? start + 1 : start));
  return pieces.map((piece, at) => (at % 2 === 0
    ? <Styled key={at} text={piece} from={starts[at]} styles={styles} />
    : <span key={at} className={showKey && piece.trim() ? `marked ${mark === 'circle' ? 'circle' : 'under'}` : undefined}><Styled text={piece} from={starts[at]} styles={styles} /></span>));
}

/**
 * Words to sort: every word in a bank, mixed, then the columns under their
 * names, with a row to write in for each word the longest column takes. The
 * answer key writes each word in its column.
 */
function Classify({ question, showKey, range = ALL_ROWS, open = false, chosen = false, asked = false }: {
  question: ExamPaperQuestion; showKey: boolean; range?: RowRange;
  /** Open on the writer's screen: its titles and words typed where they stand, its tools over it (TableOnPaper). */
  open?: boolean;
  /** Open, in the flow measured for the pages as on the sheets: a word line added shows, empty, to type in. */
  chosen?: boolean;
  /** The answer key hidden on najm-editor's sheet: a click in a cell shows it, to type its word there. */
  asked?: boolean;
}) {
  const edit = usePaperEdit();
  const columns = classifyColumns(question.table);
  const picked = useTableCell(question.id);
  if (!columns.length) return null;
  const bank = classifyBankCells(question);
  const { table } = question;
  const height = Math.max(1, ...columns.map((column) => column.words.length), chosen ? table.rows.length : 0);
  // Open, each cell tells its tools where it is (a column's title is its row -1), the one clicked outlined.
  const cellProps = (row: number, cell: number) => (open
    ? { 'data-table-cell': `${row}:${cell}`, className: picked?.row === row && picked.cell === cell ? 'is-picked' : undefined }
    : {});
  const grid = (
    <table className="fill-table classify">
      <thead><tr>{columns.map((column, index) => (
        <th key={index} dir="auto" {...cellProps(-1, index)}>
          {open
            ? <EditableText at={`column:${index}`} value={table.columns[index] ?? ''} fill onCommit={(edit, text) => edit.question(question.id, withCell(null, index, text))}>{column.title ? <Words at={`column:${index}`} text={column.title} /> : DOTS}</EditableText>
            : <OpenedText at={`column:${index}`} value={column.title}><Words at={`column:${index}`} text={column.title} /></OpenedText>}
        </th>
      ))}</tr></thead>
      <tbody>
        {Array.from({ length: height }, (_, row) => row).filter((row) => inRange(row, range)).map((row) => (
          <tr key={row} data-row>
            {columns.map((column, index) => (
              <td key={index} dir="auto" {...cellProps(row, index)} onClick={open && asked ? () => edit?.open?.(fieldKey(question.id, `cell:${row}:${index}`)) : undefined}>
                {/* Open, the words to sort are typed where the key writes them, in its green. */}
                {open && !asked ? (
                  <EditableText at={`cell:${row}:${index}`} value={table.rows[row]?.[index] ?? ''} fill onCommit={(edit, text) => edit.question(question.id, withCell(row, index, text))}>
                    {table.rows[row]?.[index]?.trim() ? <span className="key-cell"><Words at={`cell:${row}:${index}`} text={table.rows[row][index]} /></span> : null}
                  </EditableText>
                ) : showKey && column.words[row] ? <span className="key-cell">{column.words[row]}</span> : null}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <>
      {range.from === 0 && bank.length > 0 && <div className="bank">{bank.map(({ word, row, column }, index) => (
        <span key={index} dir="auto">
          {/* A word is said here to the pupils: corrected here, the column it goes in stays the key's. */}
          {edit?.open ? <EditableText at={`bank:${row}:${column}`} value={word} plain row={open ? { move: movePrinted(question, bankSeed(question), bank.length, index, (typed) => withCell(row, column, typed)) } : undefined} onCommit={(edit, text) => edit.question(question.id, withCell(row, column, text))}>{word}</EditableText> : word}
        </span>
      ))}</div>}
      {open ? <TableOnPaper question={question} bar={range.from === 0} sorting>{grid}</TableOnPaper> : grid}
    </>
  );
}

/** Whether two lines say the same, case, spacing, vowel marks and punctuation aside. */
const samePhrase = (a: string, b: string) => {
  const bare = (text: string) => text.normalize('NFKD').replace(/\p{M}|\u0640/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase();
  return Boolean(bare(a)) && bare(a) === bare(b);
};

/** A blank's room, in characters, for the paper's stylesheet to size it by. */
const roomStyle = (room = 0) => ({ '--room': room }) as CSSProperties;

/**
 * One side of a matching row: its words, typed on the paper, under its
 * picture when it has one. A side that is only a picture shows no words.
 */
function MatchItem({ question, pair, side, tools = false, mixed }: {
  question: ExamPaperQuestion; pair: ExamPaperPair; side: 'left' | 'right'; tools?: boolean;
  /** Where it is printed in the second column, mixed as on the copy; absent, beside the word it goes with. */
  mixed?: number;
}) {
  const picture = side === 'left' ? pair.leftPicture : pair.rightPicture;
  const row = tools ? { ...pairRow(question, pair.id, side, 'right'), ...(mixed === undefined ? {} : { move: moveMatched(question, pair.id, side, mixed) }) } : undefined;
  const words = (
    <bdi><EditableText at={`pair:${pair.id}:${side}`} value={pair[side]} row={row} onCommit={(edit, text) => edit.question(question.id, withPair(pair.id, side, text))}>
      {pair[side].trim() || !tools ? <Words at={`pair:${pair.id}:${side}`} text={pair[side]} /> : <Hint name={side === 'left' ? 'examPaper.question.matchLeft' : 'examPaper.question.matchRight'} />}
    </EditableText></bdi>
  );
  if (!picture) return words;
  return (
    <span className="m-pic">
      {/* A plain image: the print frame copies the paper's markup, which next/image would not survive. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={picture} alt={pair[side]} />
      {(pair[side].trim() || tools) && words}
    </span>
  );
}

/** The answer key beside a right-hand item: the left one it goes with, its words or else a small copy of its picture. */
function MatchKey({ pair }: { pair: ExamPaperPair }) {
  if (pair.left.trim()) return <span className="key-inline"> ← <bdi><Words at={`pair:${pair.id}:left`} text={pair.left} /></bdi></span>;
  // eslint-disable-next-line @next/next/no-img-element
  if (pair.leftPicture) return <span className="key-inline"> ← <img className="key-pic" src={pair.leftPicture} alt="" /></span>;
  return null;
}

/** Two columns to connect with a line: the left in order, the right shuffled. Either side may be a picture. */
function Matching({ question, context }: { question: ExamPaperQuestion; context: Context }) {
  const { tools } = context;
  const pairs = tools ? question.pairs : question.pairs.filter(matchRowShown);
  // Being set, each word stands before what goes with it, as with the key: words typed side by side go together.
  const straight = tools && (context.showKey || !pairs.every((pair) => (pair.left.trim() || pair.leftPicture) && (pair.right.trim() || pair.rightPicture)));
  const order = straight ? pairs.map((_, index) => index) : printOrder(question, matchSeed(question), pairs.length);
  // Mixed, a row is two words that do not go together: none to take away as one.
  const remove = (pair: ExamPaperPair) => straight && <RemoveRow onRemove={(edit) => edit.question(question.id, removePair(pair.id))} />;
  const adding = tools && <PaperTools tools={pairs.length < EXAM_PAPER_LIMITS.pairs ? [{ name: 'examPaper.question.addRow', run: addRow(question) }] : []} />;
  // Coloured the same, not joined: the two columns in a table, as « ألون الكلمة ومعناها بنفس اللون » prints them.
  if (question.match === 'color') {
    return (
      <>
      <table className="fill-table match-table">
        <tbody>
          {pairs.map((pair, row) => {
            const right = pairs[order[row]];
            return (
              <tr key={pair.id} data-row>
                <td dir="auto"><MatchItem question={question} pair={pair} side="left" tools={tools} /></td>
                <td dir="auto">
                  <MatchItem question={question} pair={right} side="right" tools={tools} mixed={straight ? undefined : row} />
                  {context.showKey && !tools && <MatchKey pair={right} />}
                  {remove(pair)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {adding}
      </>
    );
  }
  return (
    <>
    <div className={pairs.some((pair) => pair.leftPicture || pair.rightPicture) ? 'match pics' : 'match'}>
      {pairs.map((pair, row) => {
        const right = pairs[order[row]];
        return (
          <div key={pair.id} className={tools ? 'match-row w-row' : 'match-row'}>
            {/* Each column aligned in the row's direction, toward its dots; <bdi> keeps a word's own direction. */}
            <span className="match-left"><MatchItem question={question} pair={pair} side="left" tools={tools} /></span>
            <span className="match-dot" />
            {straight && <MixedNote className="match-link" name="examPaper.onPaper.mixedPairs" />}
            <span className="match-dot" />
            <span className="match-right">
              <MatchItem question={question} pair={right} side="right" tools={tools} mixed={straight ? undefined : row} />
              {context.showKey && !tools && <MatchKey pair={right} />}
            </span>
            {remove(pair)}
          </div>
        );
      })}
    </div>
    {adding}
    </>
  );
}

/**
 * A table to fill in. A cell to fill, empty or « {answer} », is dotted for the
 * pupil; a blank inside a word, « ال{مدير} », is a short line. The answer key
 * writes each answer in its place.
 */
function Table({ question, showKey, range = ALL_ROWS, open = false, asked = false }: { question: ExamPaperQuestion; showKey: boolean; range?: RowRange; open?: boolean; asked?: boolean }) {
  const { columns, rows } = question.table;
  const picked = useTableCell(question.id);
  if (!columns.length) return null;
  // Open on the writer's screen: each cell tells its tools where it is, the one clicked outlined.
  const cellProps = (row: number, cell: number) => (open
    ? { 'data-table-cell': `${row}:${cell}`, className: picked?.row === row && picked.cell === cell ? 'is-picked' : undefined }
    : {});
  const tableRow = (row: number, cell: number): FieldRow['move'] => (delta) => (rows[row + delta]
    ? { at: `cell:${row + delta}:${cell}`, run: (edit, typed) => { edit.question(question.id, together(withCell(row, cell, typed), moveTableRow(row, delta))); pickTableCell(question.id, { row: row + delta, cell }); } } : null);
  // A table continued on the next page repeats its header row there.
  const table = (
    <table className="fill-table">
      {columns.some((column) => column.trim()) && (
        <thead><tr>{columns.map((column, index) => (
          <th key={index} dir="auto" {...cellProps(-1, index)}>
            <EditableText at={`column:${index}`} value={column} fill math="text" onCommit={(edit, text) => edit.question(question.id, withCell(null, index, text))}><Words at={`column:${index}`} text={column} math="text" /></EditableText>
          </th>
        ))}</tr></thead>
      )}
      <tbody>
        {rows.map((row, index) => inRange(index, range) && (
          <tr key={index} data-row>{columns.map((_, cell) => (
            <td key={cell} dir="auto" {...cellProps(index, cell)}>
              <EditableText at={`cell:${index}:${cell}`} value={row[cell] ?? ''} row={open ? { move: tableRow(index, cell) } : undefined} pieces={asked ? 'blanks-asked' : 'blanks'} fill math="text" onCommit={(edit, text) => edit.question(question.id, withCell(index, cell, text))}>
                <TableCell at={`cell:${index}:${cell}`} text={row[cell] ?? ''} showKey={showKey} />
              </EditableText>
            </td>
          ))}</tr>
        ))}
      </tbody>
    </table>
  );
  return open ? <TableOnPaper question={question} bar={range.from === 0}>{table}</TableOnPaper> : table;
}

function TableCell({ at, text, showKey }: { at: string; text: string; showKey: boolean }) {
  const styles = useLook(at);
  const pieces = cellPieces(text.trim());
  // An answer stands one character (its opening brace) after its piece's start, and two (both braces) before the next.
  const starts = pieceStarts(pieces, text.length - text.trimStart().length, (index) => (index % 2 === 1 ? 2 : 0));
  if (isBlankCell(text)) {
    const answer = pieces[1]?.trim();
    return showKey && answer ? <span className="key-cell">{answer}</span> : <span className="dots">{LONG_DOTS}</span>;
  }
  return pieces.map((piece, index) => {
    if (index % 2 === 0) return piece && <Styled key={index} text={piece} from={starts[index]} styles={styles} joinStart={index > 0} joinEnd={index < pieces.length - 1} />;
    return showKey && piece.trim()
      ? <span key={index} className={isBoxAnswer(piece) ? 'blank box filled' : 'blank filled'} dir="auto">{piece.trim()}</span>
      : <span key={index} className={isBoxAnswer(piece) ? 'blank box' : 'blank'} style={roomStyle(blankRoom(piece))} />;
  });
}

/** "given → answer" rows, the first one filled in as the example. */
function Transform({ question, context }: { question: ExamPaperQuestion; context: Context }) {
  const { tools } = context;
  const rows = tools ? question.pairs : question.pairs.filter(rowShown);
  // Words go two to a line, as on the school's papers; sentences one.
  const wide = !question.perLine && rows.some((pair) => pair.left.trim().length > 18);
  return (
    <>
    <div {...perLineProps(wide ? 'transform wide' : 'transform', question.perLine)}>
      {rows.map((pair, index) => {
        const isExample = question.example && index === 0;
        const answered = isExample || context.showKey;
        return (
          <div key={pair.id} className={isExample ? 'tr example' : 'tr'}>
            {isExample && <b>{context.labels.example} : </b>}
            <span dir="auto"><EditableText at={`pair:${pair.id}:left`} value={pair.left} row={tools ? pairRow(question, pair.id, 'left', answered ? 'right' : 'left') : undefined} onCommit={(edit, text) => edit.question(question.id, withPair(pair.id, 'left', text))}>
              {pair.left.trim() || !tools ? <Words at={`pair:${pair.id}:left`} text={pair.left} /> : <Hint name="examPaper.question.transformGiven" />}
            </EditableText></span>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {pair.leftPicture && <img className="row-pic" src={pair.leftPicture} alt={pair.left} />}
            <span className="arrow">{context.language === 'ar' ? '←' : '→'}</span>
            {isExample || (context.showKey && (tools || pair.right.trim()))
              ? <span dir="auto" className={isExample ? undefined : 'key-inline'}>
                <EditableText at={`pair:${pair.id}:right`} value={pair.right} row={tools ? pairRow(question, pair.id, 'right', 'right') : undefined} onCommit={(edit, text) => edit.question(question.id, withPair(pair.id, 'right', text))}>
                  {pair.right.trim() || !tools ? <Words at={`pair:${pair.id}:right`} text={pair.right} /> : <Hint name="examPaper.question.answerPlaceholder" />}
                </EditableText>
              </span>
              : <span className="dots">{LONG_DOTS}</span>}
            {tools && <RemoveRow onRemove={(edit) => edit.question(question.id, removePair(pair.id))} />}
          </div>
        );
      })}
    </div>
    {tools && <PaperTools tools={rows.length < EXAM_PAPER_LIMITS.pairs ? [{ name: 'examPaper.question.addRow', run: addRow(question) }] : []} />}
    </>
  );
}

/**
 * A picture with its numbered points, then a line to name each one, two to a
 * row, and lines for questions about it. The picture is the question's first
 * row, each name line one more, so a long list can go on to the next page.
 * The answer key writes each name on its line.
 */
function Picture({ question, context, range = ALL_ROWS }: { question: ExamPaperQuestion; context: Context; range?: RowRange }) {
  const { labels, showKey } = context;
  const points = question.labels ?? [];
  const image = question.image;
  const first = image ? 1 : 0;
  const end = range.to === null;
  return (
    <>
      {context.tools && <PointsOnPaper question={question} range={range} showKey={showKey} />}
      {/* Its place on the writer's sheet, chosen or not, so that nothing appears under the pointer: no copy prints it. */}
      {!image && context.sheet && range.from === 0 && <EmptyPicture question={question} />}
      {!context.tools && image && inRange(0, range) && (
        <div className="pic" data-row>
          <SizedPicture className="pic-frame" src={image.src} width={image.width}>
            {/* Places are on the picture itself, left to right whatever the paper's direction. */}
            {points.map((point, index) => (
              <span key={point.id} className="pic-pt" style={{ left: `${point.x}%`, top: `${point.y}%` }}>{index + 1}</span>
            ))}
          </SizedPicture>
        </div>
      )}
      {!context.tools && points.length > 0 && points.some((_, index) => inRange(index + first, range)) && (
        <ol className="pic-names">
          {points.map((point, index) => inRange(index + first, range) && (
            <li key={point.id} data-row>
              <span className="pic-no">{index + 1}</span>
              <span className="write" dir="auto">{showKey && point.text.trim() ? <OpenedText at={`label:${point.id}`} value={point.text}><Words at={`label:${point.id}`} text={point.text} /></OpenedText> : null}</span>
            </li>
          ))}
        </ol>
      )}
      <AnswerLines question={question} context={context} first={onLines(question, showKey, context.tools)} range={after(range, first + points.length)} />
      {context.tools && !showKey && question.lines > 0 && <ExpectedTool questionId={question.id} />}
      {end && showKey && !context.tools && question.lines === 0 && question.expected.trim() && <div className="key" dir="auto">{labels.answer} : {expectedWords(question)}</div>}
    </>
  );
}

/**
 * A word problem's questions, each above its box: room to set out the
 * operations, and beside it lines for the answer sentence. Several questions
 * are lettered a), b)… The answer key writes each answer on its first line,
 * and the working after the last box. Each box is a row: a long problem goes
 * on to the next page between two of them.
 */
function Problem({ question, context, range = ALL_ROWS }: { question: ExamPaperQuestion; context: Context; range?: RowRange }) {
  const { labels, language, editing, tools, showKey } = context;
  const rows = problemRows(question);
  const lettered = problemLettered(rows);
  const height = Math.max(1, question.lines);
  const lines = Array.from({ length: height }, (_, index) => index);
  const letter = (index: number) => ORDER_LETTERS[language][index] ?? index + 1;
  const asked = (row: ExamPaperPair, index: number) => (
    <p key={row.id} className="pb-q" dir="auto">
      {lettered && <b>{letter(index)}) </b>}
      <EditableText at={`pair:${row.id}:left`} value={row.left} math="text" row={tools && question.pairs.length > 1 ? { move: movePairRow(question, row.id, (typed) => withPair(row.id, 'left', typed)) } : undefined} onCommit={(edit, text) => edit.question(question.id, withPair(row.id, 'left', text))}>
        {row.left.trim() ? <Words at={`pair:${row.id}:left`} text={row.left} math="text" /> : DOTS}
      </EditableText>
    </p>
  );
  // A question's answer on the key, typed where it prints; on the writer's screen an empty one shows a line to type it on.
  const answerOf = (row: ExamPaperPair, prefix = ''): ReactNode => {
    const answer = row.right.trim();
    if (!editing) return answer ? <>{prefix}<Words at={`pair:${row.id}:right`} text={row.right} /></> : null;
    return (
      <>
        {prefix}
        <EditableText at={`pair:${row.id}:right`} value={row.right} math="text" onCommit={(edit, text) => edit.question(question.id, withPair(row.id, 'right', text))}>
          {answer ? <Words at={`pair:${row.id}:right`} text={row.right} math="text" /> : <span className="ph" data-screen-only="">{labels.answer}…</span>}
        </EditableText>
      </>
    );
  };
  // A box's height: its own when it is a row of its own (problemFlows), else the problem's.
  const box = (slots: ReactNode[], own?: number) => {
    const tall = own && own > 0 ? own : lines.length;
    const count = showKey ? Math.max(tall, slots.length) : tall;
    return (
      <div className="pb-box">
        <div className="pb-col">
          <span className="pb-head">{labels.working}</span>
          {Array.from({ length: count }, (_, line) => <div key={line} className="pb-line" />)}
        </div>
        <div className="pb-col reply">
          <span className="pb-head">{labels.answer}</span>
          {Array.from({ length: count }, (_, line) => {
            const slot = showKey ? slots[line] ?? null : null;
            return <div key={line} className={slot ? 'pb-line filled' : 'pb-line'} dir="auto">{slot}</div>;
          })}
        </div>
      </div>
    );
  };
  // The solution on the key, typed where it prints; empty, on the writer's screen only.
  const solution = range.to === null && showKey && (question.expected.trim() || editing) && (
    <div className="key" dir="auto" data-screen-only={question.expected.trim() ? undefined : ''}>
      {labels.solution} :{' '}
      {editing ? (
        <EditableText at="expected" value={question.expected} multiline onCommit={(edit, text) => edit.question(question.id, (current) => ({ ...current, expected: text }))}>
          {question.expected.trim() ? <Words at="expected" text={question.expected} /> : <span className="ph">…</span>}
        </EditableText>
      ) : <Words at="expected" text={question.expected} />}
    </div>
  );
  const adding = tools && (
    <>
    {range.to === null && <ExpectedTool questionId={question.id} />}
    <PaperTools tools={rows.length < EXAM_PAPER_LIMITS.pairs ? [
      { name: 'examPaper.question.problemAddQuestion', run: (edit) => { const id = newPaperId(); openRow(edit, question.id, `pair:${id}:left`, addProblemRow({ id, left: '', right: '' })); } },
      { name: 'examPaper.question.problemAddBox', run: (edit) => edit.question(question.id, addProblemRow(problemBox())) },
    ] : []} />
    </>
  );
  // Built of questions and boxes: each in its order. The key writes the answers of the questions before a box in it,
  // a line each, their letter first; the boxes after it are left for the working.
  if (problemFlows(question)) {
    // Each question's place among the questions written: its letter. One still to type prints nothing, takes no letter,
    // and shows on the writer's screen as a line to type it on.
    const numbers = rows.map((_, at) => rows.slice(0, at).filter((row) => !row.box && row.left.trim()).length);
    const items = rows.map((row, at) => {
      if (!row.box && !row.left.trim()) {
        return editing ? (
          <p className="pb-q" dir="auto" data-screen-only="">
            <EditableText at={`pair:${row.id}:left`} value="" math="text" onCommit={(edit, text) => edit.question(question.id, withPair(row.id, 'left', text))}>
              {tools ? <Hint name="examPaper.question.problemQuestion" /> : <span className="ph">{DOTS}</span>}
            </EditableText>
          </p>
        ) : null;
      }
      if (!row.box) return asked(row, numbers[at]);
      // A box right after questions takes their answers; one after another box is left for the working.
      let start = at;
      while (start > 0 && !rows[start - 1].box) start -= 1;
      const slots = rows.slice(start, at).flatMap((asking, offset) => {
        const slot = answerOf(asking, lettered ? `${letter(numbers[start + offset])}) ` : '');
        return slot ? [slot] : [];
      });
      return box(slots, row.lines);
    });
    return (
      <div className="problem">
        {rows.map((row, index) => inRange(index, range) && (
          <div key={row.id} data-row className={tools ? 'w-row' : undefined}>
            {items[index]}
            {tools && <RemoveRow onRemove={(edit) => edit.question(question.id, removePair(row.id))} />}
          </div>
        ))}
        {solution}
        {adding}
      </div>
    );
  }
  return (
    <div className="problem">
      {rows.map((row, index) => inRange(index, range) && (
        <div key={row.id} data-row>
          {(lettered || row.left.trim()) && asked(row, index)}
          {box([answerOf(row)])}
        </div>
      ))}
      {solution}
      {adding}
    </div>
  );
}

function Answer({ question, context, range = ALL_ROWS }: { question: ExamPaperQuestion; context: Context; range?: RowRange }) {
  const { labels, showKey, sheet, tools } = context;
  // What follows the rows prints with the last of them.
  const end = range.to === null;
  // With the key, its answer, typed where the key prints it while it is chosen; without, the ribbon's way to it.
  const expected = (label: string, criteria?: boolean) => tools && (showKey
    ? <ExpectedLine questionId={question.id} label={label} value={question.expected} criteria={criteria} /> : <ExpectedTool questionId={question.id} criteria={criteria} />);
  const box = (ticked: boolean, tick: ReactNode) => (!sheet ? <Box ticked={ticked} /> : showKey ? tick : tools ? <AskedBox /> : <Box ticked={false} />);
  const printsKey = showKey && !tools;
  // The two boxes of a statement, or of the question itself.
  const truth = (pairId: string | null, answer: boolean | null) => [true, false].map((value) => {
    const word = value ? labels.true : labels.false;
    const ticked = showKey && answer === value;
    return (
      <span key={word}>
        {box(ticked, <TickBox ticked={ticked} label={word} onTick={(edit) => edit.question(question.id, withTruth(pairId, ticked ? null : value))} />)}{word}
      </span>
    );
  });
  switch (question.type) {
    case 'mcq': {
      const choices = tools ? question.choices : question.choices.filter(choiceShown);
      // Pictures to tick or colour (« ألون الجواب الصحيح »): each picture with its box and words under it.
      const pictured = choices.some((choice) => choice.picture);
      const row = (choiceId: string): FieldRow | undefined => (tools ? {
        add: (edit, typed) => {
          if (choices.length >= EXAM_PAPER_LIMITS.choices) { edit.question(question.id, withChoice(choiceId, typed)); return; }
          const id = newPaperId();
          openRow(edit, question.id, `choice:${id}`, together(withChoice(choiceId, typed), addChoice(id, choiceId)));
        },
        remove: (edit) => edit.question(question.id, removeChoice(choiceId)),
        choice: true,
        move: (delta) => (question.choices[question.choices.findIndex((choice) => choice.id === choiceId) + delta]
          ? { run: (edit, typed) => edit.question(question.id, together(withChoice(choiceId, typed), moveChoice(choiceId, delta))) } : null),
      } : undefined);
      const answer = (choice: (typeof choices)[number]) => {
        const ticked = showKey && correctChoicesOf(question).includes(choice.id);
        const number = question.choices.indexOf(choice) + 1;
        return (
          <>
            {box(ticked, <ChoiceBox number={number} ticked={ticked} onTick={(edit) => edit.question(question.id, withCorrectChoice(choice.id, !ticked))} />)}
            <EditableText at={`choice:${choice.id}`} value={choice.text} row={row(choice.id)} onCommit={(edit, text) => edit.question(question.id, withChoice(choice.id, text))}>
              {choice.text.trim() || !tools ? <Words at={`choice:${choice.id}`} text={choice.text} /> : <Hint name="examPaper.question.choicePlaceholder" number={number} />}
            </EditableText>
            {tools && <RemoveRow name="examPaper.question.removeChoice" onRemove={(edit) => edit.question(question.id, removeChoice(choice.id))} />}
          </>
        );
      };
      const adding = tools && (
        <PaperTools tools={choices.length < EXAM_PAPER_LIMITS.choices
          ? [{ name: 'examPaper.question.addChoice', run: (edit) => { const id = newPaperId(); openRow(edit, question.id, `choice:${id}`, addChoice(id)); } }] : []} />
      );
      if (!pictured) {
        return <><div {...perLineProps('choices', question.perLine)}>{choices.map((choice) => <span key={choice.id} dir="auto">{answer(choice)}</span>)}</div>{adding}</>;
      }
      return (
        <>
        <div {...perLineProps('choices pics', question.perLine)}>
          {choices.map((choice) => (
            <span key={choice.id} dir="auto">
              {choice.picture
                // A plain image: the print frame copies the paper's markup, which next/image would not survive.
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={choice.picture} alt={choice.text} />
                : <span className="no-pic" />}
              <span>{answer(choice)}</span>
            </span>
          ))}
        </div>
        {adding}
        </>
      );
    }
    case 'true_false': {
      // Several statements under one instruction, each with its own boxes, as the CE6 papers ask them.
      const statements = tools ? question.pairs : question.pairs.filter(rowShown);
      if (statements.length) {
        return (
          <>
          {/* One to a line is how the list is laid out by itself. */}
          <ul {...perLineProps('tf-list', question.perLine === 1 ? undefined : question.perLine)}>
            {statements.map((pair) => (
              <li key={pair.id}>
                <span dir="auto">– <EditableText at={`pair:${pair.id}:left`} value={pair.left} row={tools ? pairRow(question, pair.id, 'left', 'left') : undefined} math="text" onCommit={(edit, text) => edit.question(question.id, withPair(pair.id, 'left', text))}>
                  {pair.left.trim() || !tools ? <Words at={`pair:${pair.id}:left`} text={pair.left} math="text" /> : <Hint name="examPaper.question.statement" />}
                </EditableText>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {pair.leftPicture && <img className="row-pic" src={pair.leftPicture} alt={pair.left} />}
                </span>
                <span className="tf-boxes">
                  {truth(pair.id, pair.right === 'true' ? true : pair.right === 'false' ? false : null)}
                  {tools && <RemoveRow onRemove={(edit) => edit.question(question.id, removePair(pair.id))} />}
                </span>
              </li>
            ))}
          </ul>
          {tools && <PaperTools tools={statements.length < EXAM_PAPER_LIMITS.pairs ? [{ name: 'examPaper.question.addStatement', run: addRow(question) }] : []} />}
          </>
        );
      }
      return (
        <>
          <div className="choices">{truth(null, question.answer)}</div>
          {tools && (
            <PaperTools tools={[{ name: 'examPaper.question.addStatements', run: (edit) => {
              const id = newPaperId();
              openRow(edit, question.id, `pair:${id}:left`, together(addPair(id), addPair(newPaperId())));
            } }]} />
          )}
        </>
      );
    }
    case 'short_answer':
      return (
        <>
          <AnswerLines question={question} context={context} first={onLines(question, showKey, tools)} range={range} />
          {printsKey && question.lines === 0 && question.expected.trim() && <div className="key" dir="auto">{labels.answer} : {expectedWords(question)}</div>}
          {(question.lines === 0 || !showKey) && expected(labels.answer)}
        </>
      );
    case 'writing':
      return (
        <>
          <AnswerLines question={question} context={context} range={range} />
          {end && printsKey && question.expected.trim() && <div className="key" dir="auto">{labels.criteria} : {expectedWords(question)}</div>}
          {expected(labels.criteria, true)}
        </>
      );
    case 'fill_blank':
    case 'mark':
      // The answers are written in their blanks, or marked on their words (Prompt).
      return null;
    case 'classify':
      return <Classify question={question} showKey={showKey} range={range} open={context.open} chosen={context.chosen} asked={sheet && !showKey} />;
    case 'matching':
      return <Matching question={question} context={context} />;
    case 'table':
      return (
        <>
          <Table question={question} showKey={showKey} range={range} open={context.open} asked={sheet && !showKey} />
          {end && printsKey && question.expected.trim() && <div className="key" dir="auto">{labels.answer} : {expectedWords(question)}</div>}
          {question.expected.trim() !== '' && expected(labels.answer)}
        </>
      );
    case 'transform':
      return <Transform question={question} context={context} />;
    case 'label':
      return <Picture question={question} context={context} range={range} />;
    case 'problem':
      return <Problem question={question} context={context} range={range} />;
    case 'operations':
      return tools ? <OperationsOnPaper question={question} remainder={labels.remainder} showKey={showKey} /> : <Operations question={question} showKey={showKey} />;
    case 'figure':
      return (
        <>
          {/* Open, it is drawn where it prints; the printed figure stays beside it, hidden, for the print to keep. */}
          {context.open ? (
            <>
              <div data-screen-only=""><FigureOnPaper question={question} showKey={showKey} /></div>
              <div data-print-only=""><Figure question={question} showKey={showKey} /></div>
            </>
          ) : <Figure question={question} showKey={showKey} />}
          {printsKey && question.expected.trim() && <div className="key" dir="auto">{labels.criteria} : {expectedWords(question)}</div>}
          {expected(labels.criteria, true)}
        </>
      );
    case 'chart':
      return (
        <>
          {range.from === 0 && (tools ? <ChartOnPaper question={question} showKey={showKey} /> : <Chart question={question} showKey={showKey} />)}
          <AnswerLines question={question} context={context} first={onLines(question, showKey, tools)} range={range} />
          {printsKey && question.lines === 0 && question.expected.trim() && <div className="key" dir="auto">{labels.answer} : {expectedWords(question)}</div>}
          {(question.lines === 0 || !showKey) && expected(labels.answer)}
        </>
      );
    case 'reorder': {
      // Where each printed sentence is stored: a sentence typed on the paper changes that one.
      // Being written, they stand in their right order, as with the key; the copy mixes them.
      const straight = tools && (showKey || question.sentences.some((sentence) => !sentence.trim()));
      const stored = tools ? question.sentences.map((_, index) => index) : printedSentences(question);
      const sentences = stored.map((index) => question.sentences[index]);
      const order = straight ? stored : printOrder(question, question.id, sentences.length);
      // The pupil numbers the sentences in a dotted box, as the school's and the CE6 papers ask.
      const row = (index: number, position: number): FieldRow | undefined => (tools ? {
        move: straight ? (delta) => (question.sentences[index + delta] === undefined ? null
          : { at: `sentence:${index + delta}`, run: (edit, typed) => edit.question(question.id, together(withSentence(index, typed), moveSentence(index, delta))) })
          : movePrinted(question, question.id, sentences.length, position, (typed) => withSentence(index, typed)),
        add: (edit, typed) => {
          const typedIn = withSentence(index, typed);
          if (sentences.length >= EXAM_PAPER_LIMITS.sentences) { edit.question(question.id, typedIn); return; }
          openRow(edit, question.id, `sentence:${index + 1}`, together(typedIn, addSentence(index)));
        },
        remove: (edit) => edit.question(question.id, removeSentence(index)),
      } : undefined);
      return (
        <>
        <ul {...perLineProps('sentences numbered', question.perLine)}>
          {order.map((sentence, position) => (
            <li key={position} dir="auto">
              <span className={tools && showKey ? 'num-box w-answer' : 'num-box'}>{showKey ? sentence + 1 : '....'}</span>{' '}
              <EditableText at={`sentence:${stored[sentence]}`} value={sentences[sentence]} row={row(stored[sentence], position)} math="text" onCommit={(edit, text) => edit.question(question.id, withSentence(stored[sentence], text))}>
                {sentences[sentence].trim() || !tools ? <Words at={`sentence:${stored[sentence]}`} text={sentences[sentence]} math="text" /> : <Hint name="examPaper.onPaper.sentence" number={sentence + 1} />}
              </EditableText>
              {tools && <RemoveRow name="examPaper.question.removeSentence" onRemove={(edit) => edit.question(question.id, removeSentence(stored[sentence]))} />}
            </li>
          ))}
        </ul>
        {tools && (
          <PaperTools tools={sentences.length < EXAM_PAPER_LIMITS.sentences
            ? [{ name: 'examPaper.question.addSentence', run: (edit) => openRow(edit, question.id, `sentence:${sentences.length}`, addSentence()) }] : []} />
        )}
        </>
      );
    }
  }
}

type HeaderProps = { header: ExamPaperHeader; labels: PaperLabels; language: ExamPaper['language']; logo?: string | null; ministry?: string | null };

/** A space for the pupil to write in, with its label. */
function Blank({ label, wide }: { label: string; wide?: boolean }) {
  return <div className={['slot', wide && 'wide'].filter(Boolean).join(' ')}><b>{label}</b><span className="write" /></div>;
}

/**
 * The paper's letterhead, for an exam and a class test alike: the Ministry's
 * emblem and the school's logo around what the paper is, then a strip where
 * the pupil writes their name, and beside it, in its own bordered box, the
 * mark out of the exam's total.
 */
function PaperHeader({ header, labels, language, logo, ministry }: HeaderProps) {
  const classTest = header.kind === 'continuous';
  // A class test names its level on its top line, beside the test: "المراقبة المستمرة 1 للأسدس الأول – المستوى الثالث".
  const chips = classTest
    ? []
    : [
      header.level,
      header.session && `${labels.session} : ${header.session}`,
      header.duration && `${labels.duration} : ${header.duration}`,
      header.coefficient?.trim() && `${labels.coefficient} : ${header.coefficient.trim()}`,
    ];
  // One line: a provincial exam names the certificate it is for after its kind.
  const line = classTest
    ? header.session.trim() || labels.kinds.continuous
    : header.kind === 'provincial' ? `${labels.kinds.provincial} ${labels.certificate}` : labels.kinds[header.kind];
  // Out of the exam's total marks, as the teacher set them: no conversion printed.
  const scale = `/ ${formatPoints(header.totalPoints, language)}`;
  return (
    <header className="paper-head">
      <div className="lh">
        <div className="lh-side">
          {/* Plain images: the print frame copies the paper's markup, which next/image would not survive. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {ministry && <img className="ministry" src={ministry} alt="" />}
          {!classTest && header.direction.trim() && <span className="lh-note" dir="auto">{labels.direction} : {header.direction}</span>}
        </div>
        <div className="lh-title">
          {/* A certificate's exam prints its official title, as the ministry writes it; any other, its kind and its subject. */}
          {header.officialTitle?.length
            ? <div className="official">{header.officialTitle.map((each, index) => <span key={index} dir="auto">{each}</span>)}</div>
            : <>
              <span className="pill" dir="auto">{classTest && header.level.trim() ? `${line} – ${header.level.trim()}` : line}</span>
              <h2 dir="auto">{header.subject.trim() || DOTS}</h2>
            </>}
          {classTest && header.component.trim() && <h3 dir="auto">{header.component}</h3>}
          {chips.some((chip) => chip?.trim()) && (
            <div className="chips">{chips.filter((chip) => chip?.trim()).map((chip, index) => <span key={index} dir="auto">{chip}</span>)}</div>
          )}
        </div>
        <div className="lh-side">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {logo && <img className="school-logo" src={logo} alt="" />}
          {/* The logo already names the school: the name stands in for it only. */}
          {!logo && header.school.trim() && <span className="lh-note school" dir="auto">{header.school}</span>}
        </div>
      </div>
      <div className="id-strip">
        <div className="id-fields">
          {classTest
            ? <><Blank label={labels.name} wide /><Blank label={labels.classroom} /></>
            : <><Blank label={labels.pupil} wide /><Blank label={labels.examNumber} /></>}
        </div>
        {/* Printed points or not, the teacher writes the mark here. */}
        <div className="score">
          <span className="score-label">{labels.mark}</span>
          <span className="score-value"><span className="write" /> {scale}</span>
        </div>
      </div>
    </header>
  );
}


/** The screen's own look of the sheets: apart, each with its shadow. Not printed (paperPrintHtml). */
/** A question shown alone: the paper's look, without its sheet's size, frame or margins. */
const SAMPLE_CSS = `
.exam-paper.sample{width:auto;min-height:0;padding:3mm 4mm;box-shadow:none}
.exam-paper.sample .q{margin-bottom:0;cursor:auto}
.exam-paper.sample .q:hover{background:none}
`;

/**
 * A question, a part with its reading text and free writing, or writing alone, as the paper prints them,
 * alone and read only, numbered from 1: the question bank's preview, so a
 * teacher sees what goes on the paper before taking it. In their language and
 * direction, at the paper's size; no header, and a part's heading only when
 * it has a title.
 */
export function PaperSample({ part, text = null, blocks, language, showKey = false }: {
  part: ExamPaper['parts'][number];
  text?: ExamPaper['text'] | null;
  /** The part's free writing, or writing of no part, which comes first. */
  blocks?: ExamPaper['freeBlocks'];
  language: ExamPaper['language'];
  showKey?: boolean;
}) {
  const paper = useMemo<ExamPaper>(() => {
    const blank = emptyPaper();
    return { ...blank, language, text: text ? { ...text, none: false } : { ...blank.text, none: true }, parts: [part], freeBlocks: blocks };
  }, [part, text, blocks, language]);
  const numbers = useMemo(() => questionNumbers(paper), [paper]);
  const titled = Boolean(part.title.trim());
  const pick = (block: string) => (block === BLOCK.header || block === BLOCK.empty
    || (block === BLOCK.part(part.id) && !titled) ? null : ALL_ROWS);
  return (
    <>
      <style>{PAPER_CSS}{SAMPLE_CSS}</style>
      <div className="exam-paper sample" dir={language === 'ar' ? 'rtl' : 'ltr'} lang={language}>
        <PaperBody paper={paper} numbers={numbers} activeQuestionId={null} showKey={showKey} emptyText="" pick={pick} measure />
      </div>
    </>
  );
}

/** The fonts free writing may choose, and the paper's Naskh, on screen. */
const WRITING_FONT_FACES = writingFontFaces('', true);

/** A block of the paper drawn alone, on a page that is not the paper's: no sheet around it, no room of its own. */
const BLOCK_CSS = `
.exam-paper.alone{width:auto;min-height:0;padding:0;background:transparent;box-shadow:none}
.exam-paper.alone .q{cursor:auto}
.exam-paper.alone .q:is(:hover,.is-active){background:none}
/* A part's room before it stands before its title: a question or an answer area drawn alone is not a part's start. */
.exam-paper.alone>.part:not(:has(>[data-block^="part:"])){margin-top:0}
/* In najm-editor's flow, a School block keeps the room the paper gives it after itself (its questions' gap), never the editor's as well. */
.najm-editor .ne-flow>.ne-extension:has(>.exam-paper.alone){margin-bottom:0}
/* A part that starts a sheet starts at its top, as on the paper (.exam-paper > .frame + .part). */
.najm-editor .ne-page .ne-flow>.ne-extension:first-child>.exam-paper.alone>.part{margin-top:0}
/* Nor any under its last one: a page filled to its last millimetre would grow by that much, and print on two sheets. */
.najm-editor .ne-page .ne-flow>:last-child,.najm-editor .ne-page .ne-flow>.ne-extension:last-child>.exam-paper.alone :is(.q,.free-lines),.najm-editor .ne-page .ne-flow>.ne-text:last-child>[data-paragraph]:last-child{margin-bottom:0!important}
/* No place to write above the header, nor between it and the reading text: they stand first (schoolHost's FIXED). */
.najm-editor .ne-gap:has(+.ne-extension :is([data-block="header"],[data-block="text"])){display:none}
/* A tab stands in its line as a letter does: hidden overflow put its foot on the baseline, and made every dotted line 2 mm taller than Word's. Its dots stay on the baseline. */
.najm-editor .ne-tab{overflow:visible}
.najm-editor .ne-tab[data-leader=dot]{background-position:0 calc(100% - .5lh + .35em - .2em)}
.najm-editor .ne-tab[data-leader=underscore]{background-position:0 calc(100% - .5lh + .35em - .15em)}
/* The editor's tables as the paper's free tables: their words' size, a row at least 9 mm tall. */
.najm-editor .ne-table table{font-size:10.5pt}
.najm-editor .ne-table:not([data-placed],[data-look]) :is(td,th){height:9mm}
`;

/** What `PaperBlock` needs on the page once, for the screen and the printer: the paper's fonts and its look. */
export const PAPER_BLOCK_CSS = `${WRITING_FONT_FACES}${PAPER_CSS}${BLOCK_CSS}`;
/** The look of what is typed and set on a block itself (`live`), as on the builder's own sheets. */
/** On najm-editor's sheet a question's words are typed as any others: a cursor among them, no box around them nor colour behind. */
const TYPED_CSS = `
.najm-editor .ne-sheet :is(.ed:hover,.ed.is-editing){box-shadow:none;background:none}
.najm-editor .ne-sheet .q:has(.q-head :is(.ed:hover,.ed.is-editing)){box-shadow:none}
.najm-editor .ne-sheet .q.is-active{background:none}
/* Chosen: a dashed line around it, its paper left white. */
.najm-editor .ne-sheet .ne-extension[data-selected]{background:none;outline:1.5px dashed color-mix(in oklab,var(--ne-accent,var(--primary)) 70%,transparent);outline-offset:2px}
`;
/** Marks are changed where they are printed. */
const MARKS_CSS = `.najm-editor .ne-sheet .q.unmarked .pts,.najm-editor .ne-sheet .q.unmarked .ed[data-after]::after{margin-inline-start:1.5mm;${UNMARKED}}
.najm-editor .ne-sheet :is(.pts,[data-part-points]){cursor:pointer;border-radius:2px}
.najm-editor .ne-sheet [data-note]::after{cursor:pointer}
.najm-editor .ne-sheet :is(.pts,[data-part-points]):hover{background:color-mix(in oklab,var(--ne-accent,var(--primary)) 14%,transparent)}`;
export const LIVE_BLOCK_CSS = EDITABLE_CSS.replaceAll('.exam-pages', '.najm-editor .ne-sheet') + TYPED_CSS + SHEET_GRIP_CSS + ON_PAPER_CSS + MATH_ON_PAPER_CSS + PICTURE_ON_PAPER_CSS + MARKS_CSS;

/** What a click on a block, and typing in it, do. Its `edit` has no `writing`: the words between the blocks are the editor's. */
export type LiveBlock = Pick<Props, 'activeQuestionId' | 'onSelectQuestion' | 'onSelectHeader' | 'onSelectText' | 'onSelectMedia' | 'placeholders' | 'flags'> & { edit: Omit<PaperEdit, 'writing'> };

/**
 * One block of the paper, as the paper prints it, alone: its header, its
 * reading text, a part's title, a question with its answer lines, an answer
 * area. `block` names it as `data-block` does (paperPages' BLOCK). The page
 * around it, the writing beside it and where pages break are another's:
 * najm-editor draws School's blocks with it (E11 of the reusable editor plan).
 * Read only, unless `live`: then its texts are typed, and its figure or table
 * set, where they stand, as on the builder's own paper. `PAPER_BLOCK_CSS`
 * must be on the page, and `LIVE_BLOCK_CSS` with `live`. `measured`: the live
 * block where the pages are measured, as tall and with nothing to type in.
 */
export function PaperBlock({ paper, block, showKey, logo, ministry, live, measured = false }: {
  paper: ExamPaper; block: string; showKey: boolean; logo?: string | null; ministry?: string | null; live?: LiveBlock; measured?: boolean;
}) {
  const numbers = useMemo(() => questionNumbers(paper), [paper]);
  const pick = useCallback((key: string) => (key === block ? ALL_ROWS : null), [block]);
  const { language, header } = paper;
  return (
    <div className={header.kind === 'continuous' ? 'exam-paper class-test alone' : 'exam-paper alone'} dir={language === 'ar' ? 'rtl' : 'ltr'} lang={language}
      data-size={header.textSize && header.textSize !== 'normal' ? header.textSize : undefined}
      data-spacing={header.spacing && header.spacing !== 'normal' ? header.spacing : undefined}
      data-numbers={header.numberStyle === 'plain' ? 'plain' : undefined}
      style={sheetStyle(header, 0, 0) as CSSProperties | undefined}>
      {live
        ? <PaperEditing value={measured ? null : live.edit}><PaperBody paper={paper} numbers={numbers} showKey={showKey} logo={logo} ministry={ministry} emptyText="" pick={pick} alone measure={measured} {...live} /></PaperEditing>
        : <PaperBody paper={paper} numbers={numbers} activeQuestionId={null} showKey={showKey} logo={logo} ministry={ministry} emptyText="" pick={pick} measure />}
    </div>
  );
}

/** A free block's place in the measured flow. */
const freeKey = (block: FreeBlock) => (block.kind === 'table' ? BLOCK.table(block.id) : block.kind === 'image' ? BLOCK.image(block.id)
  : block.kind === 'lines' ? BLOCK.lines(block.id) : BLOCK.free(block.id));


const SHEETS_CSS = `
.exam-pages .free-pic[tabindex]{cursor:pointer;outline-offset:1px}
.exam-pages .free-pic[tabindex]:hover{outline:1px solid #7c99bf}
.exam-pages .free-pic[data-selected]{outline:2px solid #4675a9}
.exam-pages .free-lines[tabindex]{cursor:pointer;outline-offset:1px;border-radius:2px}
.exam-pages .free-lines[tabindex]:hover{outline:1px solid #7c99bf}
.exam-pages .free-lines[data-selected]{outline:2px solid #4675a9}
.exam-pages .free-pic-handle{--size:calc(13px / var(--zoom,1));position:absolute;bottom:calc(var(--size) / -2);width:var(--size);height:var(--size);box-sizing:border-box;background:#fff;border:2px solid #4675a9;border-radius:2px;cursor:nwse-resize;touch-action:none;z-index:2}
@media (pointer:coarse){.exam-pages .free-pic-handle{--size:calc(26px / var(--zoom,1))}}
/* Written on like a page in Word: the blinking caret alone shows where, no box around the text. */
.exam-pages > .exam-paper[data-write]{cursor:text}
/* A paragraph after a page break begins its sheet: the break is told in the margin above it, on screen only. */
.exam-pages > .exam-paper[data-write] .free-copy [data-page-break]{position:relative}
.exam-pages > .exam-paper[data-write] .free-copy [data-page-break]::before{content:var(--page-break-label,'');position:absolute;inset-inline:0;bottom:100%;margin-bottom:1.5mm;border-bottom:1px dashed #7c99bf;color:#4675a9;font:600 7.5pt/1.5 system-ui,sans-serif;text-align:center;pointer-events:none}
.exam-pages .free-start{position:relative;height:2lh}
.exam-pages .free-gap{position:relative;height:0;z-index:1}
.exam-pages [data-writing]{position:absolute;inset:0;width:100%;height:100%;overflow:hidden;outline:0;cursor:text;opacity:0;border-radius:2px}
.exam-pages [data-beside] [data-writing]::before{content:'';width:var(--wrap-w);aspect-ratio:var(--wrap-ratio);margin-bottom:1mm}
.exam-pages [data-beside=left] [data-writing]::before{float:left;margin-right:4mm}
.exam-pages [data-beside=right] [data-writing]::before{float:right;margin-left:4mm}
.exam-pages .free-start [data-writing],.exam-pages [data-writing]:focus{opacity:1;background:#fff}
.exam-pages .free-table [data-writing]{box-sizing:border-box;padding:1.5mm;border-radius:0;scroll-margin-block:60px}
/* Beside its pictures, a cell's field covers its words alone; with none written yet, it opens over the picture's foot. */
.exam-pages .free-table .cell-words > [data-writing]{padding:0}
.exam-pages .free-table .cell-words[data-empty]{overflow:visible}
.exam-pages .free-table .cell-words[data-empty] > .cell-copy{height:0;overflow:hidden}
.exam-pages .free-table .cell-words[data-empty] > [data-writing]{inset:auto 0 0;height:1lh;background:rgb(255 255 255 / 0.85)}
.exam-pages .free-table .cell-pics[data-edit] img{cursor:pointer}
.exam-pages .free-table .cell-pics[data-edit] img:hover{outline:1px solid #7c99bf}
.exam-pages .free-table .cell-pics img[data-chosen]{outline:2px solid #4675a9}
.exam-pages .free-table [data-writing]:hover:not(:focus){opacity:1;outline:1px solid #7c99bf}
.exam-pages .free-table [data-writing]:hover:not(:focus)>*{visibility:hidden}
.exam-pages .free-table [data-writing]:focus{background:var(--cell,#fff);outline:2px solid #4675a9;outline-offset:-1px}
.exam-pages .free-table th [data-writing]:focus{background:var(--cell,#f1f5f9)}
.exam-pages .free-table [data-selected] [data-writing]:focus{box-shadow:inset 0 0 0 9999px rgb(70 117 169 / 0.16)}
.exam-pages .free-table [data-selected] [data-writing] ::selection{background:transparent}
.exam-pages .free-gap [data-writing]{height:10px;top:-6px}
.exam-pages .free-gap:focus-within{height:1.5lh}
.exam-pages .free-gap [data-writing]:focus{height:1.5lh;top:0}
.exam-pages{display:flex;flex-direction:column;align-items:center;gap:6mm}
.exam-pages > .exam-paper{box-shadow:0 2px 12px rgba(0,0,0,.18)}
.exam-measure{position:absolute;top:0;left:0;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none}
`;

/** The paper's blocks `pick` gives rows of: the whole paper in the measured flow, one page's share on a sheet. */
function PaperBody({ paper, numbers, activeQuestionId, showKey, logo, ministry, emptyText, onSelectQuestion, onSelectHeader, onSelectText, onSelectMedia, edit, placeholders, flags, pick, assigned, measure, alone }: Omit<Props, 'style'> & {
  /** The rows of a block this sheet shows; null for a block it does not. */
  pick: (key: string) => RowRange | null;
  assigned?: Set<string>;
  /** The flow measured for the pages: no question in it answers a click or the editor's scrolling. */
  measure?: boolean;
  /** A block written in najm-editor (PaperBlock's `live`): an answer area has another name there than on the sheet, and a click looks for that one. */
  alone?: boolean;
}) {
  const { language, header, text } = paper;
  const labels = PAPER_LABELS[language];
  const classTest = header.kind === 'continuous';
  const pointed = showsPoints(paper);
  const setup = pageSetup(header);
  const letters = questionLetters(paper);
  const written = writtenFont(paper);
  const context: Context = { labels, showKey, language, classTest, editing: Boolean(edit) };
  // Points read in the language of what they follow: "3p" under a French question, "3 ن" under an Arabic one.
  const points = (value: number, inLanguage: ExamPaper['language'] = language) => PAPER_LABELS[inLanguage].points(formatPoints(value, inLanguage));
  // The reading text prints as its body alone: a title or source saved before is kept, not printed.
  const hasText = !text.none && Boolean(text.body.trim());
  // A reading text added and not typed yet: on screen, a frame to type it in, which the paper never prints (data-screen-only).
  const textToType = Boolean(edit && placeholders) && !text.none && !text.body.trim();
  // Empty is nothing at all: a part added (its title to type) shows, on the screen of the one who writes.
  const writing = measure ? undefined : edit?.writing;
  const isEmpty = !edit?.writing && !paper.freeBlocks?.length && !hasText && !textToType && questionCount(paper) === 0 && !(edit && placeholders && paper.parts.length > 0);
  // Empty gaps live on screen alone and take no room in the measured paper.
  // `here`: this sheet starts what follows the gap; `after`: it ends what comes before it. An empty gap shows on both,
  // so the space under the last question of a page takes writing too, and what is typed there starts on that page.
  const free = (partId: string | null, beforeQuestionId: string | null, here: boolean, after = here) => {
    const blocks = writingAt(paper, partId, beforeQuestionId);
    const gap = { partId, beforeQuestionId };
    const initial = !partId && !paper.parts.length && !hasText && !textToType;
    // An instruction's points as its part's questions print theirs: « (2p) », hidden where the paper hides points.
    const part = paper.parts.find((item) => item.id === partId);
    const marks = pointed ? (value: number) => `(${points(value, part ? partLanguage(part, language) : language)})` : undefined;
    const items: (typeof blocks[number] | undefined)[] = [];
    for (const block of blocks) {
      if (block.kind !== 'text' && items.at(-1)?.kind !== 'text') items.push(undefined);
      items.push(block);
    }
    if (items.at(-1)?.kind !== 'text') items.push(undefined);
    /** The picture before a text that runs beside it. */
    const pictureBeside = (block: FreeBlock) => {
      const before = blocks[blocks.indexOf(block) - 1];
      return wrapsText(before, block) ? printedImage(before, setup) : undefined;
    };
    return items.map((block, index) => {
      if (!block) {
        if (!writing) return null;
        const next = items[index + 1];
        const prev = items[index - 1];
        const visible = next ? pick(freeKey(next))?.from === 0 : prev ? pick(freeKey(prev))?.to === null : here || after;
        if (!visible) return null;
        return <FreeWriting key={index} gap={{ ...gap, beforeBlockId: next?.id }} range={ALL_ROWS} edit={writing} initial={initial && !blocks.length} />;
      }
      const key = freeKey(block);
      const range = pick(key);
      if (!range) {
        if (!writing || assigned?.has(key)) return null;
        // Not measured yet (just typed or inserted): on the sheet that ends what it follows, where its caret was,
        // else on the one that starts what follows it.
        const placed = (other: FreeBlock | undefined) => other && assigned?.has(freeKey(other)) ? other : undefined;
        const prev = placed(blocks[blocks.indexOf(block) - 1]);
        const next = placed(blocks[blocks.indexOf(block) + 1]);
        if (!(prev ? pick(freeKey(prev))?.to === null : next ? pick(freeKey(next))?.from === 0 : after)) return null;
      }
      if (block.kind === 'table') return <FreeTable key={key} block={block} dir={languageDirection(language)} range={range ?? ALL_ROWS} edit={writing?.table} writing={writing} />;
      if (block.kind === 'image') return <FreeImage key={key} block={printedImage(block, setup)} edit={writing?.image} mover={writing?.mover} beside={wrapsText(block, blocks[blocks.indexOf(block) + 1])} />;
      if (block.kind === 'lines') return <FreeAnswer key={key} block={block} range={range ?? ALL_ROWS} edit={writing?.lines} mover={writing?.mover} alone={alone} />;
      return <FreeWriting key={index} block={block} gap={gap} range={range ?? ALL_ROWS} edit={writing} points={marks} listFrom={listStarts(paper).get(block.id)}
        beside={pictureBeside(block)} />;
    });
  };
  // A class test of one part named as its header already names it prints that name once, in the header.
  const repeatsHeader = (title: string) => classTest && paper.parts.length === 1
    && [header.component, header.subject].some((line) => samePhrase(line, title));

  return (
    <>
      {header.showLetterhead !== false && pick(BLOCK.header) && (
        <div data-block={BLOCK.header} className={onSelectHeader && !measure ? 'pick-header' : undefined} onClick={measure ? undefined : onSelectHeader}><PaperHeader header={header} labels={labels} language={language} logo={logo} ministry={ministry} /></div>
      )}
      {isEmpty ? pick(BLOCK.empty) && <p className="empty" dir="auto" data-block={BLOCK.empty} data-screen-only="">{emptyText}</p> : (
        <>
          {hasText && pick(BLOCK.text) && (
            <div data-block={BLOCK.text} data-reading-text={measure ? undefined : ''} onClick={measure ? undefined : onSelectText}>
              <p className="instruction">{labels.instruction}</p>
              <div className={text.lineNumbers ? 'text numbered' : 'text'}>
                <p dir="auto">
                  <EditableText at="body" value={text.body} focusId={BLOCK.text} multiline block styled={textStyling(text)} onCommit={(edit, body) => edit.text(body)}><ReadingText text={text} /></EditableText>
                </p>
                {text.lineNumbers && <span className="line-nos" dir="ltr" aria-hidden>{LINE_NUMBERS.map((number) => <span key={number}>{number}</span>)}</span>}
              </div>
            </div>
          )}
          {textToType && pick(BLOCK.text) && (
            <div data-block={BLOCK.text} data-screen-only="" data-reading-text={measure ? undefined : ''} onClick={measure ? undefined : onSelectText}>
              <p className="instruction">{labels.instruction}</p>
              <div className="text">
                <p dir="auto">
                  <EditableText value="" multiline block focusId={BLOCK.text} onCommit={(change, body) => change.text(body)}>
                    <span className="ph">{placeholders?.text}</span>
                  </EditableText>
                </p>
              </div>
            </div>
          )}
          {free(null, null, Boolean(pick(hasText || textToType ? BLOCK.text : BLOCK.header)))}
          {paper.parts.map((part, index) => {
            const shown = part.questions.flatMap((question, at) => {
              const range = pick(BLOCK.question(question.id));
              const previous = part.questions[at - 1];
              const before = free(part.id, question.id, range?.from === 0, previous ? pick(BLOCK.question(previous.id))?.to === null : range?.from === 0);
              return range || before.some(Boolean) ? [{ question, at, range, before }] : [];
            });
            const headed = pick(BLOCK.part(part.id)) !== null;
            const last = part.questions.at(-1);
            const tail = free(part.id, null, last ? pick(BLOCK.question(last.id))?.to === null : headed);
            if (!headed && shown.length === 0 && !tail.some(Boolean)) return null;
            const partTotal = part.planned > 0 ? part.planned : partScore(paper, part);
            const title = part.title.trim();
            // A mixed paper: each part, and each question in it, lays out in the language it is written in.
            const partLang = partLanguage(part, language);
            const headLang = headingLanguage(paper, part);
            const titled = (shown: ReactNode) => (
              <EditableText at="title" value={part.title} focusId={BLOCK.part(part.id)} onCommit={(change, typed) => change.part(part.id, { title: typed })}>{shown}</EditableText>
            );
            // A class test's part prints no heading without a title: one just added, still empty, shows on screen where its title is typed.
            const titleToType = classTest && !title && part.questions.length === 0 && Boolean(edit && placeholders);
            const heading = classTest
              ? (title && !repeatsHeader(title)
                ? <h4 className="topic" dir="auto" style={paragraphBoxOf(part.titleBox ?? {})} data-block={BLOCK.part(part.id)}>{titled(title)}{pointed && <> <span data-part-points="">({points(partTotal, partLang)})</span></>}</h4>
                : titleToType && <h4 className="topic" dir="auto" data-block={BLOCK.part(part.id)} data-screen-only="">{titled(<span className="ph">{placeholders?.part}</span>)}</h4>)
              : !headThemselves(paper.parts) && <h4 dir="auto" style={paragraphBoxOf(part.titleBox ?? {})} data-block={BLOCK.part(part.id)}>{partNumeral(part, index, headLang)}{titled(title || DOTS)} <span data-part-points="">({points(partTotal, headLang)})</span></h4>;
            return (
              <section key={part.id} className="part" style={written && { fontFamily: WRITING_FONTS[written].stack }} dir={languageDirection(partLang)} lang={partLang}>
                {headed && heading}
                {shown.map(({ question, at, range, before }) => {
                  if (!range) return <Fragment key={question.id}>{before}</Fragment>;
                  const questionLang = languageInPart(part, at, partLang);
                  // A sub-question prints its letter under its head's number; a head prints its group's points.
                  const sub = isSubQuestion(part, at);
                  const named = sub ? null : exerciseHeading(paper, part, question, numbers.get(question.id) ?? at + 1, questionLang);
                  const marks = pointed ? shownPoints(part, at) : null;
                  const active = Boolean(edit) && question.id === activeQuestionId;
                  const sheet = Boolean(edit && alone);
                  // Its mark still to give: where it goes, to click, never printed.
                  const unmarked = sheet && !measure && pointed && marks === null && !subQuestionsOf(part, at).length;
                  const marked = marks !== null ? `(${points(marks, questionLang)})` : unmarked ? `(${PAPER_LABELS[questionLang].points('…')})` : undefined;
                  const tools = sheet && active;
                  const untitled = isUntitledHead(part, at);
                  const drawn = (inside: ReactNode) => {
                    const worded = <QuestionWords value={question}>{inside}</QuestionWords>;
                    const said = tools ? <PartLanguage language={questionLang}>{worded}</PartLanguage> : worded;
                    return sheet && !measure ? <QuestionFields value={{ questionId: question.id, chosen: active }}>{said}</QuestionFields> : said;
                  };
                  return (
                    <Fragment key={question.id}>
                      {before}
                      <div
                        data-block={BLOCK.question(question.id)}
                        data-question={measure ? undefined : question.id}
                        // A page break before it: the measured flow tells the pages (paginate).
                        data-break={question.pageBreak ? '' : undefined}
                        // A head over sub-questions stays on the page of its first one.
                        data-keep-next={!sub && subQuestionsOf(part, at).length ? '' : undefined}
                        data-flag={measure ? undefined : flags?.get(question.id)}
                        className={['q', sub && 'sub', unmarked && 'unmarked', question.id === activeQuestionId && !measure && 'is-active'].filter(Boolean).join(' ')}
                        dir={languageDirection(questionLang)}
                        lang={questionLang}
                        data-size={question.textSize}
                        style={afterStyle(question.spaceAfter)}
                        // Its floating tools stand outside it (a portal), yet React brings their clicks here: « close » would choose it again.
                        onClick={onSelectQuestion && !measure ? (event) => { if (event.currentTarget.contains(event.target as Node)) onSelectQuestion(question.id); } : undefined}
                      >
                        {drawn(<>
                        {/* A question continued from the page before goes on with its rows alone. */}
                        {range.from === 0 && (
                          <div className={['q-head', named && 'named', untitled && 'untitled'].filter(Boolean).join(' ')}>
                            {/* « Exercice 2 : … » says its number itself. */}
                            {(sub || namedNumber(question.prompt) === null) && <span dir={sub ? labelDirection(letters.get(question.id) ?? '') : undefined} className={sub ? 'num letter' : named ? 'num name' : 'num'}>{sub ? `${letters.get(question.id)})` : named ?? `${numbers.get(question.id)}${header.numberStyle === 'plain' ? ')' : ''}`}</span>}
                            <span className="prompt" dir="auto">
                              <EditableText at="prompt" value={promptSource(question)} multiline block math="text" onCommit={(edit, text) => edit.question(question.id, withPrompt(text))}
                                onPicture={(edit, picture, line) => edit.picture?.(question.id, picture, line)}
                                pieces={question.type === 'fill_blank' ? (sheet && !showKey ? 'blanks-asked' : 'blanks') : question.type === 'mark' ? (sheet && !showKey ? 'marks-asked' : 'marks') : undefined} styled={promptStyling(question)}
                                after={marked}
                                picture={picturedAt(question)}>
                                <Prompt question={question} picture={pictureUnder(question) !== null && <QuestionPicture question={question} tools={tools} onSelect={measure || sheet ? undefined : onSelectMedia} />} showKey={showKey} untitled={untitled ? (tools ? <>{' '}<Hint name="examPaper.onPaper.titleHere" /></> : '\u200b') : undefined} after={marked && <span className="pts">{marked}</span>} />
                              </EditableText>
                              {question.mediaPlace !== 'after' && <QuestionMedia question={question} tools={tools} onSelect={measure || sheet ? undefined : onSelectMedia} />}
                            </span>
                          </div>
                        )}
                        <Answer question={question} range={range}
                        context={{ ...context, language: questionLang, labels: PAPER_LABELS[questionLang], open: active && !measure, chosen: active, sheet, tools }} />
                        {/* Placed after the answer: under its last rows, on the page that ends the question. */}
                        {question.mediaPlace === 'after' && range.to === null && <div className="q-media-after"><QuestionMedia question={question} tools={tools} onSelect={measure || sheet ? undefined : onSelectMedia} /></div>}
                        </>)}
                      </div>
                    </Fragment>
                  );
                })}
                {tail}
              </section>
            );
          })}
        </>
      )}
    </>
  );
}

const everything = () => ALL_ROWS;

/** A click on it opens its own panel, not the question's form; on najm-editor's sheet it is set where it prints. */
const selecting = (onSelect: NonNullable<MediaProps['onSelect']>, questionId: string, kind: 'image' | 'shape') => (event: MouseEvent) => { event.stopPropagation(); onSelect(questionId, kind); };

/** A question's picture, where it prints. */
function QuestionPicture({ question, tools, onSelect }: MediaProps) {
  if (!question.image) return null;
  if (tools) return <MediaPicture question={question} image={question.image} />;
  return (
    <span className={pictureClass(question)} data-media={onSelect ? 'image' : undefined} onClick={onSelect && selecting(onSelect, question.id, 'image')}>
      <SizedPicture src={question.image.src} width={question.image.width} />
    </span>
  );
}

/** The same for the field its words are typed in: the picture stands in it, no part of what is typed. */
const picturedAt = (question: ExamPaperQuestion) => { const line = pictureUnder(question); return line === null ? undefined : { line, ...question.image! }; };

/**
 * A question's picture and shape: under its instruction, part of its head,
 * or after its answer (`mediaPlace`). A « label » question's picture prints
 * with its points, in its answer, instead.
 */
type MediaProps = { question: ExamPaperQuestion; tools?: boolean; onSelect?: (questionId: string, kind: 'image' | 'shape') => void };
function QuestionMedia({ question, tools, onSelect }: MediaProps) {
  if (question.type === 'label') return null;
  // Between two paragraphs of its words, its picture is drawn there: its tools alone are here.
  const among = pictureUnder(question) !== null;
  const select = onSelect ? selecting(onSelect, question.id, 'shape') : undefined;
  return (
    <>
      {!among && <QuestionPicture question={question} tools={tools} onSelect={onSelect} />}
      {among && tools && <PictureAmong question={question} image={question.image!} />}
      {question.image && tools && <PictureTools question={question} place />}
      {/* A shape from the bank, drawn by the paper at its printed size. */}
      {question.shape && <span className="q-pic" data-media={onSelect ? 'shape' : undefined} onClick={select}><ShapeFigure shape={question.shape} /></span>}
      {question.shape && tools && <PaperTools tools={[{ name: 'examPaper.onPaper.setShape', plain: true, run: (edit) => edit.shape?.(question.id) }]} />}
    </>
  );
}

/**
 * A question's items several to a line (`perLine`): its list as a grid of that
 * many columns, read row by row; with no choice, the list as its type lays it out.
 */
function perLineProps(className: string, perLine: number | undefined) {
  return perLine
    ? { className: `${className} cols`, style: { '--cols': perLine } as CSSProperties }
    : { className };
}

/** The room a question leaves after it, in writing lines of 7.5 mm: none adds no style. */
const afterStyle = (lines = 0) => (lines > 0 ? ({ '--q-after': `${lines * 7.5}mm` }) as CSSProperties : undefined);

/** A page's foot: its line where the writing starts, its number where the writing ends. */
function PageFoot({ text, number, measure }: { text: string; number: string | null; measure?: boolean }) {
  return (
    <div className="run-foot" data-running={measure ? 'foot' : undefined}>
      <span dir="auto">{text}</span>
      {number && <span className="run-no" dir="ltr" aria-hidden>{number}</span>}
    </div>
  );
}

/**
 * The pupil's paper, as it prints: A4 sheets in the paper's language and
 * direction. A standardized exam prints its official header and points; a
 * class test prints the school's own layout. The paper is laid out once,
 * hidden, and measured; its blocks are then dealt onto sheets (paperPages),
 * so what shows is what the printer gets, page by page. Clicking a question
 * opens it in the editor. `ref` holds the sheets, for the print frame.
 */
export const PaperPreview = forwardRef<HTMLDivElement, Props>(function PaperPreview(props, ref) {
  const { paper, style, onPageCount, onPages } = props;
  const { language, header } = paper;
  const classTest = header.kind === 'continuous';
  const className = classTest ? 'exam-paper class-test' : 'exam-paper';
  const dir = language === 'ar' ? 'rtl' : 'ltr';
  // The paper's text size and spacing, on every sheet and on the flow measured for them.
  const sheetLayout = {
    'data-size': header.textSize && header.textSize !== 'normal' ? header.textSize : undefined,
    'data-spacing': header.spacing && header.spacing !== 'normal' ? header.spacing : undefined,
    'data-numbers': header.numberStyle === 'plain' ? 'plain' : undefined,
    'data-orientation': header.page?.orientation === 'landscape' ? 'landscape' : undefined,
  };
  const setup = useMemo(() => pageSetup(header), [header]);

  const flow = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<string[][] | null>(null);
  // How tall its running lines are drawn, in millimetres: the writing makes room for them.
  const [running, setRunning] = useState({ head: 0, foot: 0 });
  const measure = useCallback(() => {
    const element = flow.current;
    if (!element) return;
    const tall = (line: string) => Math.ceil(((element.querySelector(`[data-running=${line}]`)?.getBoundingClientRect().height ?? 0) / PX_MM) * 10) / 10;
    const head = tall('head');
    const foot = tall('foot');
    setRunning((current) => (current.head === head && current.foot === foot ? current : { head, foot }));
    const { body, firstBody } = pageRoom(setup, head, foot);
    const top = element.getBoundingClientRect().top;
    const span = (node: Element) => {
      const box = node.getBoundingClientRect();
      return { top: box.top - top, bottom: box.bottom - top };
    };
    // A question's rows let it continue across pages when it is taller than one. What a continuation
    // repeats above them (its padding, its table's header row) is what stands above the first row, the question's head aside.
    const writing = new Map<string, ReturnType<typeof measureWriting>>();
    const heads = new Set<number>();
    const blocks: MeasuredBlock[] = Array.from(element.querySelectorAll<HTMLElement>('[data-block]'), (block, index) => {
      const box = span(block);
      if (block.dataset.keepNext !== undefined) heads.add(index);
      const rows: RowSpan[] = Array.from(block.querySelectorAll<HTMLElement>('[data-row]'), (row) => (
        row.dataset.join === undefined ? span(row) : { ...span(row), join: true }));
      if (block.dataset.block?.startsWith('free:')) {
        const lines = measureWriting(block, top);
        writing.set(block.dataset.block, lines);
        rows.push(...lines);
      }
      const head = block.querySelector('.q-head')?.getBoundingClientRect().height ?? 0;
      const after = parseFloat(getComputedStyle(block).marginBottom) || 0;
      return {
        key: block.dataset.block ?? '', ...box, rows, after, lead: rows.length ? rows[0].top - box.top - head : 0,
        // A question's page break, or a page break before the writing's first paragraph.
        breakBefore: block.dataset.break !== undefined || rows[0]?.breakBefore === true,
        whole: block.dataset.keep !== undefined && box.bottom - box.top <= body - 1,
      };
    });
    // A picture goes to a page with the first line beside it, after the page break that line begins with.
    element.querySelectorAll<HTMLElement>('[data-block]').forEach((node, index) => {
      const [picture, text] = [blocks[index], blocks[index + 1]];
      if (node.dataset.wrap === undefined || !text) return;
      picture.bottom = Math.max(picture.bottom, text.rows?.[0]?.bottom ?? 0);
      if (text.breakBefore) { picture.breakBefore = true; text.breakBefore = false; }
    });
    // An instruction keeps the first line of the answer area under it on its page, the whole area when it is kept whole and both fit a page.
    blocks.forEach((block, index) => {
      const next = blocks[index + 1];
      if (!block.key.startsWith('free:') || !next?.key.startsWith('ans:')) return;
      const last = block.rows?.at(-1)?.top ?? block.top;
      const whole = next.whole && next.bottom + (next.after ?? 0) - last <= body - 1;
      block.keep = whole ? next.bottom + (next.after ?? 0) : next.rows?.[0]?.bottom ?? next.bottom;
    });
    // A head over sub-questions keeps the first one's instruction (and its first row) on its page.
    heads.forEach((index) => {
      const block = blocks[index];
      const next = blocks[index + 1];
      if (!next) return;
      const reach = next.rows?.[0]?.bottom ?? next.bottom;
      if (reach - block.top <= body - 1) block.keep = Math.max(block.keep ?? 0, reach);
    });
    const next = writingPages(paginate(blocks, body, firstBody), writing);
    setPages((current) => (samePages(current, next) ? current : next));
  }, [setup]);
  // After every change, before it is painted; and again when a font or a picture arrives and the flow grows.
  useLayoutEffect(measure);
  useEffect(() => {
    const element = flow.current;
    if (!element) return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    void document.fonts?.ready.then(measure);
    return () => observer.disconnect();
  }, [measure]);

  const count = pages?.length ?? 1;
  useEffect(() => { onPageCount?.(count); }, [count, onPageCount]);
  useEffect(() => { if (pages) onPages?.(pages); }, [pages, onPages]);

  // Until the flow is measured, the whole paper on one sheet.
  const assigned = new Set(pages?.flat().map((key) => readKey(key).key));
  const sheets = pages?.map((keys) => new Map(keys.map((key) => { const { key: block, range } = readKey(key); return [block, range]; }))) ?? [null];
  const room = pageRoom(setup, running.head, running.foot);
  const numbered = numbersShown(setup, sheets.length);
  return (
    <>
      <style>{WRITING_FONT_FACES}{PAPER_CSS}{SHEETS_CSS}{props.edit?.writing ? DRAG_CSS : ''}{props.edit ? EDITABLE_CSS : ''}</style>
      <div ref={ref} className="exam-pages" style={style}>
        {sheets.map((keys, index) => (
          // Where the paper takes writing, a click on its empty space writes there (writeWhereClicked).
          <div key={index} className={className} dir={dir} lang={language} {...sheetLayout}
            style={{
              ...sheetStyle(header, index ? room.top : room.firstTop, room.bottom),
              ...(props.edit?.writing?.pageBreakLabel ? { '--page-break-label': JSON.stringify(props.edit.writing.pageBreakLabel) } : {}),
            } as CSSProperties}
            data-write={props.edit?.writing ? '' : undefined} onMouseDown={props.edit?.writing ? (event) => { keepWritingUntilClick(event); writeWhereClicked(event); } : undefined}>
            <div className="frame" data-frame={setup.frame} aria-hidden />
            <PaperEditing value={props.edit ?? null}>
              <PaperBody {...props} assigned={assigned} pick={keys ? (key) => keys.get(key) ?? null : everything} />
            </PaperEditing>
            {/* After the writing: the first page has the school's header, the others the running one. */}
            {index > 0 && setup.header && <div className="run-head" dir="auto">{setup.header}</div>}
            {setup.footer ? <PageFoot text={setup.footer} number={numbered ? pageNumberText(setup, index, sheets.length) : null} />
              : numbered && <span className="page-no" dir="ltr" aria-hidden>{pageNumberText(setup, index, sheets.length)}</span>}
          </div>
        ))}
      </div>
      <div className="exam-measure" aria-hidden>
        <div ref={flow} className={className} dir={dir} lang={language} {...sheetLayout} style={sheetStyle(header, room.firstTop, room.bottom) as CSSProperties | undefined}>
          <PaperBody {...props} pick={everything} measure />
          {setup.header && <div className="run-head" data-running="head" dir="auto">{setup.header}</div>}
          {setup.footer && <PageFoot text={setup.footer} number={setup.numbers === 'none' ? null : '99 / 99'} measure />}
        </div>
      </div>
    </>
  );
});
