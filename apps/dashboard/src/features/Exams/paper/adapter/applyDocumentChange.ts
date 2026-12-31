import {
  EXAM_PAPER_LIMITS, EXAM_PAPER_PAGE, FREE_IMAGE_CROPPED_MIN, FREE_IMAGE_TOP_MAX, FREE_IMAGE_WIDTH_MIN, FREE_IMAGE_WRAP_MAX, WRITING_FONT_VALUES, WRITING_LIMITS, freeImageCroppedMaxWidth, freeImageMaxWidth, freeTextFits, paperItemPictureCount, paperMarginFits, paperPictureCount, paperRunningLineFits,
  type ExamPaper, type ExamPaperPage, type ExamPaperPart, type ExamPaperQuestion, type FreeBlock, type FreeImageBlock, type FreeTextBlock,
} from '@sms/contracts';
import { checkDocument, type Block, type EditorDocument, type ExtensionBlock } from 'najm-editor';
import { copyQuestion, findQuestion, groupEnd, groupStart, headAfter, isSubQuestion, newPaperId, subQuestionsOf, withoutSub } from '@/features/Exams/paper/config/examPaperModel';
import { withExercisesNumbered } from '@/features/Exams/paper/config/exerciseNumbering';
import { writingRequestFits } from '@/features/Exams/paper/config/paperFreeText';
import { writingOf } from '@/features/Exams/paper/config/questionBelow';
import { alike as same } from './alike';
import type { CopiedBlocks } from './copied';
import { BLOCK_ID, SCHOOL_TYPES, schoolHost } from './schoolHost';
import { toDocument, writingBlock } from './toDocument';

/**
 * Why a document is not taken back into its paper. `owner`: it was made from
 * another exam's or assessment's paper; `stale`: it was not made from this
 * paper as it is now, or takes away a part or a question changed since;
 * `invalid`: it is not a document School's
 * blocks allow; `structure`: a question before every part, one twice, or one
 * the paper does not know; `format`: a font, a size or a page the paper does
 * not keep; `paper`: more than a paper may hold.
 */
export type DocumentRefusal = 'owner' | 'stale' | 'invalid' | 'structure' | 'format' | 'paper';
export type AppliedChange = { status: 'done'; paper: ExamPaper; changed: boolean } | { status: 'refused'; reason: DocumentRefusal; detail: string };

/** A paper and whose it is: the exam's or the assessment's, `exams:<id>`. Two papers may hold the same ids; two owners are never the same. */
export type OwnedPaper = { owner: string; paper: ExamPaper };
/** A document the editor gives, and the paper it was made from, as it was then; `moved`: the one question it moved, if that is what it did. */
export type DocumentChange = { document: EditorDocument; from: OwnedPaper; moved?: string };

type Ref = { kind: 'part' | 'question'; id: string; from?: string; block: ExtensionBlock };

const refused = (reason: DocumentRefusal, detail: string): AppliedChange => ({ status: 'refused', reason, detail });

/**
 * What a paper keeps of a paragraph and of words (`WritingLayout`,
 * `WritingStyle`), and where it keeps them narrower than the editor: a size
 * from 6 to 72 points, one of the paper's fonts, room up to 72 points. The
 * server would refuse the rest; it is said here first, never dropped.
 */
