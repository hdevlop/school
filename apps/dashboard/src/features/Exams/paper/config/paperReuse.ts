import {
  roundPoints, EXAM_PAPER_LIMITS, paperItemPictureCount, paperPictureCount, tablePictureCount,
  type ExamBankExercise, type ExamBankSelection, type ExamPaper, type ExamPaperHeader, type ExamPaperPart, type FreeBlock, type FreeTextBlock,
} from '@sms/contracts';
import { copySavedContent, groupStart, isPaperBlank, newPaperId, scalePaperPoints, scalingLimit, scoredPoints, withoutSub, type PointsLimit } from './examPaperModel';
import { writingAt, type FreeSelection } from './paperFreeText';
import { isOutlineHeading } from './paperOutline';
import { placeBlocks, wordCaret, type WordPlaced } from './paperWordImport';
import { pastBelow } from './questionBelow';
import { joinWriting, sliceWriting } from './writingFormat';

// ---------------------------------------------------------------------------
// What a place of the paper holds, to choose from
// ---------------------------------------------------------------------------

/** One thing a teacher may keep: a part's title, a paragraph, a table, a picture, an answer area or a question. */
export type ReuseItem = {
  key: string;
  kind: 'title' | 'paragraph' | 'table' | 'image' | 'lines' | 'question';
  /** Its words, to recognise it by. */
  text: string;
  /** Its own points: a question's, or the ones its paragraph carries. */
  points: number;
  /** It opens an exercise: a heading, or a short line naming one. */
  heading?: boolean;
};

/** An item with where it stands; `blank`, an empty paragraph, which follows its neighbours rather than being chosen. */
type Piece = ReuseItem & { block?: FreeBlock; index?: number; questionId?: string; blank?: boolean };

/** A place of the paper in reading order: the writing before the parts (`null`), or one part, whole. */
function pieces(paper: ExamPaper, partId: string | null): Piece[] {
  const list: Piece[] = [];
  const writing = (beforeQuestionId: string | null) => {
    for (const block of writingAt(paper, partId, beforeQuestionId)) {
      if (block.kind !== 'text') {
        const text = block.kind === 'table' ? block.rows.flat().filter((cell) => cell.trim()).join(' · ') : '';
        list.push({ key: block.id, kind: block.kind, text, points: 0, block });
        continue;
      }
      block.paragraphs.forEach((text, index) => {
        const points = block.layout?.find((item) => item.index === index)?.points ?? 0;
        list.push({
          key: `${block.id}:${index}`, kind: 'paragraph', text, points, block, index,
          ...(isOutlineHeading(block, index) ? { heading: true } : {}), ...(!text.trim() && !points ? { blank: true } : {}),
        });
      });
    }
  };
  const part = paper.parts.find((item) => item.id === partId);
  if (!part) { if (partId === null) writing(null); return list; }
  if (part.title.trim()) list.push({ key: part.id, kind: 'title', text: part.title, points: 0 });
  for (const question of part.questions) {
    writing(question.id);
    list.push({ key: question.id, kind: 'question', text: question.prompt, points: question.points, questionId: question.id });
  }
  writing(null);
  return list;
}

const shown = (list: Piece[]) => list.filter((piece) => !piece.blank);

/** What may be kept from a place of the paper, in reading order. */
export const reuseItems = (paper: ExamPaper, partId: string | null): ReuseItem[] => shown(pieces(paper, partId));

/** The piece the caret stands in, or the nearest one before it, else after. */
function pieceAt(list: Piece[], at: FreeSelection) {
  let index = -1;
  if (at.id) {
    index = list.findIndex((piece) => piece.block?.id === at.id);
    let end = -1;
    for (let next = index; index >= 0 && list[next]?.block?.id === at.id && list[next].index !== undefined; next++) {
      index = next;
      end += list[next].text.length + 1;
      if (at.start <= end) break;
    }
  } else if (at.beforeBlockId) index = list.findIndex((piece) => piece.block?.id === at.beforeBlockId);
  else if (at.beforeQuestionId) index = list.findIndex((piece) => piece.questionId === at.beforeQuestionId) - 1;
  if (index < 0) index = at.beforeBlockId || at.beforeQuestionId ? 0 : list.length - 1;
  let found = index;
  while (found >= 0 && list[found]?.blank) found--;
  if (found < 0) { found = index; while (list[found]?.blank) found++; }
  return found;
}

