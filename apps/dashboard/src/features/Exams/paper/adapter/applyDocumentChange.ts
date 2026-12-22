import { EXAM_PAPER_LIMITS, EXAM_PAPER_PAGE, WRITING_FONT_VALUES, WRITING_LIMITS, freeTextFits, type ExamPaper, type ExamPaperPage, type ExamPaperPart, type ExamPaperQuestion, type FreeBlock, type FreeTextBlock } from '@sms/contracts';
import { checkDocument, type Block, type EditorDocument, type ExtensionBlock } from 'najm-editor';
import { copyQuestion, isSubQuestion, newPaperId, subQuestionsOf, withoutSub } from '@/features/Exams/paper/config/examPaperModel';
import { writingRequestFits } from '@/features/Exams/paper/config/paperFreeText';
import { BLOCK_ID, SCHOOL_TYPES, schoolHost } from './schoolHost';
import { toDocument, writingBlock } from './toDocument';

/**
 * Why a document is not taken back into its paper. `stale`: it was not made
 * from this paper as it is now; `invalid`: it is not a document School's
 * blocks allow; `structure`: a question before every part, one twice, or one
 * the paper does not know; `paper`: the paper it gives is not one the server
 * takes (its limits, its page).
 */
export type DocumentRefusal = 'stale' | 'invalid' | 'structure' | 'paper';
export type AppliedChange = { status: 'done'; paper: ExamPaper; changed: boolean } | { status: 'refused'; reason: DocumentRefusal; detail: string };

type Ref = { kind: 'part' | 'question'; id: string; from?: string; block: ExtensionBlock };

const refused = (reason: DocumentRefusal, detail: string): AppliedChange => ({ status: 'refused', reason, detail });

/**
 * What a paper keeps of a paragraph and of words (`WritingLayout`,
 * `WritingStyle`), and where it keeps them narrower than the editor: a size
 * from 6 to 72 points, one of the paper's fonts, room up to 72 points. The
 * server would refuse the rest; it is said here first, never dropped.
 */
const PAPER_LAYOUT = new Set(['index', 'title', 'align', 'spacing', 'lineSpacing', 'direction', 'list', 'indent', 'indentStart', 'indentEnd', 'firstLine', 'tabs', 'before', 'after', 'pageBreak', 'annotations']);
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
const same = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other);

function refOf(block: Block): Ref | null {
  if (block.kind !== 'extension' || (block.type !== SCHOOL_TYPES.part && block.type !== SCHOOL_TYPES.question)) return null;
  const data = block.data as { partId?: string; questionId?: string; from?: string };
  const part = block.type === SCHOOL_TYPES.part;
  return { kind: part ? 'part' : 'question', id: (part ? data.partId : data.questionId)!, ...(data.from ? { from: data.from } : {}), block };
}