const PAPER_LAYOUT = new Set(['index', 'title', 'align', 'spacing', 'lineSpacing', 'direction', 'list', 'indent', 'indentStart', 'indentEnd', 'firstLine', 'tabs', 'before', 'after', 'shading', 'lines', 'pageBreak', 'keepNext', 'annotations']);
const PAPER_RUN = new Set(['start', 'end', 'bold', 'italic', 'underline', 'strike', 'script', 'size', 'pt', 'font', 'color', 'highlight']);
const FONTS = new Set<string>(WRITING_FONT_VALUES);
function unkept(block: Block): string[] {
  const found = new Set<string>();
  const look = (layouts: readonly object[] | undefined, said: readonly object[] | undefined) => {
    const layout = layouts as readonly Record<string, unknown>[] | undefined;
    const runs = said as readonly Record<string, unknown>[] | undefined;
    for (const item of layout ?? []) {
      for (const key of Object.keys(item)) if (!PAPER_LAYOUT.has(key)) found.add(key);
      for (const side of ['before', 'after'] as const) if (typeof item[side] === 'number' && (item[side] as number) > WRITING_LIMITS.space) found.add(`${side} ${item[side]}`);
    }
    for (const item of runs ?? []) {
      for (const key of Object.keys(item)) if (!PAPER_RUN.has(key)) found.add(key);
      if (typeof item.pt === 'number' && (item.pt < WRITING_LIMITS.pt.min || item.pt > WRITING_LIMITS.pt.max)) found.add(`pt ${item.pt}`);
      if (typeof item.font === 'string' && !FONTS.has(item.font)) found.add(`font ${item.font}`);
    }
  };
  if (block.kind === 'text') look(block.layout, block.runs);
  if (block.kind === 'table') for (const format of block.formats ?? []) look(format.layout, format.runs);
  return [...found].sort();
}
export const isFixed = (block: Block) => block.kind === 'extension' && (block.type === SCHOOL_TYPES.header || block.type === SCHOOL_TYPES.text);

function refOf(block: Block): Ref | null {
  if (block.kind !== 'extension' || (block.type !== SCHOOL_TYPES.part && block.type !== SCHOOL_TYPES.question)) return null;
  const data = block.data as { partId?: string; questionId?: string; from?: string };
  const part = block.type === SCHOOL_TYPES.part;
  return { kind: part ? 'part' : 'question', id: (part ? data.partId : data.questionId)!, ...(data.from ? { from: data.from } : {}), block };
}

/**
 * Sub-questions stay with their head, as on the paper: a head put elsewhere
 * alone takes its sub-questions along, right after it; writing that stood
 * before them stays where it was, before the question that now follows it
 * there.
 */
function regrouped(blocks: readonly Block[], paper: ExamPaper): Block[] {
  let list = [...blocks];
  const at = (questionId: string) => list.findIndex((block) => refOf(block)?.kind === 'question' && refOf(block)!.id === questionId);
  for (const part of paper.parts) {
    part.questions.forEach((head, index) => {
      if (isSubQuestion(part, index)) return;
      const subs = subQuestionsOf(part, index).map((question) => question.id).filter((id) => at(id) >= 0);
      const from = at(head.id);
      if (from < 0 || !subs.length) return;
      // Already after it, in order, with no other question or part between.
      const refs = list.slice(from + 1).map(refOf).filter((ref): ref is Ref => ref !== null);
      if (subs.every((id, step) => refs[step]?.kind === 'question' && refs[step].id === id)) return;
      const moving = subs.map((id) => list[at(id)]);
      list = list.filter((block) => !moving.includes(block));
      list.splice(at(head.id) + 1, 0, ...moving);
    });
  }
  return list;
}

/**
 * A question the teacher dragged, with all that goes with it, as `moveQuestion`
 * takes it: its sub-questions, the writing among them, and what the last one
 * is answered on. It lands after the group it was dropped in, or after what
 * the question before it is answered on, never between them. A sub-question
 * moves among its own head's; dropped elsewhere, it stays where it was, as a
 * question dropped on what is its own does. `own`: the blocks before the move.
 */