/** The paragraphs a selection of words goes through, whole; none without a selection. */
export function selectedKeys(paper: ExamPaper, at: FreeSelection): string[] {
  const start = Math.min(at.start, at.end);
  const end = Math.max(at.start, at.end);
  if (!at.id || start === end) return [];
  const keys: string[] = [];
  let offset = 0;
  for (const piece of pieces(paper, at.partId)) {
    if (piece.block?.id !== at.id) continue;
    const last = offset + piece.text.length;
    if (!piece.blank && start <= last && end > offset) keys.push(piece.key);
    offset = last + 1;
  }
  return keys;
}

/** The exercise the caret is in: from the heading above it to the next one, its tables, pictures, answer areas and questions with it. */
export function exerciseKeys(paper: ExamPaper, at: FreeSelection): string[] {
  const list = pieces(paper, at.partId);
  const found = pieceAt(list, at);
  if (!list[found]) return [];
  let start = found;
  while (start > 0 && !list[start].heading && list[start - 1].kind !== 'title') start--;
  if (list[start].kind === 'title') start++;
  let end = Math.max(start, found) + 1;
  while (end < list.length && !list[end].heading) end++;
  return shown(list.slice(start, end)).map((piece) => piece.key);
}

// ---------------------------------------------------------------------------
// What is kept
// ---------------------------------------------------------------------------

/** What the bank keeps of a choice: writing, which goes back at the caret; with a question or a title, a part of its own. */
export type ReuseContent = { selection: ExamBankSelection } | { exercise: ExamBankExercise };

/** A text without the page break of its first paragraph: kept, it begins wherever it is put. */
function withoutFirstBreak(block: FreeTextBlock): FreeTextBlock {
  if (!block.layout?.some((item) => item.index === 0 && item.pageBreak)) return block;
  const layout = block.layout.map(({ pageBreak, ...item }) => (pageBreak && item.index !== 0 ? { ...item, pageBreak } : item))
    .filter((item) => Object.keys(item).length > 1);
  const { layout: _layout, ...rest } = block;
  return layout.length ? { ...rest, layout } : rest;
}

/**
 * The chosen items as the bank keeps them, in reading order, with ids of their
 * own: formatting, points, tables, pictures and answer areas as they are. An
 * empty paragraph goes with the items on both its sides. Null when nothing is
 * chosen, or a part's title alone: there is nothing to put back under it.
 */
export function reuseContent(paper: ExamPaper, partId: string | null, chosen: ReadonlySet<string>): ReuseContent | null {
  const list = pieces(paper, partId);
  const kept = list.filter((piece, index) => {
    if (!piece.blank) return chosen.has(piece.key);
    const before = list.slice(0, index).findLast((item) => !item.blank);
    const after = list.slice(index + 1).find((item) => !item.blank);
    return Boolean(before && after && chosen.has(before.key) && chosen.has(after.key));
  });
  if (!kept.some((piece) => piece.kind !== 'title')) return null;
  const source = paper.parts.find((item) => item.id === partId);
  const asPart = kept.some((piece) => piece.kind === 'question' || piece.kind === 'title');
  const questionIds = new Set(kept.map((piece) => piece.questionId));
  // A sub-question kept without its own head is a question of its own: never the sub-question of the one kept before it.
  const questions = source?.questions.flatMap((question, index) => {
    if (!questionIds.has(question.id)) return [];
    const head = groupStart(source, index);
    return question.sub && (head === index || !questionIds.has(source.questions[head].id)) ? withoutSub(question) : question;
  }) ?? [];
  const whole = kept.length === list.length;
  const part: ExamPaperPart = {
    id: newPaperId(),
    title: kept.find((piece) => piece.kind === 'title')?.text ?? '',
    // Points planned for the whole part say nothing of a piece of it.
    planned: whole ? source?.planned ?? 0 : 0,
    questions,
  };

  const blocks: FreeBlock[] = [];
  let waiting: FreeBlock[] = [];
  const settle = (beforeQuestionId: string | null) => {
    blocks.push(...waiting.map((block) => ({ ...block, partId: asPart ? part.id : null, beforeQuestionId })));
    waiting = [];
  };
  for (const piece of kept) {
    if (piece.questionId) settle(piece.questionId);
    if (!piece.block) continue;
    if (piece.block.kind !== 'text') { waiting.push({ ...structuredClone(piece.block), id: newPaperId() }); continue; }
    const start = piece.block.paragraphs.slice(0, piece.index).reduce((sum, text) => sum + text.length + 1, 0);
    const text: FreeTextBlock = { ...sliceWriting(piece.block, start, start + piece.text.length), id: newPaperId() };
    const last = waiting.at(-1);
    if (last?.kind === 'text') waiting[waiting.length - 1] = joinWriting(last, text);
    else waiting.push(text);
  }
  settle(null);
  if (!asPart && blocks[0]?.kind === 'text') blocks[0] = withoutFirstBreak(blocks[0]);
  return asPart ? { exercise: { part, text: null, ...(blocks.length ? { blocks } : {}) } } : { selection: { blocks } };
}

