import {
  correctChoicesOf, EXAM_PAPER_LIMITS, EXAM_PAPER_TEXT_SCALE, FREE_CELL_PICTURE, lookPieces, questionRuns, questionText, styledPiecesAt,
  type ExamPaper, type ExamPaperLanguage, type ExamPaperPair, type ExamPaperPart, type ExamPaperQuestion, type ExamPaperRuling, type ExamPaperStyles,
  type FreeBlock, type FreeImageBlock, type FreeTableBlock, type FreeTextBlock, type WritingRun, type WritingStyle,
} from '@sms/contracts';
import { ANSWER_LINE_MM as LINE_MM, CS_MORE, DocxWriter, GREY, mathRun, OVER_ANCHOR_MM, TABLE_PT, type DocxAlign, type DocxBlock, type DocxCell, type DocxParagraph, type DocxRun, type DocxRunStyle } from './docxPackage';
import { lineWidth } from './docxMarks';
import {
  blankAnswers, blankMarks, BOX_BLANK, cellPieces, choiceShown, classifyBank, classifyColumns, formatPoints, isBlankCell,
  headingLanguage, isBoxAnswer, languageDirection, markPieces, matchRowShown, ORDER_LETTERS, partLanguage, partScore, printOrder, problemFlows,
  problemLettered, problemRows, questionNumbers, rowShown, showsPoints, splitBlanks,
  groupPoints, isSubQuestion, isUntitledHead, languageInPart, questionLetters, shownPoints, subQuestionsOf,
} from './examPaperModel';
import { exerciseHeading, exerciseNumber, framedHeading, headThemselves, namedNumber, partNumeral } from './exerciseNames';
import { signatureOfBlocks } from './printedHeader';
import { printedSentences } from './paperEdits';
import { linesUnder, printsBeside } from './linesBeside';
import { pictureUnder } from './pictureLine';
import { besideRoom, PLAIN_LINE_MM, PLAIN_TIGHT } from './questionHead';
import { wrapsText } from './freeImage';
import { cellPictures, mergeAt } from './freeTable';
import { cellFormat, cellWriting } from './tableWriting';
import { listStarts, writingAt } from './paperFreeText';
import { pageSetup, printedImage, type PageSetup } from './paperPage';
import { PAPER_LABELS, type PaperLabels } from './paperLabels';
import { mathPieces } from './paperMath';
import { printedSigns } from './paperCalc';
import { writingPieces } from './writingFormat';
import { WRITING_FONTS } from './writingFonts';
import { writtenFont } from './writtenFont';
import { MM_PER_PT, WORD_COMPACT, indentsOf } from './writingLayout';
import { leftToRight, mathExpressions, mathTokens, type MathPart, type MathToken } from './writingMath';

/**
 * The paper as an editable Word file: the pupil's copy, or the answer key.
 * Written from the paper as it is now, the way the paper prints it: its
 * header, reading text, writing, tables, pictures and answer lines, and its
 * questions, each in the order and the words the paper gives them. What Word
 * cannot hold as the paper draws it (a figure on squares, a chart, a shape,
 * a picture's numbered points) goes in as a picture, and is told. The pupil's
 * copy holds nothing of the key: no answer, no criteria, no correct choice.
 */

/** A picture the browser prepared for the file: its bytes and its size in pixels, for its shape. */
export type ExportPicture = { bytes: Uint8Array; type: 'png' | 'jpeg'; width: number; height: number };

/** What the paper draws itself, made a picture for Word: a figure on squares, a chart, a shape, a picture with its numbered points. */
export type DrawnKind = 'figure' | 'chart' | 'shape' | 'label';

/** A picture the file needs: one of the paper's (a data: URL, the school's logo), or one of its drawings. */
export type ExportSource =
  | { id: string; src: string }
  | { id: string; drawn: DrawnKind; questionId: string };

export const EXPORT_NOTE_KINDS = ['drawn', 'seyes', 'lineNumbers', 'wrapped', 'missingPicture'] as const;
export type ExportNoteKind = (typeof EXPORT_NOTE_KINDS)[number];
export type ExportNote = { kind: ExportNoteKind; near: string };

export type PaperExportOptions = {
  /** The answer key: answers, criteria and correct choices written in, in green. */
  key: boolean;
  pictures: ReadonlyMap<string, ExportPicture>;
  title: string;
  /** The school's logo and the Ministry's emblem, as the paper's header prints them. */
  logo?: string | null;
  ministry?: string | null;
};

/** Pixels a drawing is prepared at, per millimetre of its printed size (paperDocxPictures). */
export const DRAWN_PX_MM = 8;