function movedWhole(blocks: readonly Block[], own: readonly Block[], paper: ExamPaper, questionId: string): readonly Block[] {
  const place = findQuestion(paper, questionId);
  // A question is known by the id it holds: one just pasted, or an old paper's, has another for its block.
  const nameOf = (block: Block | undefined) => {
    const ref = block && refOf(block);
    return ref ? `${ref.kind}:${ref.id}` : block?.id ?? '';
  };
  const at = blocks.findIndex((block) => nameOf(block) === `question:${questionId}`);
  if (!place || at < 0) return regrouped(blocks, paper);
  const idsOf = (part: ExamPaperPart, first: number, last: number) => {
    const { inside, below } = writingOf(paper, part, first, last);
    return new Set([...part.questions.slice(first, last + 1).map(({ id }) => `question:${id}`), ...[...inside, ...below].map(({ id }) => `${BLOCK_ID.free}${id}`)]);
  };
  const { part, index } = place;
  const sub = isSubQuestion(part, index);
  const going = idsOf(part, index, sub ? index : groupEnd(part, index));
  if (going.has(nameOf(blocks[at - 1])) || going.has(nameOf(blocks[at + 1]))) return own;
  const next = blocks[at + 1];
  const list = blocks.filter((block) => !going.has(nameOf(block)));
  let to = next ? list.indexOf(next) : list.length;

  // The editor joins two texts it leaves side by side: one that goes along is taken out of the one that stays.
  const first = own.findIndex((block) => going.has(nameOf(block)));
  const [before, after] = [own[first - 1], own[first + 1]];
  if (going.has(nameOf(after)) && !blocks.some((block) => nameOf(block) === nameOf(after))) {
    const joined = list.findIndex((block) => block.id === before?.id);
    const [text, one, two] = [list[joined], before, after];
    if (text?.kind !== 'text' || one?.kind !== 'text' || two.kind !== 'text' || text.paragraphs.length !== one.paragraphs.length + two.paragraphs.length) return own;
    list[joined] = one;
  }

  const previous = list.slice(0, to).map(refOf).findLast((ref) => ref !== null);
  const beside = previous?.kind === 'question' ? findQuestion(paper, previous.id) : null;
  if (sub && !(beside && beside.part === part && groupStart(part, beside.index) === groupStart(part, index))) return own;
  if (beside) {
    const kept = idsOf(beside.part, beside.index, sub ? beside.index : groupEnd(beside.part, beside.index));
    to = Math.max(to, list.findLastIndex((block) => kept.has(nameOf(block))) + 1);
  }
  list.splice(to, 0, ...own.filter((block) => going.has(nameOf(block))));
  return list;
}

/**
 * What the document says of itself that its paper has no place for: its main
 * language, which is the paper's own (its labels and its direction go by it),
 * and what its words are written in, which is the paper's font and text size.
 */
function unkeptWhole(document: EditorDocument, base: EditorDocument): string[] {
  const keys = new Set([...Object.keys(document), ...Object.keys(base)]) as Set<keyof EditorDocument>;
  return [...keys].filter((key) => key !== 'page' && key !== 'blocks' && !same(document[key], base[key])).sort();
}

/**
 * The part or the question the document takes away though it changed since:
 * its words, its marks and its answers are not in the document, so the editor
 * could not know. A part's own fields; its questions are looked at one by one.
 */
function changedSince(from: ExamPaper, paper: ExamPaper, kept: { parts: ReadonlySet<string>; questions: ReadonlySet<string> }): string | null {
  if (from === paper) return null;
  const own = ({ questions: _questions, ...part }: ExamPaperPart) => part;
  const [parts, questions] = [new Map(from.parts.map((part) => [part.id, own(part)])), new Map(from.parts.flatMap((part) => part.questions.map((question) => [question.id, question] as const)))];
  for (const part of paper.parts) {
    if (!kept.parts.has(part.id) && !same(own(part), parts.get(part.id))) return `the part ${part.id}`;
    for (const question of part.questions) if (!kept.questions.has(question.id) && question !== questions.get(question.id) && !same(question, questions.get(question.id))) return `the question ${question.id}`;
  }
  return null;
}