/** A part as the bank keeps it whole: its questions, and its free writing in its places. */
export function wholeExercise(paper: ExamPaper, { scoreGroup: _group, ...part }: ExamPaperPart, text: ExamPaper['text'] | null): ExamBankExercise {
  const blocks = paper.freeBlocks?.filter((block) => block.partId === part.id);
  return { part, text, ...(blocks?.length ? { blocks } : {}) };
}

// ---------------------------------------------------------------------------
// Put on another paper
// ---------------------------------------------------------------------------

/**
 * Where saved writing goes for a caret: between paragraphs, never inside one.
 * An empty paragraph gives it its place, and `page` the page break it carried,
 * unless it has points, which stay on the paper: then it goes after it. From
 * the start of a paragraph, before it; from anywhere else, after it.
 */
function betweenParagraphs(paper: ExamPaper, at: FreeSelection): { caret: FreeSelection; page: boolean } {
  const block = writingAt(paper, at.partId, at.beforeQuestionId).find((item) => item.id === at.id);
  if (block?.kind !== 'text') return { caret: at, page: false };
  let start = 0;
  let index = 0;
  while (index < block.paragraphs.length - 1 && at.end > start + block.paragraphs[index].length) start += block.paragraphs[index++].length + 1;
  const end = start + block.paragraphs[index].length;
  const layout = block.layout?.find((item) => item.index === index);
  const place = start === end || (at.start === start && at.end === start) ? start : end;
  return { caret: { ...at, start: place, end: place }, page: start === end && Boolean(layout?.pageBreak) && !layout?.points };
}

/**
 * Saved writing put on the paper as copies with new ids, whole or not at all:
 * at the caret, between its paragraphs; without one, where `gap` ends, or
 * starts right after the question it follows.
 */
export function placeSelection(paper: ExamPaper, saved: ExamBankSelection, at: FreeSelection): WordPlaced {
  const caret = wordCaret(paper, at);
  if (!caret) return { outcome: 'caret' };
  const count = saved.blocks.filter((block) => block.kind === 'image').length;
  const room = EXAM_PAPER_LIMITS.images - paperPictureCount(paper);
  if (count > room) return { outcome: 'pictures', count, room: Math.max(0, room) };
  const small = tablePictureCount(saved.blocks);
  const smallRoom = EXAM_PAPER_LIMITS.itemPictures - paperItemPictureCount(paper);
  if (small > smallRoom) return { outcome: 'pictures', count: small, room: Math.max(0, smallRoom) };
  const gap = { partId: caret.partId, beforeQuestionId: caret.beforeQuestionId };
  const copies: FreeBlock[] = saved.blocks.map((block) => ({ ...structuredClone(block), id: newPaperId(), ...gap }));
  const place = betweenParagraphs(paper, caret);
  if (place.page) {
    // The empty paragraph began a page: what takes its place begins it.
    const first = copies[0];
    if (first?.kind === 'text') {
      const layout = [...(first.layout ?? [])];
      const own = layout.findIndex((item) => item.index === 0);
      if (own >= 0) layout[own] = { ...layout[own], pageBreak: true };
      else layout.unshift({ index: 0, pageBreak: true });
      copies[0] = { ...first, layout };
    } else copies.unshift({ kind: 'text', id: newPaperId(), ...gap, paragraphs: [''], layout: [{ index: 0, pageBreak: true }] });
  }
  return placeBlocks(paper, copies, gap, place.caret, newPaperId);
}