/**
 * Sub-questions stay with their head, as on the paper: a head the editor moved
 * alone takes its sub-questions along, right after it; writing that stood
 * before them stays where it was, before the question that now follows it
 * there, as `moveQuestion` leaves it.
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

/** The page the document sets, as the paper says it: only what differs from before is said. */
function pageOf(paper: ExamPaper, document: EditorDocument, base: EditorDocument): ExamPaperPage | undefined | null {
  if (same(document.page, base.page)) return paper.header.page;
  const { orientation, margins, header, footer, numbers } = document.page;
  if (typeof document.page.size !== 'string' || !margins) return null;
  if (Object.values(margins).some((side) => side < EXAM_PAPER_PAGE.marginMin || side > EXAM_PAPER_PAGE.marginMax)) return null;
  const page: ExamPaperPage = {
    ...(orientation === 'landscape' ? { orientation } : {}),
    ...(same(margins, EXAM_PAPER_PAGE.margins) ? {} : { margins }),
    ...(header ? { header } : {}), ...(footer ? { footer } : {}), ...(numbers ? { numbers } : {}),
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
 * and a document that changed nothing gives the paper itself.
 *
 * `base` is the document the change was made from: it must be this paper's,
 * or the change is refused as stale.
 */
export function applyDocumentChange(paper: ExamPaper, document: EditorDocument, base: EditorDocument): AppliedChange {
  if (!same(base, toDocument(paper))) return refused('stale', 'the change was made from another state of the paper');
  if (same(document, base)) return { status: 'done', paper, changed: false };
  const problems = checkDocument(document, schoolHost);
  if (problems.length) return refused('invalid', problems.map((problem) => `${problem.path}: ${problem.message}`).join('; '));

  const unkeptFields = [...new Set(document.blocks.flatMap(unkept))];
  if (unkeptFields.length) return refused('paper', `the paper keeps no ${unkeptFields.join(', ')}`);
  const questions = new Map(paper.parts.flatMap((part) => part.questions.map((question) => [question.id, question] as const)));
  const ownParts = new Map(paper.parts.map((part) => [part.id, part]));
  const ownWriting = new Map((paper.freeBlocks ?? []).map((block) => [block.id, block]));
  const blocks = regrouped(document.blocks, paper);

  // A head taken away: its first sub-question still there heads the others.
  const kept = new Set(blocks.map(refOf).filter((ref) => ref?.kind === 'question').map((ref) => ref!.id));
  const heirs = new Set<string>();
  for (const part of paper.parts) {
    part.questions.forEach((head, index) => {
      if (isSubQuestion(part, index) || kept.has(head.id)) return;
      const heir = subQuestionsOf(part, index).find((question) => kept.has(question.id));
      if (heir) heirs.add(heir.id);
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
      const source = own ?? (ref.from ? ownParts.get(ref.from) : undefined);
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
      const source = own ?? (ref.from ? questions.get(ref.from) : undefined);
      if (!source) return refused('structure', `the question ${ref.id} is not one of the paper's`);
      usedQuestions.add(ref.id);
      let question: ExamPaperQuestion = own ?? { ...copyQuestion(source), id: ref.id };
      if (heirs.has(question.id) || (question.sub && !part.questions.length)) question = withoutSub(question);
      part.questions.push(question);
      settle(question.id);
      continue;
    }
    const free = freeOf(block, parts.at(-1)?.id ?? null, usedWriting, ownWriting);
    if (free) pending.push(free);
  }
  settle(null);

  const freeBlocks = writing.filter((block) => !(block.kind === 'text' && !block.layout?.length && block.paragraphs.length === 1 && !block.paragraphs[0]));
  const page = pageOf(paper, document, base);
  if (page === null) return refused('paper', 'the page is not one a paper may have');
  const next: ExamPaper = {
    ...paper,
    header: page === paper.header.page ? paper.header : withPage(paper.header, page),
    parts: parts.map((part) => {
      const own = ownParts.get(part.id);
      return own && same(own.questions.map((q) => q.id), part.questions.map((q) => q.id)) && part.questions.every((q, i) => q === own.questions[i]) ? own : part;
    }),
    ...(paper.freeBlocks || freeBlocks.length ? { freeBlocks } : {}),
  };
  if (same(next, paper)) return { status: 'done', paper, changed: false };
  if (next.parts.length > EXAM_PAPER_LIMITS.parts || next.parts.reduce((sum, part) => sum + part.questions.length, 0) > EXAM_PAPER_LIMITS.questions) {
    return refused('paper', 'more parts or questions than a paper takes');
  }
  // What the server takes of free writing and its pictures, as a paper's request.
  return freeTextFits(next.freeBlocks ?? []) && writingRequestFits(next) ? { status: 'done', paper: next, changed: true } : refused('paper', 'more writing or pictures than a paper takes');
}

function withPage(header: ExamPaper['header'], page: ExamPaperPage | undefined): ExamPaper['header'] {
  const { page: _page, ...rest } = header;
  return page ? { ...rest, page } : rest;
}

/** A writing block of the document as the paper's, in the part it stands in; its gap is set once the question after it is known. */
function freeOf(block: Block, partId: string | null, used: Set<string>, own: ReadonlyMap<string, FreeBlock>): FreeBlock | null {
  const named = block.id.startsWith(BLOCK_ID.free) ? block.id.slice(BLOCK_ID.free.length) : '';
  const id = named && !used.has(named) ? named : newPaperId();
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
        return { ...item, ...(typeof points === 'number' ? { points } : {}) };
      }) } : {}),
    } as FreeTextBlock;
    return text;
  }
  const { id: _id, ...rest } = block;
  return { ...rest, id, ...gap } as FreeBlock;
}