/** The page the document sets, as the paper says it: only what differs from before is said. */
function pageOf(paper: ExamPaper, document: EditorDocument, base: EditorDocument): ExamPaperPage | undefined | null {
  if (same(document.page, base.page)) return paper.header.page;
  const { orientation, margins, header, footer, numbers } = document.page;
  if (typeof document.page.size !== 'string' || !margins) return null;
  if (!Object.values(margins).every(paperMarginFits) || ![header, footer].every((line) => paperRunningLineFits(line ?? ''))) return null;
  const page: ExamPaperPage = {
    ...(orientation === 'landscape' ? { orientation } : {}),
    ...(same(margins, EXAM_PAPER_PAGE.margins) ? {} : { margins }),
    ...(header ? { header } : {}), ...(footer ? { footer } : {}), ...(numbers ? { numbers } : {}),
    // The editor knows no frame: the paper's stays.
    ...(paper.header.page?.frame ? { frame: paper.header.page.frame } : {}),
  };
  return Object.keys(page).length ? page : undefined;
}

/**
 * The paper the editor's document says, after any change the editor made:
 * writing written, deleted, moved, pasted; a part or a question moved,
 * deleted or copied. Everything takes its place from where it stands among
 * the parts and questions, so a question deleted leaves what stood before it
 * before the next one, or at its part's end. A copied part or question is
 * the paper's own copy, with new ids for itself and its answers. The texts
 * are the editor's, as it left them (it joins two it left side by side); one
 * left with no words goes. What is not changed is the paper's own object,
 * and a document that changed nothing gives the paper itself. Exercises
 * numbered in order (« Exercice 2 : … ») stay so (`withExercisesNumbered`).
 *
 * `from` is the paper the change was made from: the same exam's or
 * assessment's, whose document is still this paper's, or the change is
 * refused. What only School knows (a question's words, its marks, its
 * answers) may have changed since: it is kept, and a change that would take
 * it away is refused.
 *
 * `moved`: the question dragged on the sheet, which takes along what is its
 * own (`movedWhole`). A drawing dragged from under its question is the
 * teacher's own doing: the document alone would not tell one from the other.
 *
 * `copied`: the parts and questions copied last, as they were then. A pasted
 * one is taken from there first: the paper may have it no more, or changed.
 */