/** Right after a question and what it is answered on, before any writing that follows them; at the part's end without one. */
export function placeAfterQuestion(paper: ExamPaper, partId: string | null, afterQuestionId?: string): FreeSelection {
  const part = paper.parts.find((item) => item.id === partId);
  const after = part && afterQuestionId ? part.questions.findIndex((question) => question.id === afterQuestionId) : -1;
  const gap = { partId: part?.id ?? null, beforeQuestionId: after >= 0 ? part?.questions[after + 1]?.id ?? null : null };
  const next = after >= 0 ? writingAt(paper, gap.partId, gap.beforeQuestionId)[0] : undefined;
  return pastBelow(paper, { ...gap, ...(next ? { beforeBlockId: next.id } : {}), start: 0, end: 0 });
}

// ---------------------------------------------------------------------------
// A teacher's own templates
// ---------------------------------------------------------------------------

/** How a paper looks, which a template decides; the rest of its header is the exam's own. */
const LOOK = ['showLetterhead', 'numbering', 'numberStyle', 'textSize', 'spacing', 'page'] as const satisfies readonly (keyof ExamPaperHeader)[];

/**
 * The paper as a template: its look, its page and, with `content`, all it
 * holds. What belongs to this exam alone (its name, school, class, session,
 * supervision, coefficient, official title) stays behind.
 */
export function paperTemplate(paper: ExamPaper, content: boolean): ExamPaper {
  const { coefficient: _coefficient, officialTitle: _official, ...header } = structuredClone(paper.header);
  const look: ExamPaper = {
    version: 1, title: '', language: paper.language,
    header: { ...header, subject: '', level: '', session: '', direction: '', school: '' },
    text: { none: true, title: '', body: '' },
    parts: [],
  };
  return content ? { ...look, ...copySavedContent(paper) } : look;
}

/** A template of the look alone: it changes a paper's page and keeps its content. */
export const isLookOnly = (template: ExamPaper) => isPaperBlank(template) && !template.parts.length;

/**
 * A teacher's template put on a paper, as a copy of its own: the exam keeps
 * its name, class, duration and mark, and the template gives the rest. Written
 * for another mark, its questions' points are brought to this one's, in
 * proportion; points given to free writing stay as they were written. `total`: the mark the
 * exam itself sets, when it is not the one the paper was last saved with.
 * `pointsKept`: what, in proportion, would pass the most it may carry; all the
 * points are then the template's own, for the teacher to be told.
 */
export function applySavedTemplate(current: ExamPaper, template: ExamPaper, total = current.header.totalPoints): { paper: ExamPaper; pointsKept: PointsLimit | null } {
  const { showLetterhead: _letterhead, numbering: _numbering, numberStyle: _numberStyle, textSize: _size, spacing: _spacing, page: _page, ...facts } = current.header;
  const look = Object.fromEntries(LOOK.flatMap((key) => (template.header[key] === undefined ? [] : [[key, structuredClone(template.header[key])]])));
  const header: ExamPaperHeader = {
    ...facts, ...look,
    showPoints: template.header.showPoints,
    component: facts.component.trim() ? facts.component : template.header.component,
    duration: facts.duration.trim() ? facts.duration : template.header.duration,
  };
  if (isLookOnly(template)) return { paper: { ...current, header }, pointsKept: null };
  const { freeBlocks: _blocks, wordHeader: _wordHeader, ...rest } = current;
  // What the exam's total is for is said of the parts, so it comes with them.
  const { scoring: _scoring, ...own } = header;
  const next: ExamPaper = { ...rest, language: template.language, header: { ...own, ...(template.header.scoring ? { scoring: template.header.scoring } : {}) }, ...copySavedContent(template) };
  const from = template.header.totalPoints;
  if (!(from > 0) || !(total > 0) || from === total) return { paper: next, pointsKept: null };
  const share = roundPoints(scoredPoints(next) * (total / from));
  return { paper: scalePaperPoints(next, share), pointsKept: scalingLimit(next, share) };
}