/** A large Seyès line's height, in millimetres; the paper's text size, in points. */
const SEYES_LARGE_MM = 12;
const BASE_PT = 11.5;
/** A heading of the writing, over the usual size, as the paper draws it. */
const TITLE_SCALE = 1.35;
/** What a power or an index is written against, just before it: a number, a letter or else the one character there; a bracketed group is found by its brackets. */
const SCRIPT_BASE = /(?:\p{Nd}+(?:[.,٫]\p{Nd}+)?|\p{L}|\S)$/u;
const KEY_COLOR = '15803D';
const DOTS = '……';
const LONG_DOTS = '……………………';
const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/u;
const STRONG = /[A-Za-zÀ-ɏ؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/u;

const drawnId = (kind: DrawnKind, questionId: string, key: boolean) => `${kind}:${questionId}${key && (kind === 'figure' || kind === 'chart') ? ':key' : ''}`;

/** Whether a figure or a chart is drawn differently on the key: its answer shapes, its bars drawn in. */
const drawsKey = (question: ExamPaperQuestion) => question.type === 'figure' || (question.type === 'chart' && question.chart === 'draw');

/**
 * Every picture the file of this paper needs, for the browser to prepare
 * before writing it: the paper's own pictures once each, and its drawings.
 */
export function paperExportSources(paper: ExamPaper, key: boolean, extra: { logo?: string | null; ministry?: string | null } = {}): ExportSource[] {
  const sources = new Map<string, ExportSource>();
  const src = (value: string | null | undefined) => { if (value) sources.set(value, { id: value, src: value }); };
  src(extra.ministry);
  src(extra.logo);
  for (const block of paper.freeBlocks ?? []) {
    if (block.kind === 'image') src(block.src);
    else if (block.kind === 'table') for (const picture of block.pictures ?? []) src(picture.src);
  }
  for (const part of paper.parts) {
    for (const question of part.questions) {
      const drawn = (kind: DrawnKind) => { const id = drawnId(kind, question.id, key && drawsKey(question)); sources.set(id, { id, drawn: kind, questionId: question.id }); };
      if (question.type === 'label' && question.image) drawn('label');
      else src(question.image?.src);
      if (question.shape) drawn('shape');
      if (question.type === 'figure') drawn('figure');
      if (question.type === 'chart' && question.pairs.some((pair) => pair.left.trim())) drawn('chart');
      for (const picture of question.linePictures ?? []) src(picture);
      for (const choice of question.choices) src(choice.picture);
      for (const pair of question.pairs) { src(pair.leftPicture); src(pair.rightPicture); }
    }
  }
  return [...sources.values()];
}

/** Where a drawing's picture is found among the prepared ones. */
export const exportDrawnId = (kind: DrawnKind, question: ExamPaperQuestion, key: boolean) => drawnId(kind, question.id, key && drawsKey(question));

type Context = { language: ExamPaperLanguage; rtl: boolean; labels: PaperLabels; size: number; near: string };
/** What goes before and after a question's instruction: its number or a sub-question's letter, and the points printed. */
type QuestionMark = { number?: number; letter?: string; language: ExamPaperLanguage; untitled: boolean; part: ExamPaperPart; points: number; showPoints: boolean; countPoints: boolean };
/** How tall Word's single spacing is, over the letters: a `line` of 1. */
const WORD_SINGLE = 1.15;
/** The room at each side of a cell's words, in millimetres (docxPackage's cell margins). */
const CELL_SIDE_MM = 1.5;
/** The room under a table of the free writing, as the paper leaves it (`--q-gap`). */
const TABLE_GAP_MM = 1.5;
const framedExercise = (block: FreeBlock) => exerciseNumber(framedHeading(block) ?? '') !== null;
/** How far a sub-question is set in under its head, in mm: the number's width. */
const SUB_INDENT = 7.6;

const excerpt = (text: string) => {
  const line = text.replace(/\s+/gu, ' ').trim();
  return line.length > 60 ? `${line.slice(0, 57)}…` : line;
};
/** A paragraph's direction where the paper lets its words decide: its first letter's. */
const startsRtl = (text: string, fallback: boolean) => {
  const first = STRONG.exec(text)?.[0];
  return first ? ARABIC.test(first) : fallback;
};
/** Words' own look over the style of what is around them, `size` the size there. An exact size is the same in Word. */
const inLook = (look: WritingStyle | null | undefined, size: number): DocxRunStyle => (!look ? {} : {
  ...(look.pt ? { size: look.pt, exact: true } : look.size ? { size: size * EXAM_PAPER_TEXT_SCALE[look.size] } : {}),
  ...(look.bold ? { bold: true } : {}),
  ...(look.italic ? { italic: true } : {}),
  ...(look.underline ? { underline: 'single' as const } : {}),
  ...(look.strike ? { strike: true } : {}),
  ...(look.script ? { vertAlign: look.script === 'super' ? 'superscript' as const : 'subscript' as const } : {}),
  ...(look.font ? { font: WRITING_FONTS[look.font].word } : {}),
  ...(look.color ? { color: look.color.toUpperCase() } : {}),
  ...(look.highlight ? { highlight: look.highlight } : {}),
});
/** The column of a statement's « Vrai » « Faux », in millimetres. */
const TRUTH_MM = 52;
/** About how wide runs are on one line, in millimetres, `size` the size of those that say none: estimated, so rather too wide than a line that wraps. */
const runsWidth = (runs: readonly DocxRun[], size: number) => runs.reduce((sum, item) => {
  if ('picture' in item) return sum + item.width;
  const text = 'text' in item ? item.text : 'math' in item ? item.math.replace(/<[^>]+>/gu, '') : '';
  const style: DocxRunStyle = 'text' in item ? item : {};
  const pt = (style.size ?? size) + (style.exact || !ARABIC.test(text) ? 0 : CS_MORE / 2);
  // The estimate is for Times: bold letters and the other fonts are wider.
  return sum + lineWidth([{ text, pt }]) * MM_PER_PT * (style.bold ? 1.08 : 1) * (style.font ? 1.15 : 1);
}, 0);
const run = (text: string, style: DocxRunStyle = {}): DocxRun => ({ text, ...style, ...(ARABIC.test(text) ? { rtl: true } : {}) });

/** Letters, or a calculation: what gives a line its own direction. One set right to left without any, « ① …… ② …… », runs that way in Word too. */
const WORDED = /[\p{L}+×÷=*−]/u;
/** What an exercise's title is drawn on, as Word writes it. */
const titleBox = ({ titleBox: box }: ExamPaperPart): Pick<DocxParagraph, 'shading' | 'lines'> => ({
  ...(box?.shading ? { shading: box.shading.toUpperCase() } : {}), ...(box?.lines ? { lines: box.lines } : {}),
});

class PaperExport {
  private readonly writer = new DocxWriter();
  readonly notes: ExportNote[] = [];
  /** The font of words that say none, under School's header (`writtenFont`); undefined: the paper's own. */
  private own?: string;
  private readonly placed = new Map<string, number>();
  private readonly paper: ExamPaper;
  private readonly key: boolean;
  private readonly options: PaperExportOptions;
  private readonly pointed: boolean;
  private bullets = 0;
  private readonly setup: PageSetup;
  /** The writing's width on the paper's page, in millimetres. */
  private readonly width: number;

  constructor(paper: ExamPaper, options: PaperExportOptions) {
    this.paper = paper;
    this.key = options.key;
    this.options = options;
    this.pointed = showsPoints(paper);
    this.setup = pageSetup(paper.header);
    this.width = this.setup.textWidth;
  }

  private note(kind: ExportNoteKind, near: string) {
    this.notes.push({ kind, near });
  }

  // ---- Pictures --------------------------------------------------------------------------

  /** A prepared picture, `width` mm wide (at most `height` mm high); null, and told, when it could not be prepared. */
  private picture(id: string, width: number, near: string, height?: number, ratio?: number): DocxRun | null {
    const found = this.options.pictures.get(id);
    if (!found || !found.width || !found.height) { this.note('missingPicture', near); return null; }
    let shown = Math.min(width, this.width);
    // As wide for its height as the paper shows it, when it says so: a teacher may have flattened it.
    let tall = ratio ? shown / ratio : (shown * found.height) / found.width;
    if (height && tall > height) { shown = (shown * height) / tall; tall = height; }
    let index = this.placed.get(id);
    if (index === undefined) { index = this.writer.picture({ bytes: found.bytes, type: found.type }); this.placed.set(id, index); }
    return { picture: index, width: shown, height: tall };
  }

  private pictureParagraph(id: string, width: number, align: DocxAlign, context: Context): DocxParagraph[] {
    // Never taller than a page holds, as an ordinary picture.
    const picture = this.picture(id, width, context.near, this.setup.pictureHeight);
    return picture ? [{ kind: 'p', runs: [picture], align, rtl: context.rtl, after: 3 }] : [];
  }

  /** A drawing of the paper's as a picture, at its own size: told, since Word holds it as a picture only. */
  private drawn(kind: DrawnKind, question: ExamPaperQuestion, context: Context, width = this.width): DocxParagraph[] {
    const id = exportDrawnId(kind, question, this.key);
    const found = this.options.pictures.get(id);
    if (found) this.note('drawn', context.near);
    // Drawings come at their printed size: millimetres from their pixels at the scale they were drawn.
    const size = found ? Math.min(width, found.width / DRAWN_PX_MM) : width;
    return this.pictureParagraph(id, size, 'center', context);
  }

  // ---- Words -------------------------------------------------------------------------------

  /** Words as the paper prints a question's: fractions stacked (one of Word's equations), m², dm³ raised, × between numbers. */
  private mathText(text: string, style: DocxRunStyle, operation = false): DocxRun[] {
    return mathPieces(printedSigns(text, operation)).flatMap((piece): DocxRun[] => {
      if (typeof piece === 'string') return piece ? [run(piece, style)] : [];
      if ('fraction' in piece) return [{ math: `<m:f><m:num>${mathRun(piece.fraction[0], style)}</m:num><m:den>${mathRun(piece.fraction[1], style)}</m:den></m:f>` }];
      return [run(piece.unit, style), run(piece.power, { ...style, vertAlign: 'superscript' })];
    });
  }

  /** A piece of a question's words, standing at `from` of them, in their looks. */
  private styled(text: string, from: number, looks: readonly WritingRun[], style: DocxRunStyle, math: 'text' | 'operation' | 'none' = 'text'): DocxRun[] {
    return lookPieces(text, from, looks).flatMap((piece) => {
      const worn = { ...style, ...inLook(piece.style, style.size ?? BASE_PT) };
      return math === 'none' ? [run(piece.text, worn)] : this.mathText(piece.text, worn, math === 'operation');
    });
  }

  /** A text of the question by its name (paperTexts), in its looks: as the paper prints it, without the spaces around it. */
  private words(question: ExamPaperQuestion, at: string, style: DocxRunStyle, math: 'text' | 'operation' | 'none' = 'text'): DocxRun[] {
    const text = questionText(question, at) ?? '';
    return text.trim() ? this.styled(text.trim(), text.length - text.trimStart().length, questionRuns(question, at), style, math) : [];
  }

  private keyRun = (text: string, context: Context): DocxRun => run(text, { color: KEY_COLOR, bold: true, size: context.size });

  /** An answer of the key's, in green unless its own look says otherwise. */
  private keyWords = (question: ExamPaperQuestion, at: string, context: Context): DocxRun[] => this.words(question, at, { color: KEY_COLOR, bold: true, size: context.size }, 'none');

  private paragraph(runs: DocxRun[], context: Context, extra: Partial<DocxParagraph> = {}): DocxParagraph {
    const { own } = this;
    return { kind: 'p', runs: own ? runs.map((item) => ('text' in item && !item.font ? { ...item, font: own } : item)) : runs, rtl: context.rtl, ...extra };
  }

  private points(value: number, language: ExamPaperLanguage) {
    return `(${PAPER_LABELS[language].points(formatPoints(value, language))})`;
  }

  /** A paper numbered as typed (`numberStyle: 'plain'`): how tall its lines are, over their letters, and the room under a question, in points; both as PAPER_CSS sets them. */
  private get plain() { return this.paper.header.numberStyle === 'plain'; }
  private get tightness() { return { compact: PLAIN_TIGHT.line, normal: 1.5, airy: 1.7 }[this.paper.header.spacing ?? 'normal']; }
  private get gap() { return { compact: 1.4, normal: 1.4, airy: 17 }[this.paper.header.spacing ?? 'normal']; }

  /** An exercise's name there: underlined, on no band. */
  private plainTitle(words: string, points: string, context: Context, box: ReturnType<typeof titleBox>) {
    return this.paragraph([run(words, { bold: true, underline: 'single', size: context.size }), ...(points ? [run(` ${points}`, { bold: true, size: context.size })] : [])], context, { keepNext: true, before: 5.7, after: 1.4, line: this.tightness / WORD_SINGLE, ...box });
  }

  /** Lines to write on: dotted, or ruled for a Seyès ruling (told: Word draws its lines, not its squares). The key's words on the first. */
  private lines(count: number, ruling: ExamPaperRuling | undefined, context: Context, first?: DocxRun[], keep = false): DocxParagraph[] {
    if (count <= 0) return [];
    const seyes = ruling === 'seyes' || ruling === 'seyes_large';
    if (seyes) this.note('seyes', context.near);
    return Array.from({ length: count }, (_, index) => this.paragraph(index === 0 && first ? first : [], context, {
      exact: ruling === 'seyes_large' ? SEYES_LARGE_MM : seyes || !this.plain ? LINE_MM : PLAIN_LINE_MM, ruled: seyes ? 'single' : 'dotted', after: 0,
      answer: ruling ?? 'dotted', ...(keep && index < count - 1 ? { keepNext: true } : {}),
    }));
  }

  /** Items several to a line: a table without borders, `columns` wide, read row by row. */
  private grid(items: DocxBlock[][], columns: number, context: Context, indent = 0): DocxBlock[] {
    if (!items.length) return [];
    const width = (this.width - indent) / columns;
    const rows: DocxCell[][] = [];
    for (let at = 0; at < items.length; at += columns) {
      const row = items.slice(at, at + columns).map((blocks) => ({ blocks }));
      while (row.length < columns) row.push({ blocks: [] });
      rows.push(row);
    }
    return [{ kind: 'table', rows, widths: Array.from({ length: columns }, () => width), borders: 'none', rtl: context.rtl, cantSplit: true }];
  }

  // ---- The header --------------------------------------------------------------------------

  private header(context: Context): DocxBlock[] {
    const { header, language } = this.paper;
    const { labels } = context;
    const classTest = header.kind === 'continuous';
    const chips = classTest ? [] : [
      header.level,
      header.session && `${labels.session} : ${header.session}`,
      header.duration && `${labels.duration} : ${header.duration}`,
      header.coefficient?.trim() && `${labels.coefficient} : ${header.coefficient.trim()}`,
    ].filter((chip): chip is string => Boolean(chip?.trim()));
    const line = classTest
      ? header.session.trim() || labels.kinds.continuous
      : header.kind === 'provincial' ? `${labels.kinds.provincial} ${labels.certificate}` : labels.kinds[header.kind];
    const side = (image: string | null | undefined, note: string): DocxBlock[] => {
      const picture = image ? this.picture(image, 26, '', 24) : null;
      return [
        ...(picture ? [this.paragraph([picture], context, { align: 'center' })] : []),
        ...(note.trim() ? [this.paragraph([run(note, { size: 8.5 })], context, { align: 'center' })] : []),
      ];
    };
    const middle: DocxBlock[] = [
      ...(header.officialTitle?.length
        ? header.officialTitle.map((each) => this.paragraph([run(each, { bold: true, size: 13 })], { ...context, rtl: startsRtl(each, false) }, { align: 'center', after: 0 }))
        : [
          this.paragraph([run(classTest && header.level.trim() ? `${line} – ${header.level.trim()}` : line, { bold: true, size: 9.5 })], context, { align: 'center' }),
          this.paragraph([run(header.subject.trim() || DOTS, { bold: true, size: 17 })], context, { align: 'center', after: 0 }),
        ]),
      ...(classTest && header.component.trim() ? [this.paragraph([run(header.component, { bold: true, size: 12.5 })], context, { align: 'center' })] : []),
      ...(chips.length ? [this.paragraph([run(chips.join('   ·   '), { size: 8.5 })], context, { align: 'center' })] : []),
    ];
    const top: DocxBlock = {
      kind: 'table', widths: [44, this.width - 88, 44], borders: 'none', rtl: context.rtl, rows: [[
        { blocks: side(this.options.ministry, !classTest && header.direction.trim() ? `${labels.direction} : ${header.direction}` : ''), align: 'center' },
        { blocks: middle, align: 'center' },
        { blocks: side(this.options.logo, this.options.logo ? '' : header.school), align: 'center' },
      ]],
    };
    const blank = (label: string) => run(`${label} : ${LONG_DOTS}${DOTS}`, { size: 10 });
    const compact = this.paper.freeBlocks?.some(framedExercise);
    const strip: DocxBlock = {
      kind: 'table', widths: [this.width - 46, 46], borders: 'all', rtl: context.rtl, rows: [[
        { blocks: [this.paragraph(classTest
          ? [blank(labels.name), run('    '), blank(labels.classroom)]
          : [blank(labels.pupil), run('    '), blank(labels.examNumber)], context, { before: 6 })], align: 'bottom' },
        { blocks: compact ? [
          this.paragraph([run(labels.mark + ' ', { bold: true, size: 10 }), run(`${DOTS} / ${formatPoints(header.totalPoints, language)}`, { bold: true, size: 11 })], context, { align: 'center', after: 0 }),
        ] : [
          this.paragraph([run(labels.mark, { bold: true, size: 10 })], context, { align: 'center' }),
          this.paragraph([run(`${DOTS} / ${formatPoints(header.totalPoints, language)}`, { bold: true, size: 11 })], context, { align: 'center' }),
        ], align: 'center' },
      ]],
    };
    if (!compact) return [top, this.paragraph([], context, { after: 0 }), strip, this.paragraph([], context)];
    // Word inserts a full line between tables unless the separator has an explicit height.
    const gap = this.paragraph([], context, { exact: TABLE_GAP_MM, after: 0 });
    return [top, gap, strip, gap];
  }

  // ---- The reading text --------------------------------------------------------------------

  private readingText(context: Context): DocxBlock[] {
    const { text } = this.paper;
    if (text.none || !text.body.trim()) return [];
    if (text.lineNumbers) this.note('lineNumbers', excerpt(text.body));
    const styles: ExamPaperStyles = { bold: text.bold, italic: text.italic, underline: text.underline };
    let from = 0;
    const body = text.body.split('\n').map((line) => {
      const runs = styledPiecesAt(line, from, styles).map((piece) => run(piece.text, {
        size: context.size, ...(piece.bold ? { bold: true } : {}), ...(piece.italic ? { italic: true } : {}), ...(piece.underline ? { underline: 'single' as const } : {}),
      }));
      from += line.length + 1;
      return this.paragraph(runs, { ...context, rtl: startsRtl(line, context.rtl) }, { align: 'justify', line: 1.4 });
    });
    return [
      this.paragraph([run(context.labels.instruction, { italic: true, size: 10.5, color: '374151' })], context),
      { kind: 'table', widths: [this.width], borders: 'all', rtl: context.rtl, rows: [[{ blocks: body, shading: 'FAFAFA' }]] },
      this.paragraph([], context),
    ];
  }

  // ---- Free writing ------------------------------------------------------------------------

  private free(partId: string | null, beforeQuestionId: string | null, context: Context): DocxBlock[] {
    const part = this.paper.parts.find((item) => item.id === partId);
    const language = part ? partLanguage(part, this.paper.language) : this.paper.language;
    const own = { ...context, language, rtl: languageDirection(language) === 'rtl' };
    let over: DocxRun[] = [];
    return writingAt(this.paper, partId, beforeQuestionId).flatMap((block, index, all) => {
      const next = all[index + 1];
      if (block.kind === 'image' && block.over && block.inset) {
        const picture = this.freePicture(block, own.near);
        if (picture) over.push({ ...picture, over: { layer: block.over, x: (block.inset.left / 100) * this.width, y: block.inset.top } });
        // Anchored in the first paragraph of the words it stands over, with any other over them; or in one of its own.
        if (!over.length || next?.kind === 'text' || (next?.kind === 'image' && next.over)) return [];
        const runs = over;
        over = [];
        return [{ kind: 'p' as const, runs, align: 'left' as const, rtl: false, exact: OVER_ANCHOR_MM, before: 0, after: 0 }];
      }
      // A picture beside text is anchored in that text's first paragraph.
      if (wrapsText(block, all[index + 1])) return [];
      const before = all[index - 1];
      const written = block.kind === 'text' && wrapsText(before, block) ? this.besidePicture(before, block, own) : this.freeBlock(block, own);
      const [first] = written;
      if (over.length && first?.kind === 'p') { first.runs.unshift(...over); over = []; }
      // An empty line that only begins a table's page is the break: at its full height, the last line of a full page goes over to one of its own.
      const last = written.at(-1);
      if (next?.kind === 'table' && last?.kind === 'p' && last.pageBreakBefore && !last.runs.length) { last.exact = TABLE_GAP_MM; delete last.line; }
      return written;
    });
  }

  /** A picture of the writing, what is cut from it left out of sight, as on the paper. */
  private freePicture(image: FreeImageBlock, near: string) {
    const width = (printedImage(image, this.setup).width / 100) * this.width;
    const found = this.picture(image.src, width, near, this.setup.pictureHeight, image.crop ? undefined : image.ratio);
    if (!found || !('picture' in found)) return null;
    const look = { ...(image.foot && !image.wrap ? { foot: image.align } : {}), ...(image.border ? { border: image.border } : {}) };
    return image.crop ? { ...found, ...look, width, height: width / image.ratio, crop: image.crop } : { ...found, ...look };
  }

  private besidePicture(image: FreeImageBlock, text: FreeTextBlock, context: Context): DocxBlock[] {
    const paragraphs = this.writing(text, context);
    const near = excerpt(text.paragraphs.join(' '));
    const picture = this.freePicture(image, near);
    if (!picture || image.align === 'center') return paragraphs;
    this.note('wrapped', near);
    paragraphs[0].runs.unshift({ ...picture, wrap: image.align });
    // Words too few to pass the picture: what follows still begins under it. Their lines are estimated, Word laying them out.
    const room = this.width - picture.width - 4;
    const lines = text.paragraphs.join('\n').split('\n').reduce((sum, line) => sum + Math.max(1, Math.ceil((line.length * context.size * 0.17) / room)), 0);
    if (lines * context.size * 0.5 < picture.height) paragraphs[paragraphs.length - 1].runs.push({ clear: true });
    return paragraphs;
  }

  private freeBlock(block: FreeBlock, context: Context): DocxBlock[] {
    if (block.kind === 'image') {
      const picture = this.freePicture(block, context.near);
      if (!picture) return [];
      // One that stands freely: Word's indent from the left, and the room over it in points.
      return [block.inset
        ? { kind: 'p', runs: [picture], align: 'left', rtl: false, indent: (block.inset.left / 100) * this.width, before: (block.inset.top * 72) / 25.4, after: 3 }
        : { kind: 'p', runs: [picture], align: block.align, rtl: context.rtl, after: 3 }];
    }
    if (block.kind === 'lines') {
      if (block.ruling !== 'box') return this.lines(block.count, block.ruling, context, undefined, block.keep);
      return [{ kind: 'table', widths: [this.width], borders: 'all', rtl: context.rtl, rowHeight: block.count * LINE_MM, rows: [[{ blocks: [this.paragraph([], context, { answer: 'box', after: 0, ...(block.keep ? { keepNext: true } : {}) })] }]] }, this.paragraph([], context, { after: 0 })];
    }
    if (block.kind === 'table') {
      const columns = block.align.length;
      const framed = framedExercise(block);
      const { placement } = block;
      // Its columns run the paper's way, as on the sheet, in a part written in the other language too.
      const rtl = languageDirection(this.paper.language) === 'rtl';
      const wide = (this.width * (placement?.width ?? 100)) / 100;
      const widths = block.align.map((_, column) => (wide * (block.widths?.[column] ?? 100 / columns)) / 100);
      return [{
        kind: 'table', widths,
        borders: block.borders ?? 'all', rtl, header: block.header, rowHeights: block.heights,
        // Word counts a table's indent from the side its columns begin.
        ...(placement ? { indent: (this.width * (rtl ? 100 - placement.left - placement.width : placement.left)) / 100, padding: placement.padding } : {}),
        ...(placement?.boxes ? { boxes: placement.boxes } : {}), ...(block.look ? { look: block.look } : {}),
        rows: block.rows.map((row, index) => row.flatMap((_, column) => {
          const merge = mergeAt(block, index, column);
          // A merged cell is written once a row: its words in the first, the rows under it going on.
          if (merge && merge.column !== column) return [];
          const top = merge ?? { row: index, column };
          const shade = block.shading?.find((item) => item.row === top.row && item.column === top.column)?.color.toUpperCase();
          const own = block.cellLooks?.find((item) => item.row === top.row && item.column === top.column);
          const vertical = own?.vertical ?? block.look?.vertical ?? (placement?.middle || placement?.boxes ? 'middle' : 'top');
          return [{
            shading: shade ?? (block.header && index === 0 && !block.look ? GREY : undefined),
            ...(vertical === 'top' ? {} : { align: vertical === 'middle' ? 'center' as const : vertical }),
            // Of a merged cell, each row has its sides, its first the line over it and its last the one under it.
            ...(own?.lines ? { lines: { ...own.lines, ...(index > top.row ? { top: null } : {}), ...(merge && index < merge.row + merge.rows - 1 ? { bottom: null } : {}) } } : {}),
            span: merge && merge.columns > 1 ? merge.columns : undefined,
            vMerge: merge && merge.rows > 1 ? (merge.row === index ? 'restart' as const : 'continue' as const) : undefined,
            blocks: this.cell(block, { row: index, column }, context, framed, widths.slice(column, column + (merge?.columns ?? 1)).reduce((sum, width) => sum + width, 0)),
          }];
        })),
      // The line Word needs after a table is as high as the room the paper leaves there, not a line of words.
      }, this.paragraph([], context, { exact: TABLE_GAP_MM, after: 0 })];
    }
    return this.writing(block, context);
  }

  /** A table's cell, `width` millimetres wide: its words, its pictures over or under them on a line of their own. */
  private cell(table: FreeTableBlock, at: { row: number; column: number }, context: Context, framed: boolean, width: number): DocxParagraph[] {
    const align = table.align[at.column];
    // Framed exercises use single spacing in Word. Its default 1.25 also
    // adds a quarter of an inline picture's height as empty space.
    const words = this.writing(cellWriting(table, at), { ...context, size: TABLE_PT }, { align, bold: table.header && at.row === 0, framed });
    const pictures = cellPictures(table, at);
    if (!pictures.length) return words;
    const line = (below: boolean): DocxParagraph[] => {
      const shown = pictures.filter((picture) => Boolean(picture.below) === below);
      const runs = shown.flatMap((picture) => this.picture(picture.src, Math.min(picture.width, width - 2 * CELL_SIDE_MM), excerpt(table.rows[at.row][at.column]) || context.near, FREE_CELL_PICTURE.height, picture.ratio) ?? []);
      return runs.length ? [this.paragraph(runs, context, { align: shown[0].align ?? align, after: 0, ...(framed ? { line: 1 } : {}) })] : [];
    };
    // Without words of its own, only a cell formatted for those to come keeps a line for them.
    return [...line(false), ...(table.rows[at.row][at.column] || cellFormat(table, at) ? words : []), ...line(true)];
  }

  /** Writing as typed: its paragraphs' formatting, lists, page breaks and points, its mathematics as Word's own. `cell`: a table's cell, over its column's look. */
  private writing(block: FreeTextBlock, context: Context, cell?: { align: DocxAlign; bold: boolean; framed: boolean }): DocxParagraph[] {
    const layouts = new Map(block.layout?.map(({ index, ...layout }) => [index, layout]));
    let number = listStarts(this.paper).get(block.id) ?? 0;
    let list = 0;
    let next = 0;
    return block.paragraphs.map((paragraph, index) => {
      const layout = layouts.get(index) ?? {};
      const start = next;
      next += paragraph.length + 1;
      if (layout.list === 'number') {
        if (number === 0 || !list) list = this.writer.list(false, number + 1);
        number += 1;
      } else {
        number = 0;
        list = 0;
      }
      if (layout.list === 'bullet' && !this.bullets) this.bullets = this.writer.list(true);
      const scale = layout.title ? TITLE_SCALE : 1;
      const rtl = layout.direction ? layout.direction === 'rtl' : startsRtl(paragraph, context.rtl);
      const runs = this.writingRuns(block, paragraph, start, context.size * scale, Boolean(layout.title || cell?.bold), rtl, layout.direction === 'rtl');
      const indents = indentsOf(layout);
      if (layout.points && !layout.pointsWritten && this.pointed) runs.push(run(` ${this.points(layout.points, context.language)}`, { size: context.size, bold: true, points: true }));
      return this.paragraph(runs, { ...context, rtl }, {
        ...(layout.title ? { title: true } : {}),
        ...(layout.direction === 'ltr' ? { ltr: true } : {}),
        ...(layout.align ?? cell ? { align: layout.align ?? cell?.align } : {}),
        ...(layout.pageBreak ? { pageBreakBefore: true } : {}),
        ...(layout.keepNext ? { keepNext: true } : {}),
        ...(layout.list === 'number' ? { list } : layout.list === 'bullet' ? { list: this.bullets } : {}),
        // Said exactly, Word's own: a multiple of its line, or an exact height.
        ...(layout.lineSpacing ? ('pt' in layout.lineSpacing ? { exact: layout.lineSpacing.pt * MM_PER_PT } : { line: layout.lineSpacing.lines })
          : layout.spacing ? { line: layout.spacing === 'compact' ? WORD_COMPACT : layout.spacing === 'airy' ? 2 : 1.5 } : cell?.framed ? { line: 1 } : {}),
        ...(indents.start ? { indent: indents.start * MM_PER_PT } : {}),
        ...(indents.end ? { indentEnd: indents.end * MM_PER_PT } : {}),
        ...(indents.firstLine && !layout.list ? { firstLine: indents.firstLine * MM_PER_PT } : {}),
        ...(layout.tabs?.length ? { tabs: layout.tabs.map((stop) => ({ ...stop, at: stop.at * MM_PER_PT })) } : {}),
        ...(layout.shading ? { shading: layout.shading.toUpperCase() } : {}),
        ...(layout.lines ? { lines: layout.lines } : {}),
        ...(layout.before !== undefined ? { before: layout.before } : {}),
        // None but its own, a heading's from its style: the paper sets its paragraphs one under the other.
        ...(layout.after !== undefined ? { after: layout.after } : layout.title && !cell ? {} : { after: 0 }),
      });
    });
  }

  /** A paragraph's words in their formatting, each of its mathematical expressions as one of Word's equations. `set`: the teacher chose its direction. */
  private writingRuns(block: FreeTextBlock, paragraph: string, start: number, size: number, title: boolean, rtl: boolean, set: boolean): DocxRun[] {
    const pieces = writingPieces(block, { start, end: start + paragraph.length });
    const styleAt = (at: number): DocxRunStyle => {
      const piece = pieces.find((item) => item.start <= start + at && start + at < item.end);
      return {
        // An exact size is the same in Word; a heading's 1.35 does not scale it, as on the paper.
        size, ...(title ? { bold: true } : {}), ...inLook(piece, size),
      };
    };
    const arabic = rtl && (ARABIC.test(paragraph) || (set && !WORDED.test(paragraph)));
    /** Signs, numbers or Latin words in a line of Arabic take their sides from it, as on the paper; room to write in has none. */
    const follows = (words: string) => arabic && !ARABIC.test(words) && !/^[\s.…_]*$/u.test(words);
    // The characters `from` to `to`, a run for each formatting.
    const plain = (from: number, to: number, extra: DocxRunStyle = {}): DocxRun[] => {
      const out: DocxRun[] = [];
      let at = from;
      while (at < to) {
        const piece = pieces.find((item) => item.end > start + at);
        const end = Math.min(to, piece ? piece.end - start : to);
        const words = paragraph.slice(at, end);
        out.push(run(words, { ...styleAt(at), ...(follows(words) ? { follows: true } : {}), ...extra }));
        at = end;
      }
      return out;
    };
    // An operand's characters in an equation, each in its own formatting: a bold last digit of « x^12 » stays bold.
    const mathRuns = (from: number, to: number) => {
      let out = '';
      let at = from;
      while (at < to) {
        const piece = pieces.find((item) => item.end > start + at);
        const end = Math.min(to, piece ? piece.end - start : to);
        out += mathRun(paragraph.slice(at, end), styleAt(at));
        at = end;
      }
      return out;
    };
    const operand = (part: MathPart) => (part.grouped ? equation(part.start + 1, part.end - 1, part.inner) : mathRuns(part.start, part.end));
    /** The characters `from` to `to` as the inside of one equation, the mathematics in them Word's own. */
    const equation = (from: number, to: number, tokens: readonly MathToken[]): string => {
      const atoms: { from: number; to: number; math: string }[] = [];
      for (const token of tokens) {
        if (token.start < from || token.end > to) continue;
        if (token.kind === 'fraction') {
          atoms.push({ from: token.start, to: token.end, math: `<m:f><m:num>${operand(token.num)}</m:num><m:den>${operand(token.den)}</m:den></m:f>` });
        } else if (token.kind === 'root') {
          const degree = { '∛': '3', '∜': '4' }[paragraph[token.start]] ?? '';
          atoms.push({ from: token.start, to: token.end, math: `<m:rad><m:radPr>${degree ? '' : '<m:degHide m:val="1"/>'}</m:radPr><m:deg>${degree ? mathRun(degree, styleAt(token.start)) : ''}</m:deg><m:e>${operand(token.radicand)}</m:e></m:rad>` });
        } else {
          // Word's own power or index, its base and its script kept apart: read back as typed (« 2^x » never « 2x »).
          const base = scriptBase(from, token.start, tokens, atoms);
          if (!base) continue;
          const [name, script, part] = token.kind === 'power' ? ['sSup', 'sup', token.exponent] as const : ['sSub', 'sub', token.index] as const;
          while (atoms.length && atoms[atoms.length - 1].from >= base.from) atoms.pop();
          atoms.push({ from: base.from, to: token.end, math: `<m:${name}><m:e>${base.math}</m:e><m:${script}>${operand(part)}</m:${script}></m:${name}>` });
        }
      }
      let out = '';
      let last = from;
      for (const atom of atoms) { out += mathRuns(last, atom.from) + atom.math; last = atom.to; }
      return out + mathRuns(last, to);
    };
    /** What the script at `at` is written against: the fraction, root or power just before it, a bracketed group, a number or a letter. */
    const scriptBase = (from: number, at: number, tokens: readonly MathToken[], atoms: readonly { from: number; to: number; math: string }[]) => {
      const previous = atoms.at(-1);
      if (previous?.to === at) return { from: previous.from, math: previous.math };
      if (paragraph[at - 1] === ')') {
        let depth = 0;
        for (let open = at - 1; open >= from; open--) {
          if (paragraph[open] === ')') depth++;
          else if (paragraph[open] === '(' && --depth === 0) return { from: open, math: `<m:d><m:e>${equation(open + 1, at - 1, tokens)}</m:e></m:d>` };
        }
      }
      const start = Math.max(from, previous?.to ?? from);
      const length = SCRIPT_BASE.exec(paragraph.slice(start, at))?.[0].length ?? 0;
      return length ? { from: at - length, math: mathRuns(at - length, at) } : null;
    };

    const tokens = mathTokens(paragraph);
    // One equation for each expression, its signs and operands in it: edited in Word as one, and in its own order in an Arabic line.
    const written = rtl ? leftToRight(paragraph) : [];
    const whole = [...written, ...mathExpressions(paragraph).filter((item) => item.drawn && !written.some((line) => item.start < line.end && line.start < item.end))];
    for (const token of tokens) {
      if (whole.some((item) => item.start <= token.start && token.end <= item.end)) continue;
      const last = whole.find((item) => item.end === token.start);
      if (last) { last.end = token.end; continue; }
      const base = token.kind === 'power' || token.kind === 'index' ? SCRIPT_BASE.exec(paragraph.slice(0, token.start))?.[0].length ?? 0 : 0;
      whole.push({ start: token.start - base, end: token.end, drawn: true });
    }
    whole.sort((a, b) => a.start - b.start);
    const runs: DocxRun[] = [];
    let last = 0;
    for (const { start: from, end: to, drawn } of whole) {
      runs.push(...plain(last, from));
      const alone = tokens.find((token) => token.start === from);
      if (!drawn) {
        // Signs and numbers alone stay words, in a run of their own that Word orders from left to right.
        runs.push(...plain(from, to, { follows: false }));
      } else if (alone && (alone.kind === 'power' || alone.kind === 'index')) {
        // Nothing to raise it from: the words alone, raised or lowered.
        const part = alone.kind === 'power' ? alone.exponent : alone.index;
        const [a, b] = part.grouped ? [part.start + 1, part.end - 1] : [part.start, part.end];
        runs.push(...plain(a, b, { vertAlign: alone.kind === 'power' ? 'superscript' : 'subscript' }), ...plain(part.end, to));
      } else runs.push({ math: equation(from, to, tokens) });
      last = to;
    }
    runs.push(...plain(last, paragraph.length));
    return runs;
  }

  // ---- Questions ---------------------------------------------------------------------------

  private question(question: ExamPaperQuestion, mark: QuestionMark): DocxBlock[] {
    const { number, language } = mark;
    const scale = EXAM_PAPER_TEXT_SCALE[question.textSize ?? this.paper.header.textSize ?? 'normal'];
    const context: Context = {
      language, rtl: languageDirection(language) === 'rtl', labels: PAPER_LABELS[language], size: BASE_PT * scale,
      near: `${number ?? ''}. ${excerpt(question.prompt.split('\n')[0] ?? '')}`.trim(),
    };
    const media = (): DocxBlock[] => (question.type === 'label' ? [] : [
      ...(pictureUnder(question) === null ? this.ownPicture(question, context) : []),
      ...(question.shape ? this.drawn('shape', question, context) : []),
    ]);
    const blocks: DocxBlock[] = [
      ...this.prompt(question, mark, context),
      ...(question.mediaPlace !== 'after' ? media() : []),
      ...this.answer(question, context),
      ...(question.mediaPlace === 'after' ? media() : []),
      ...Array.from({ length: question.spaceAfter ?? 0 }, () => this.paragraph([], context, { exact: LINE_MM, after: 0 })),
    ];
    // As tight as the paper prints it: Word's own room under each paragraph would take pages the writing did not.
    if (this.plain) {
      blocks.forEach((block, at) => {
        if (block.kind === 'p') blocks[at] = { ...block, before: block.tabs ? block.before : 0, after: at === blocks.length - 1 ? this.gap : 0, ...(block.exact || block.line ? {} : { line: this.tightness / WORD_SINGLE }) };
      });
    }
    const first = blocks[0];
    if (question.pageBreak && first?.kind === 'p') first.pageBreakBefore = true;
    // A sub-question is set in under its head, as on the paper.
    return mark.letter ? blocks.map((block) => (block.kind === 'p' ? { ...block, indent: (block.indent ?? 0) + SUB_INDENT } : block)) : blocks;
  }

  /** The question's picture, in a paragraph of its own. */
  private ownPicture({ image }: ExamPaperQuestion, context: Context) {
    return image ? this.pictureParagraph(image.src, (image.width / 100) * this.width, 'center', context) : [];
  }

  /** The instruction, its first line bold (and underlined on a class test, but for a sub-question's or one under its exercise's name), its number before it and its points after it. */
  private prompt(question: ExamPaperQuestion, mark: QuestionMark, context: Context): DocxBlock[] {
    const styles = questionRuns(question, 'prompt');
    const lines = question.prompt.split('\n');
    const answers = this.key && question.type === 'fill_blank' ? blankAnswers(question) : [];
    const points = this.pointed && mark.showPoints ? run(` ${this.points(mark.points, context.language)}`, { bold: true, size: context.size, points: mark.countPoints }) : null;
    const named = mark.letter || mark.number === undefined ? null : exerciseHeading(this.paper, mark.part, question, mark.number, context.language);
    const underlined = this.paper.header.kind === 'continuous' && !mark.letter && !named && !this.plain;
    // A head without a title: its name or number and its points, its sub-questions right under it.
    if (mark.untitled) return [this.paragraph([run(named ?? `${mark.number}.`, { bold: true, size: context.size, ...(named ? { underline: 'single' as const } : {}) }), ...(points ? [points] : [])], context, { keepNext: true, before: 4 })];
    // « Exercice 2 : » on a line of its own, underlined, its question kept under it.
    const name = named ? [this.paragraph([run(named, { bold: true, underline: 'single', size: context.size })], context, { keepNext: true, before: 4 })] : [];
    const label = named ? '' : mark.letter ? `${mark.letter}) ` : mark.number !== undefined && namedNumber(question.prompt) === null ? `${mark.number}${this.plain ? ')' : '.'} ` : '';
    const lead = label ? [run(label, { bold: true, size: context.size })] : [];
    if (!question.prompt.trim()) return [...name, this.paragraph([...lead, run(LONG_DOTS, { size: context.size }), ...(points ? [points] : [])], context, { keepNext: true })];
    let from = 0;
    let blank = 0;
    const printed = lines.map((line, index) => {
      const lineFrom = from;
      from += line.length + 1;
      const base: DocxRunStyle = { size: context.size, ...(index === 0 && !this.plain ? { bold: true, ...(underlined ? { underline: 'single' as const } : {}) } : {}) };
      const runs: DocxRun[] = [];
      if (question.type === 'mark') {
        // Each word to mark prints plain; on the key, marked in green: underlined, or circled (a double line here).
        let at = lineFrom;
        markPieces(line).forEach((piece, position) => {
          const marked = position % 2 === 1;
          if (marked) at += 1;
          const style = marked && this.key && piece.trim() ? { ...base, color: KEY_COLOR, underline: question.mark === 'circle' ? 'double' as const : 'single' as const } : base;
          runs.push(...this.styled(piece, at, styles, style));
          at += piece.length + (marked ? 1 : 0);
        });
      } else if (question.type === 'fill_blank') {
        const pieces = splitBlanks(line);
        const marks = blankMarks(line);
        let at = lineFrom;
        pieces.forEach((piece, position) => {
          runs.push(...this.styled(piece, at, styles, base));
          at += piece.length + (marks[position]?.length ?? 0);
          if (position < pieces.length - 1) {
            const answer = answers[blank]?.trim();
            blank += 1;
            const box = marks[position] === BOX_BLANK;
            runs.push(answer ? run(` ${answer} `, { color: KEY_COLOR, bold: true, underline: 'dotted', size: context.size }) : run(box ? ' ☐ ' : ` ${LONG_DOTS} `, { size: context.size }));
          }
        });
      } else {
        runs.push(...this.styled(line, lineFrom, styles, base));
      }
      const picture = question.linePictures?.[index];
      if (picture) {
        const shown = this.picture(picture, 32, context.near, 14);
        if (shown) runs.push(run(' '), shown);
      }
      return { runs, index };
    });
    const paragraphs = printed.map(({ runs, index }) => this.paragraph(index === 0 ? [...lead, ...runs, ...(points ? [points] : [])] : runs, context, {
      ...(index === 0 ? { keepNext: true, ...(named ? {} : { before: 4 }) } : { indent: 7.6 }),
    }));
    // The first line to answer on, from its last word to the end of that line: a tab dots fill, as teachers draw it and as the import reads it.
    if (printsBeside(question, this.key)) {
      const last = paragraphs.length - 1;
      paragraphs[last] = { ...paragraphs[last], runs: [...paragraphs[last].runs, run(' \t', { size: context.size, ...(this.own ? { font: this.own } : {}) })], before: besideRoom(this.paper.header) / MM_PER_PT, tabs: [{ at: this.width, kind: 'end', leader: 'dot' }] };
    }
    // Its picture, where it stands between two of them.
    const under = pictureUnder(question);
    if (question.perLine && (question.type === 'fill_blank' || question.type === 'mark') && paragraphs.length > 2) {
      const items = (list: DocxParagraph[]) => (list.length ? this.grid(list.map((paragraph) => [{ ...paragraph, indent: undefined }]), question.perLine!, context, 7.6) : []);
      return [...name, paragraphs[0], ...(under === null ? items(paragraphs.slice(1)) : [...items(paragraphs.slice(1, under + 1)), ...this.ownPicture(question, context), ...items(paragraphs.slice(under + 1))])];
    }
    if (under === null) return [...name, ...paragraphs];
    // The line over a picture stays on its page.
    paragraphs[under] = { ...paragraphs[under], keepNext: true };
    return [...name, ...paragraphs.slice(0, under + 1), ...this.ownPicture(question, context), ...paragraphs.slice(under + 1)];
  }

  private answer(question: ExamPaperQuestion, context: Context): DocxBlock[] {
    const { labels } = context;
    const size = context.size;
    const box = (ticked: boolean) => (ticked ? run('☑ ', { color: KEY_COLOR, bold: true, size }) : run('☐ ', { size }));
    const keyLine = (label: string) => (this.key && question.expected.trim() ? [this.paragraph([run(`${label} : `, { color: KEY_COLOR, bold: true, size }), ...this.words(question, 'expected', { color: KEY_COLOR, size }, 'none')], context)] : []);
    const first = this.key && question.expected.trim() ? this.keyWords(question, 'expected', context) : undefined;
    switch (question.type) {
      case 'mcq': {
        const choices = question.choices.filter(choiceShown);
        const right = correctChoicesOf(question);
        const pictured = choices.some((choice) => choice.picture);
        const item = (choice: (typeof choices)[number]): DocxBlock[] => {
          const picture = choice.picture ? this.picture(choice.picture, 40, context.near, 24) : null;
          return [
            ...(picture ? [this.paragraph([picture], context, { align: 'center', after: 0 })] : []),
            this.paragraph([box(this.key && right.includes(choice.id)), ...this.words(question, `choice:${choice.id}`, { size })], context, pictured ? { align: 'center' } : {}),
          ];
        };
        if (pictured || question.perLine) return this.grid(choices.map(item), question.perLine ?? Math.min(4, choices.length), context, 7.6);
        // Answers in a row, as the paper sets them.
        return [this.paragraph(choices.flatMap((choice, index) => [...(index ? [run('\t')] : []), box(this.key && right.includes(choice.id)), ...this.words(question, `choice:${choice.id}`, { size })]), context, { indent: 7.6 })];
      }
      case 'true_false': {
        const statements = question.pairs.filter(rowShown);
        const boxes = (answer: boolean | null | 'true' | 'false' | string) => [
          box(this.key && (answer === true || answer === 'true')), run(`${labels.true}    `, { size }),
          box(this.key && (answer === false || answer === 'false')), run(labels.false, { size }),
        ];
        if (!statements.length) return [this.paragraph(boxes(question.answer), context, { indent: 7.6 })];
        const lines = statements.map((pair) => {
          const picture = pair.leftPicture ? this.picture(pair.leftPicture, 20, context.near, 12) : null;
          return [run('– ', { size }), ...this.words(question, `pair:${pair.id}:left`, { size }), ...(picture ? [run(' '), picture] : [])];
        });
        // The boxes in one column just after the longest statement, as the paper sets them; at the line's end when it is a long one.
        const longest = Math.max(...lines.map((line) => runsWidth(line, size))) + 2 * CELL_SIDE_MM;
        return [{
          kind: 'table', widths: [Math.min(longest, this.width - TRUTH_MM), TRUTH_MM], borders: 'none', rtl: context.rtl, cantSplit: true,
          rows: lines.map((line, index) => [
            { blocks: [this.paragraph(line, context)] },
            { blocks: [this.paragraph(boxes(statements[index].right), context)] },
          ]),
        }];
      }
      case 'short_answer':
        return [...this.lines(linesUnder(question, this.key), question.ruling, context, first), ...(question.lines === 0 ? keyLine(labels.answer) : [])];
      case 'writing':
        return [...this.lines(linesUnder(question, this.key), question.ruling, context), ...keyLine(labels.criteria)];
      case 'fill_blank':
      case 'mark':
        return [];
      case 'reorder': {
        const stored = printedSentences(question);
        const order = printOrder(question, question.id, stored.length);
        const items = order.map((sentence): DocxBlock[] => [this.paragraph([
          this.key ? run(`[ ${sentence + 1} ]  `, { color: KEY_COLOR, bold: true, size }) : run('[ …… ]  ', { size }),
          ...this.words(question, `sentence:${stored[sentence]}`, { size }),
        ], context, question.perLine ? {} : { indent: 7.6 })]);
        return question.perLine ? this.grid(items, question.perLine, context, 7.6) : items.flat();
      }
      case 'matching':
        return this.matching(question, context);
      case 'table':
        return [...this.fillTable(question, context), ...keyLine(labels.answer)];
      case 'transform': {
        const rows = question.pairs.filter(rowShown);
        const wide = !question.perLine && rows.some((pair) => pair.left.trim().length > 18);
        const arrow = context.language === 'ar' ? ' ← ' : ' → ';
        const items = rows.map((pair, index): DocxBlock[] => {
          const example = question.example && index === 0;
          const picture = pair.leftPicture ? this.picture(pair.leftPicture, 20, context.near, 12) : null;
          return [this.paragraph([
            ...(example ? [run(`${labels.example} : `, { bold: true, size })] : []),
            ...this.words(question, `pair:${pair.id}:left`, { size }),
            ...(picture ? [run(' '), picture] : []),
            run(arrow, { size }),
            ...(example ? this.words(question, `pair:${pair.id}:right`, { size }, 'none') : this.key && pair.right.trim() ? this.keyWords(question, `pair:${pair.id}:right`, context) : [run(LONG_DOTS, { size })]),
          ], context)];
        });
        return this.grid(items, question.perLine ?? (wide ? 1 : 2), context, 7.6);
      }
      case 'classify':
        return this.classify(question, context);
      case 'label':
        return this.label(question, context);
      case 'problem':
        return this.problem(question, context);
      case 'operations':
        return this.operations(question, context);
      case 'figure':
        return [...this.drawn('figure', question, context), ...keyLine(labels.criteria)];
      case 'chart': {
        const bars = question.pairs.filter((pair) => pair.left.trim() && pair.right.trim());
        const data: DocxBlock[] = question.chart === 'draw' && bars.length ? [{
          kind: 'table', widths: bars.map(() => Math.min(30, this.width / bars.length)), borders: 'all', rtl: context.rtl, align: 'center',
          rows: [
            bars.map((pair) => ({ shading: GREY, blocks: [this.paragraph(this.words(question, `pair:${pair.id}:left`, { bold: true, size }, 'none'), context, { align: 'center', after: 0 })] })),
            bars.map((pair) => ({ blocks: [this.paragraph(this.words(question, `pair:${pair.id}:right`, { size }, 'none'), context, { align: 'center', after: 0 })] })),
          ],
        }] : [];
        return [
          ...data,
          ...(bars.length ? this.drawn('chart', question, context, 120) : []),
          ...this.lines(question.lines, question.ruling, context, first),
          ...(question.lines === 0 ? keyLine(labels.answer) : []),
        ];
      }
    }
  }

  private matching(question: ExamPaperQuestion, context: Context): DocxBlock[] {
    const size = context.size;
    const pairs = question.pairs.filter(matchRowShown);
    const order = printOrder(question, `${question.id}:match`, pairs.length);
    const side = (pair: ExamPaperPair, which: 'left' | 'right'): DocxBlock[] => {
      const source = which === 'left' ? pair.leftPicture : pair.rightPicture;
      const picture = source ? this.picture(source, 30, context.near, 20) : null;
      // The key beside a right-hand item: the left one it goes with, its words or else a small copy of its picture, as the print shows it.
      const keyPicture = which === 'right' && this.key && !pair.left.trim() && pair.leftPicture ? this.picture(pair.leftPicture, 12, context.near, 10) : null;
      const key = which === 'right' && this.key
        ? (pair.left.trim() ? [run(' ← ', { color: KEY_COLOR, bold: true, size }), ...this.keyWords(question, `pair:${pair.id}:left`, context)] : keyPicture ? [run(' ← ', { color: KEY_COLOR, bold: true, size }), keyPicture] : [])
        : [];
      return [
        ...(picture ? [this.paragraph([picture], context, { align: 'center', after: 0 })] : []),
        ...(pair[which].trim() || key.length ? [this.paragraph([...this.words(question, `pair:${pair.id}:${which}`, { bold: true, size }, 'none'), ...key], context, picture ? { align: 'center' } : {})] : []),
      ];
    };
    if (question.match === 'color') {
      return [{ kind: 'table', widths: [this.width / 2, this.width / 2], borders: 'all', rtl: context.rtl, cantSplit: true, rows: pairs.map((pair, row) => [{ blocks: side(pair, 'left') }, { blocks: side(pairs[order[row]], 'right') }]) }];
    }
    // Two columns to join with a line, a dot at each inner end.
    const dot = (align: DocxAlign): DocxBlock[] => [this.paragraph([run('•', { bold: true, size })], context, { align })];
    return [{
      kind: 'table', widths: [this.width * 0.4, this.width * 0.1, this.width * 0.1, this.width * 0.4], borders: 'none', rtl: context.rtl, cantSplit: true,
      rows: pairs.map((pair, row) => [
        { blocks: side(pair, 'left'), align: 'center' as const },
        { blocks: dot(context.rtl ? 'left' : 'right'), align: 'center' as const },
        { blocks: dot(context.rtl ? 'right' : 'left'), align: 'center' as const },
        { blocks: side(pairs[order[row]], 'right'), align: 'center' as const },
      ]),
    }];
  }

  /** A table to fill in: a cell to fill dotted, a blank inside a word a short line; the key's answers in their places. */
  private fillTable(question: ExamPaperQuestion, context: Context): DocxBlock[] {
    const { columns, rows } = question.table;
    if (!columns.length) return [];
    const size = context.size;
    const cell = (text: string, at: string): DocxRun[] => {
      const pieces = cellPieces(text.trim());
      const looks = questionRuns(question, at);
      let from = text.length - text.trimStart().length;
      if (isBlankCell(text)) {
        const answer = pieces[1]?.trim();
        return [this.key && answer ? this.keyRun(answer, context) : run(LONG_DOTS, { size })];
      }
      return pieces.flatMap((piece, index): DocxRun[] => {
        const start = from;
        from += piece.length + (index % 2 === 0 ? 0 : 2);
        if (index % 2 === 0) return piece ? this.styled(piece, start, looks, { size }) : [];
        if (this.key && piece.trim()) return [run(piece.trim(), { color: KEY_COLOR, bold: true, underline: 'dotted', size })];
        return [run(isBoxAnswer(piece) ? '☐' : DOTS, { size })];
      });
    };
    const headed = columns.some((column) => column.trim());
    const paragraph = (runs: DocxRun[], text: string) => this.paragraph(runs, { ...context, rtl: startsRtl(text, context.rtl) }, { align: 'center', after: 0 });
    return [{
      kind: 'table', widths: columns.map(() => this.width / columns.length), borders: 'all', rtl: context.rtl, header: headed, rowHeight: 8,
      rows: [
        ...(headed ? [columns.map((column, index) => ({ shading: GREY, align: 'center' as const, blocks: [paragraph(this.words(question, `column:${index}`, { size, bold: true }), column)] }))] : []),
        ...rows.map((row, down) => columns.map((_, index) => ({ align: 'center' as const, blocks: [paragraph(cell(row[index] ?? '', `cell:${down}:${index}`), row[index] ?? '')] }))),
      ],
    }];
  }

  private classify(question: ExamPaperQuestion, context: Context): DocxBlock[] {
    const columns = classifyColumns(question.table);
    if (!columns.length) return [];
    const size = context.size;
    const bank = classifyBank(question);
    const height = Math.max(1, ...columns.map((column) => column.words.length));
    // A column's words stand one under another whatever empty cells are between them: where each is kept.
    const kept = columns.map((_, index) => question.table.rows.flatMap((row, at) => ((row[index] ?? '').trim() ? [at] : [])));
    return [
      ...(bank.length ? [this.paragraph([run(bank.join('   –   '), { size, bold: true })], context, { align: 'center', shading: GREY, after: 4 })] : []),
      {
        kind: 'table', widths: columns.map(() => this.width / columns.length), borders: 'all', rtl: context.rtl, header: true, rowHeight: LINE_MM,
        rows: [
          columns.map((_, index) => ({ shading: GREY, blocks: [this.paragraph(this.words(question, `column:${index}`, { bold: true, size }, 'none'), context, { align: 'center', after: 0 })] })),
          ...Array.from({ length: height }, (_, row) => columns.map((column, index) => ({
            blocks: [this.paragraph(this.key && column.words[row] ? this.keyWords(question, `cell:${kept[index][row]}:${index}`, context) : [], context, { align: 'center', after: 0 })],
          }))),
        ],
      },
    ];
  }

  /** A picture with its numbered points (drawn on it, as a picture), a line to name each, then lines for questions about it. */
  private label(question: ExamPaperQuestion, context: Context): DocxBlock[] {
    const size = context.size;
    const points = question.labels ?? [];
    const names = points.map((point, index): DocxBlock[] => [this.paragraph([
      run(`${index + 1}. `, { bold: true, size }),
      ...(this.key && point.text.trim() ? this.keyWords(question, `label:${point.id}`, context) : [run(LONG_DOTS, { size })]),
    ], context)]);
    return [
      ...(question.image ? this.drawn('label', question, context, (question.image.width / 100) * this.width) : []),
      ...this.grid(names, 2, context),
      ...this.lines(question.lines, question.ruling, context, this.key && question.expected.trim() ? this.keyWords(question, 'expected', context) : undefined),
      ...(question.lines === 0 && this.key && question.expected.trim() ? [this.paragraph([this.keyRun(`${context.labels.answer} : `, context), ...this.keyWords(question, 'expected', context)], context)] : []),
    ];
  }

  /** A word problem: its questions, each with a box of working beside its answer, as the paper sets them. */
  private problem(question: ExamPaperQuestion, context: Context): DocxBlock[] {
    const { labels, size } = { labels: context.labels, size: context.size };
    const rows = problemRows(question);
    const lettered = problemLettered(rows);
    const letter = (index: number) => ORDER_LETTERS[context.language][index] ?? String(index + 1);
    const asked = (row: ExamPaperPair, index: number): DocxBlock => this.paragraph([
      ...(lettered ? [run(`${letter(index)}) `, { bold: true, size })] : []),
      ...(row.left.trim() ? this.words(question, `pair:${row.id}:left`, { size }) : [run(DOTS, { size })]),
    ], context);
    const box = (slots: DocxRun[][], own?: number): DocxBlock => {
      const tall = own && own > 0 ? own : Math.max(1, question.lines);
      const count = this.key ? Math.max(tall, slots.length) : tall;
      const column = (head: string, filled: (line: number) => DocxRun[] | null) => [
        this.paragraph([run(head, { bold: true, size: 9.5, color: '374151' })], context, { align: 'center', after: 0 }),
        ...Array.from({ length: count }, (_, line) => {
          const slot = filled(line);
          return this.paragraph(slot ?? [], context, { exact: LINE_MM, ruled: 'dotted', after: 0 });
        }),
      ];
      return {
        kind: 'table', widths: [this.width * 0.55, this.width * 0.45], borders: 'all', rtl: context.rtl,
        rows: [[{ blocks: column(labels.working, () => null) }, { blocks: column(labels.answer, (line) => (this.key ? slots[line] ?? null : null)) }]],
      };
    };
    const solution = this.key && question.expected.trim() ? [this.paragraph([this.keyRun(`${labels.solution} : `, context), ...this.keyWords(question, 'expected', context)], context)] : [];
    const spacer = this.paragraph([], context, { after: 0 });
    if (problemFlows(question)) {
      const numbers = rows.map((_, at) => rows.slice(0, at).filter((row) => !row.box && row.left.trim()).length);
      const blocks = rows.flatMap((row, at): DocxBlock[] => {
        if (!row.box) return row.left.trim() ? [asked(row, numbers[at])] : [];
        let start = at;
        while (start > 0 && !rows[start - 1].box) start -= 1;
        const slots = rows.slice(start, at).flatMap((asking, offset) => {
          const answer = this.keyWords(question, `pair:${asking.id}:right`, context);
          return answer.length ? [[...(lettered ? [this.keyRun(`${letter(numbers[start + offset])}) `, context)] : []), ...answer]] : [];
        });
        return [box(slots, row.lines), spacer];
      });
      return [...blocks, ...solution];
    }
    return [...rows.flatMap((row, index): DocxBlock[] => [
      ...(lettered || row.left.trim() ? [asked(row, index)] : []),
      box(row.right.trim() ? [this.keyWords(question, `pair:${row.id}:right`, context)] : []),
      spacer,
    ]), ...solution];
  }

  /** Operations to set out, side by side: each its own column, its operation on top, room below. */
  private operations(question: ExamPaperQuestion, context: Context): DocxBlock[] {
    const operations = question.pairs.filter((pair) => pair.left.trim());
    if (!operations.length) return [];
    const columns = Math.min(3, operations.length);
    const size = context.size;
    const ltr = { ...context, rtl: false };
    const items = operations.map((pair): DocxBlock[] => [
      this.paragraph([
        ...this.words(question, `pair:${pair.id}:left`, { size, bold: true }, 'operation'),
        ...(!/=\s*$/u.test(pair.left) ? [run(' =', { size, bold: true })] : []),
        ...(this.key && pair.right.trim() ? [run(' ', { color: KEY_COLOR, bold: true, size }), ...this.keyWords(question, `pair:${pair.id}:right`, context)] : []),
      ], ltr, { align: 'center' }),
      ...Array.from({ length: Math.max(1, question.lines) }, () => this.paragraph([], ltr, { exact: LINE_MM, after: 0 })),
    ]);
    const rows: DocxCell[][] = [];
    for (let at = 0; at < items.length; at += columns) {
      const row = items.slice(at, at + columns).map((blocks) => ({ blocks }));
      while (row.length < columns) row.push({ blocks: [] });
      rows.push(row);
    }
    return [{ kind: 'table', widths: Array.from({ length: columns }, () => this.width / columns), borders: 'all', rtl: context.rtl, cantSplit: true, rows }];
  }

  // ---- The paper ---------------------------------------------------------------------------

  build(): Uint8Array {
    const { paper } = this;
    const { language, header } = paper;
    const rtl = languageDirection(language) === 'rtl';
    const scale = EXAM_PAPER_TEXT_SCALE[header.textSize ?? 'normal'];
    const context: Context = { language, rtl, labels: PAPER_LABELS[language], size: BASE_PT * scale, near: '' };
    const classTest = header.kind === 'continuous';
    const numbers = questionNumbers(paper);
    const letters = questionLetters(paper);
    const printed = header.showLetterhead === false ? [] : this.header(context);
    const written = writtenFont(paper);
    this.own = written && WRITING_FONTS[written].word;
    const blocks: DocxBlock[] = [...printed, ...this.readingText(context), ...this.free(null, null, context)];
    const same = (a: string, b: string) => {
      const bare = (text: string) => text.normalize('NFKD').replace(/\p{M}|ـ/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase();
      return Boolean(bare(a)) && bare(a) === bare(b);
    };
    paper.parts.forEach((part, index) => {
      const partLang = partLanguage(part, language);
      const headLang = headingLanguage(paper, part);
      const partContext: Context = { ...context, language: partLang, rtl: languageDirection(partLang) === 'rtl', labels: PAPER_LABELS[partLang] };
      const title = part.title.trim();
      const total = part.planned > 0 ? part.planned : partScore(paper, part);
      const repeats = classTest && paper.parts.length === 1 && [header.component, header.subject].some((line) => same(line, title));
      if (classTest) {
        if (title && !repeats) {
          if (this.plain) { blocks.push(this.plainTitle(title, this.pointed ? this.points(total, partLang) : '', partContext, titleBox(part))); }
          else blocks.push(this.paragraph([run(title, { bold: true, underline: 'single', size: 13 * scale }), ...(this.pointed ? [run(` ${this.points(total, partLang)}`, { bold: true, size: 13 * scale })] : [])], partContext, { align: 'center', keepNext: true, before: 6, ...titleBox(part) }));
        }
      } else if (!headThemselves(this.paper.parts)) {
        if (this.plain) { blocks.push(this.plainTitle(`${partNumeral(part, index, headLang)}${title || DOTS}`, this.points(total, headLang), { ...partContext, language: headLang, rtl: languageDirection(headLang) === 'rtl' }, titleBox(part))); }
        else blocks.push(this.paragraph([run(`${partNumeral(part, index, headLang)}${title || DOTS} ${this.points(total, headLang)}`, { bold: true, size: 11.5 * scale })], { ...partContext, language: headLang, rtl: languageDirection(headLang) === 'rtl' }, { shading: GREY, keepNext: true, before: 6, ...titleBox(part) }));
      }
      let countGroup = false;
      part.questions.forEach((question, at) => {
        // A sub-question prints its letter; a head over sub-questions, its group's points.
        const sub = isSubQuestion(part, at);
        const head = !sub && subQuestionsOf(part, at).length > 0;
        // Tag the individual marks unless the head has points of its own. Only the group total includes those.
        const totalPoints = head ? groupPoints(part, at) : question.points;
        // A total too large for a single paragraph needs each question's own mark printed separately.
        const separate = head && question.points > 0 && totalPoints > EXAM_PAPER_LIMITS.points;
        if (!sub) countGroup = head && question.points > 0 && !separate;
        const mark: QuestionMark = {
          part, number: numbers.get(question.id), language: languageInPart(part, at, partLang), untitled: isUntitledHead(part, at), letter: sub ? letters.get(question.id) : undefined,
          points: separate ? question.points : shownPoints(part, at) ?? 0, showPoints: shownPoints(part, at) !== null,
          countPoints: head ? question.points > 0 : !countGroup,
        };
        blocks.push(...this.free(part.id, question.id, partContext), ...this.question(question, mark));
      });
      blocks.push(...this.free(part.id, null, partContext));
    });
    return this.writer.build(blocks, { rtl, title: this.options.title, language, size: context.size, titleSize: context.size * TITLE_SCALE, page: this.setup, key: this.key,
      ...(printed.length ? { header: signatureOfBlocks(printed) } : {}) });
  }
}

/** The paper as a Word file, and what changed on the way: drawings made pictures, rulings drawn as lines, pictures left out. */
export function paperDocx(paper: ExamPaper, options: PaperExportOptions): { bytes: Uint8Array; notes: ExportNote[] } {
  const exporter = new PaperExport(paper, options);
  const bytes = exporter.build();
  return { bytes, notes: exporter.notes };
}

/** The notes grouped by kind, in the order the export lists them, each with where it stands. */
export function groupExportNotes(notes: readonly ExportNote[]) {
  return EXPORT_NOTE_KINDS.flatMap((kind) => {
    const of = notes.filter((note) => note.kind === kind);
    return of.length ? [{ kind, count: of.length, near: [...new Set(of.map((note) => note.near).filter(Boolean))] }] : [];
  });
}