export function applyDocumentChange({ owner, paper }: OwnedPaper, { document, from, moved }: DocumentChange, copied?: CopiedBlocks): AppliedChange {
  if (from.owner !== owner) return refused('owner', `the change was made from ${from.owner}, not ${owner}`);
  const base = toDocument(paper);
  if (from.paper !== paper && !same(toDocument(from.paper), base)) return refused('stale', 'the change was made from another state of the paper');
  if (same(document, base)) return { status: 'done', paper, changed: false };
  const problems = checkDocument(document, schoolHost);
  if (problems.length) return refused('invalid', problems.map((problem) => `${problem.path}: ${problem.message}`).join('; '));

  // The header, and the reading text where the paper has one, first and once: they are the paper's, not the editor's.
  const fixed = base.blocks.filter(isFixed);
  if (!same(document.blocks.slice(0, fixed.length), fixed) || document.blocks.slice(fixed.length).some(isFixed)) {
    return refused('structure', 'the header and the reading text stay first, once');
  }

  const unkeptFields = [...new Set([...unkeptWhole(document, base), ...document.blocks.flatMap(unkept)])];
  if (unkeptFields.length) return refused('format', `the paper keeps no ${unkeptFields.join(', ')}`);
  const questions = new Map(paper.parts.flatMap((part) => part.questions.map((question) => [question.id, question] as const)));
  const ownParts = new Map(paper.parts.map((part) => [part.id, part]));
  const ownWriting = new Map((paper.freeBlocks ?? []).map((block) => [block.id, block]));
  const written = document.blocks.slice(fixed.length);
  const blocks = moved === undefined ? regrouped(written, paper) : movedWhole(written, base.blocks.slice(fixed.length), paper, moved);

  // A head taken away: its first sub-question still there heads the others.
  const kept = new Set(blocks.map(refOf).filter((ref) => ref?.kind === 'question').map((ref) => ref!.id));
  const heirs = new Map<string, ExamPaperQuestion>();
  for (const part of paper.parts) {
    part.questions.forEach((head, index) => {
      if (isSubQuestion(part, index) || kept.has(head.id)) return;
      const heir = subQuestionsOf(part, index).find((question) => kept.has(question.id));
      if (heir) heirs.set(heir.id, head);
    });
  }

  const parts: ExamPaperPart[] = [];
  const writing: FreeBlock[] = [];
  const usedQuestions = new Set<string>();
  const usedParts = new Set<string>();
  const usedWriting = new Set<string>();
  let pending: FreeBlock[] = [];
  const settle = (beforeQuestionId: string | null) => {
    for (const block of pending) writing.push(block.beforeQuestionId === beforeQuestionId ? block : { ...block, beforeQuestionId });
    pending = [];
  };

  for (const block of blocks) {
    const ref = refOf(block);
    if (ref?.kind === 'part') {
      settle(null);
      const own = ownParts.get(ref.id);
      const source = own ?? (ref.from ? copied?.part(ref.from) ?? ownParts.get(ref.from) : undefined);
      if (!source || usedParts.has(ref.id)) return refused('structure', `the part ${ref.id} is not one of the paper's`);
      usedParts.add(ref.id);
      parts.push({ ...source, id: ref.id, questions: [] });
      continue;
    }
    if (ref?.kind === 'question') {
      const part = parts.at(-1);
      if (!part) return refused('structure', 'a question stands before every part');
      if (usedQuestions.has(ref.id)) return refused('structure', `the question ${ref.id} is there twice`);
      const own = questions.get(ref.id);
      const source = own ?? (ref.from ? copied?.question(ref.from) ?? questions.get(ref.from) : undefined);
      if (!source) return refused('structure', `the question ${ref.id} is not one of the paper's`);
      usedQuestions.add(ref.id);
      let question: ExamPaperQuestion = own ?? { ...copyQuestion(source), id: ref.id };
      const gone = heirs.get(question.id);
      if (gone) question = headAfter(gone, question);
      else if (question.sub && !part.questions.length) question = withoutSub(question);
      part.questions.push(question);
      settle(question.id);
      continue;
    }
    const free = freeOf(block, parts.at(-1)?.id ?? null, usedWriting, ownWriting);
    if (free) pending.push(free);
  }
  settle(null);
  const lost = changedSince(from.paper, paper, { parts: usedParts, questions: usedQuestions });
  if (lost) return refused('stale', `${lost} is taken away, and changed since`);

  const freeBlocks = writing.filter((block) => !isEmptyText(block));
  const page = pageOf(paper, document, base);
  if (page === null) return refused('format', 'the page is not one a paper may have');
  const next = withExercisesNumbered(paper, {
    ...paper,
    header: page === paper.header.page ? paper.header : withPage(paper.header, page),
    parts: parts.map((part) => {
      const own = ownParts.get(part.id);
      return own && same(own.questions.map((q) => q.id), part.questions.map((q) => q.id)) && part.questions.every((q, i) => q === own.questions[i]) ? own : part;
    }),
    ...(paper.freeBlocks || freeBlocks.length ? { freeBlocks } : {}),
  });
  if (same(next, paper)) return { status: 'done', paper, changed: false };
  if (next.parts.length > EXAM_PAPER_LIMITS.parts || next.parts.reduce((sum, part) => sum + part.questions.length, 0) > EXAM_PAPER_LIMITS.questions) {
    return refused('paper', 'more parts or questions than a paper takes');
  }
  if (paperPictureCount(next) > EXAM_PAPER_LIMITS.images || paperItemPictureCount(next) > EXAM_PAPER_LIMITS.itemPictures) return refused('paper', 'more pictures than a paper takes');
  const heavy = (next.freeBlocks ?? []).some((block) => (block.kind === 'image' && block.src.length > EXAM_PAPER_LIMITS.image)
    || (block.kind === 'table' && block.pictures?.some((picture) => picture.src.length > EXAM_PAPER_LIMITS.itemPicture)));
  if (heavy) return refused('paper', 'a picture heavier than a paper takes');
  // What the server takes of free writing and its pictures, as a paper's request.
  return freeTextFits(next.freeBlocks ?? []) && writingRequestFits(next) ? { status: 'done', paper: next, changed: true } : refused('paper', 'more writing or pictures than a paper takes');
}

function withPage(header: ExamPaper['header'], page: ExamPaperPage | undefined): ExamPaper['header'] {
  const { page: _page, ...rest } = header;
  return page ? { ...rest, page } : rest;
}

/** A text begun with nothing in it yet: a place to write, which a paper does not keep. */
export const isEmptyText = (block: { kind: string; layout?: readonly unknown[]; paragraphs?: readonly string[] }) =>
  block.kind === 'text' && !block.layout?.length && block.paragraphs?.length === 1 && !block.paragraphs[0];

/**
 * A picture as wide as the paper takes it: whole per cents of the writing's
 * room, no taller than a page, narrower beside words. The editor puts one in
 * at its full width, and draws it to any size.
 */
function fittedImage(image: FreeImageBlock): FreeImageBlock {
  const own = image.crop || image.over ? freeImageCroppedMaxWidth(image.ratio) : freeImageMaxWidth(image.ratio, image.wrap);
  const most = image.wrap ? Math.min(own, FREE_IMAGE_WRAP_MAX) : own;
  const free = image.crop || most < EXAM_PAPER_LIMITS.imageWidthMin;
  const width = Math.min(most, Math.max(free ? FREE_IMAGE_CROPPED_MIN : FREE_IMAGE_WIDTH_MIN, free || image.over ? image.width : Math.round(image.width)));
  // Lower than the paper takes, on a longer sheet, or higher over the words: as far as it may stand.
  const inset = image.inset && Math.abs(image.inset.top) > FREE_IMAGE_TOP_MAX ? { ...image.inset, top: Math.sign(image.inset.top) * FREE_IMAGE_TOP_MAX } : image.inset;
  return width === image.width && inset === image.inset ? image : { ...image, width, ...(inset ? { inset } : {}) };
}

const WRITING_ID = new RegExp(`^[a-zA-Z0-9_-]{1,${EXAM_PAPER_LIMITS.id}}$`, 'u');
/** A writing block of the document as the paper's, in the part it stands in; its gap is set once the question after it is known. */
function freeOf(block: Block, partId: string | null, used: Set<string>, own: ReadonlyMap<string, FreeBlock>): FreeBlock | null {
  const named = block.id.startsWith(BLOCK_ID.free) ? block.id.slice(BLOCK_ID.free.length) : '';
  // An id the server would refuse (another program's, a longer one) is given anew: nothing refers to a writing block by it.
  const id = WRITING_ID.test(named) && !used.has(named) ? named : newPaperId();
  used.add(id);
  const gap = { partId, beforeQuestionId: null };
  const original = own.get(id);
  // Unchanged, and in the same part: the paper's own object, so nothing is said to have changed.
  if (original && original.partId === partId && same(writingBlock(original), { ...block, id: `${BLOCK_ID.free}${id}` })) return original;
  if (block.kind === 'extension') {
    if (block.type !== SCHOOL_TYPES.answerArea) return null;
    const { count, ruling, keep } = block.data as { count: number; ruling: FreeBlock & { kind: 'lines' } extends { ruling: infer R } ? R : never; keep?: true };
    return { id, kind: 'lines', ...gap, count, ruling, ...(keep ? { keep } : {}) };
  }
  if (block.kind === 'text') {
    const { id: _id, kind: _kind, layout, ...rest } = block;
    const text: FreeTextBlock = {
      ...rest, id, kind: 'text', ...gap,
      ...(layout?.length ? { layout: layout.map(({ annotations, ...item }) => {
        const points = annotations?.[SCHOOL_TYPES.points];
        return { ...item, ...(typeof points === 'number' ? { points } : {}), ...(annotations?.[SCHOOL_TYPES.written] === true ? { pointsWritten: true } : {}) };
      }) } : {}),
    } as FreeTextBlock;
    return text;
  }
  const { id: _id, ...rest } = block;
  const free = { ...rest, id, ...gap } as FreeBlock;
  return free.kind === 'image' ? fittedImage(free) : free;
}
