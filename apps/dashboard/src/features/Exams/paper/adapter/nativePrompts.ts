import { EXAM_PAPER_TEXT_SCALE, questionRuns, withQuestionRuns, type ExamPaper, type ExamPaperQuestion } from '@sms/contracts';
import type { Block, EditorDocument, EditorHost, ExtensionBlock, TextBlock } from 'najm-editor';
import { groupPoints, isSubQuestion, languageInPart, questionLetters, questionNumbers, partLanguage, showsPoints, subQuestionsOf } from '@/features/Exams/paper/config/examPaperModel';
import { exerciseHeading, namedNumber } from '@/features/Exams/paper/config/exerciseNames';
import { alike } from './alike';
import { applyDocumentChange, type AppliedChange, type DocumentChange, type OwnedPaper } from './applyDocumentChange';
import type { CopiedBlocks } from './copied';
import { documentBlockId, schoolHost, SCHOOL_TYPES } from './schoolHost';
import { toDocument } from './toDocument';

/**
 * F4a of the continuous editing plan, a trial no teacher sees: the words of a
 * few short answers as the editor's own text, followed by the rest of the
 * question (its picture, its lines), in place of one block of School's. The
 * paper is stored as it always was, and each change maps back to it.
 *
 * `ASK`, on the first paragraph of a question's words, says a question begins
 * there; the rest of the question, right after them, says which one.
 */
const ASK = 'school.ask';
export const askId = (questionId: string) => documentBlockId(`ask:${questionId}`);

/** The questions drawn so: short answers, with nothing in their words that the editor's text cannot hold. */
export const nativeQuestions = (paper: ExamPaper, most = 2): ReadonlySet<string> => new Set(paper.parts.flatMap((part) => part.questions)
  .filter((question) => question.type === 'short_answer' && !question.linePictures?.some(Boolean)).slice(0, most).map(({ id }) => id));

export const nativeHost: EditorHost = {
  ...schoolHost,
  annotations: { ...schoolHost.annotations, [ASK]: (value) => (typeof value === 'string' && value ? [] : [{ path: '', message: 'must be an id' }]) },
  extensions: {
    ...schoolHost.extensions,
    [SCHOOL_TYPES.question]: {
      ...schoolHost.extensions![SCHOOL_TYPES.question],
      check: (data) => { const { rest: _rest, ...own } = data as Record<string, never>; return schoolHost.extensions![SCHOOL_TYPES.question].check(own); },
      copy: (data, newId) => ({ ...(schoolHost.extensions![SCHOOL_TYPES.question].copy!(data, newId) as object), ...((data as { rest?: true }).rest ? { rest: true } : {}) }),
    },
  },
};

/** The questions drawn so on this page: none, unless a developer asks for it (`?words=native`, `&most=` how many). */
export function trialQuestions(paper: ExamPaper): ReadonlySet<string> | null {
  if (process.env.NODE_ENV === 'production' || typeof window === 'undefined') return null;
  const asked = new URLSearchParams(window.location.search);
  return asked.get('words') === 'native' ? nativeQuestions(paper, Number(asked.get('most') ?? 2)) : null;
}

/**
 * The number, the bold instruction and the points after its words, as the
 * paper prints them (PAPER_CSS's `.q-head`): the editor draws no mark before
 * a text, and sets a paragraph's at the margin. The number is no text: it is
 * not selected, copied or saved.
 */
export function nativeCss(paper: ExamPaper, ids: ReadonlySet<string>): string {
  const [numbers, letters] = [questionNumbers(paper), questionLetters(paper)];
  return paper.parts.flatMap((part) => part.questions.map((question, at) => {
    if (!ids.has(question.id)) return '';
    const [words, rest] = [`.najm-editor [data-block="${askId(question.id)}"]`, `.najm-editor [data-block="${documentBlockId(`q:${question.id}`)}"]`];
    const sub = isSubQuestion(part, at);
    const language = languageInPart(part, at, partLanguage(part, paper.language));
    const named = sub ? null : exerciseHeading(paper, part, question, numbers.get(question.id) ?? at + 1, language);
    const number = sub ? `${letters.get(question.id)})` : named ?? (namedNumber(question.prompt) === null ? String(numbers.get(question.id)) : '');
    const scale = EXAM_PAPER_TEXT_SCALE[question.textSize ?? paper.header.textSize ?? 'normal'];
    const own = scale / EXAM_PAPER_TEXT_SCALE[paper.header.textSize ?? 'normal'];
    const first = `${words}>[data-paragraph="0"]`;
    const mark = named ? 'font-weight:700;text-decoration:underline;line-height:1;grid-column:1/-1;'
      : sub ? 'font-weight:700;grid-column:1;grid-row:1/span 200;'
        : `grid-column:1;grid-row:1/span 200;display:flex;align-items:center;justify-content:center;box-sizing:border-box;min-width:${5.6 * scale}mm;height:${5.6 * scale}mm;padding:0 1mm;margin-top:0.4mm;border-radius:999px;background:#1f2937;color:#fff;font-size:${9 * scale}pt;font-weight:700;line-height:1;`;
    const plainLine = paper.header.kind === 'continuous' && !sub && !named;
    return `${words}{display:grid;grid-template-columns:auto minmax(0,1fr);align-items:start;padding-top:1.2mm;margin:0;${own === 1 ? '' : `font-size:${own}em;`}${sub ? `margin-inline-start:${7.6 * scale}mm;` : ''}${number && !named ? 'column-gap:2mm;' : ''}}
${words}>[data-paragraph]{grid-column:${number && !named ? '2' : '1/-1'}}
${number ? `${words}::before{content:${JSON.stringify(number)};${mark}}` : ''}
${first}::first-line{font-weight:700;${plainLine ? 'text-decoration:underline;' : ''}}
${first}[data-note]{padding-inline-end:0}
${first}[data-note]::after{position:static;display:inline-block;margin-inline-start:1.5mm}
${rest} .q-head>.num{height:0;overflow:hidden;visibility:hidden;margin:0}
${rest} .q-head .prompt>:not(.q-pic){display:none}
${rest} .q{padding-top:0}`;
  })).join('\n');
}

const isRest = (block: Block | undefined): block is ExtensionBlock => block?.kind === 'extension' && block.type === SCHOOL_TYPES.question && (block.data as { rest?: true }).rest === true;
const idOf = (block: ExtensionBlock) => (block.data as { questionId: string }).questionId;

function wordsBlock(paper: ExamPaper, question: ExamPaperQuestion): TextBlock {
  const part = paper.parts.find((item) => item.questions.includes(question))!;
  const at = part.questions.indexOf(question);
  const points = isSubQuestion(part, at) || !subQuestionsOf(part, at).length ? question.points : groupPoints(part, at);
  const runs = questionRuns(question, 'prompt');
  return {
    id: askId(question.id), kind: 'text', paragraphs: question.prompt.split('\n'), ...(runs.length ? { runs } : {}),
    // Never the last line of a page before its answer lines.
    layout: question.prompt.split('\n').map((_, index) => ({
      index, keepNext: true, ...(index ? {} : { annotations: { [ASK]: question.id, ...(showsPoints(paper) && points > 0 ? { [SCHOOL_TYPES.points]: points } : {}) } }),
    })),
  } as TextBlock;
}

/** The paper's document, the words of these questions as the editor's own text before the rest of each. */
export function toNativeDocument(paper: ExamPaper, ids: ReadonlySet<string>): EditorDocument {
  const questions = new Map(paper.parts.flatMap((part) => part.questions.map((question) => [question.id, question] as const)));
  const document = toDocument(paper);
  return {
    ...document,
    blocks: document.blocks.flatMap((block): Block[] => {
      const question = block.kind === 'extension' && block.type === SCHOOL_TYPES.question && ids.has(idOf(block)) ? questions.get(idOf(block)) : undefined;
      return question ? [wordsBlock(paper, question), { ...block, data: { ...(block as ExtensionBlock).data as object, rest: true } } as Block] : [block];
    }),
  };
}

type Words = { prompt: string; runs: NonNullable<TextBlock['runs']>; unkept: string[] };
/** Some paragraphs of a text, and their runs from the first of them. */
function slice(text: TextBlock, from: number, to: number): TextBlock {
  const start = text.paragraphs.slice(0, from).reduce((sum, line) => sum + line.length + 1, 0);
  const end = start + text.paragraphs.slice(from, to).join('\n').length;
  const { runs, layout, ...rest } = text;
  const kept = (runs ?? []).filter((run) => run.end > start && run.start < end).map((run) => ({ ...run, start: Math.max(run.start, start) - start, end: Math.min(run.end, end) - start }));
  const said = (layout ?? []).filter((item) => item.index >= from && item.index < to).map((item) => ({ ...item, index: item.index - from }));
  return { ...rest, paragraphs: text.paragraphs.slice(from, to), ...(kept.length ? { runs: kept } : {}), ...(said.length ? { layout: said } : {}) } as TextBlock;
}
/** Words that are no question's any more: ordinary writing, without what was said of the question. */
function plain(text: TextBlock): TextBlock {
  const begins = text.layout?.find((item) => item.annotations?.[ASK] !== undefined)?.index ?? Infinity;
  const layout = (text.layout ?? []).flatMap(({ annotations, keepNext, ...said }) => {
    const item = { ...said, ...(keepNext && said.index < begins ? { keepNext } : {}) };
    const { [ASK]: asked, [SCHOOL_TYPES.points]: points, ...others } = annotations ?? {};
    const kept = { ...others, ...(asked === undefined && points !== undefined ? { [SCHOOL_TYPES.points]: points } : {}) };
    const next = { ...item, ...(Object.keys(kept).length ? { annotations: kept } : {}) };
    return Object.keys(next).length > 1 ? [next] : [];
  });
  const { layout: _layout, ...rest } = text;
  return { ...rest, ...(layout.length ? { layout } : {}) } as TextBlock;
}

/**
 * The document as School's own again, and the words each question has in it.
 * The rest of a question says which one it is; the words before it, from the
 * last paragraph said to begin a question, are its.
 */
export function foldNative(document: EditorDocument): { document: EditorDocument; words: Map<string, Words> } {
  const words = new Map<string, Words>();
  const blocks: Block[] = [];
  for (const block of document.blocks) {
    if (!isRest(block)) { blocks.push(block); continue; }
    const { rest: _rest, ...data } = block.data as { rest: true; questionId: string };
    const before = blocks.at(-1);
    const from = before?.kind === 'text' ? before.layout?.findLast((item) => item.annotations?.[ASK] !== undefined)?.index ?? -1 : -1;
    if (before?.kind === 'text' && from >= 0) {
      blocks.pop();
      if (from > 0) blocks.push(slice(before, 0, from));
      const own = slice(before, from, before.paragraphs.length);
      const unkept = [...new Set([
        ...(own.layout ?? []).flatMap(({ index: _index, annotations: _annotations, keepNext: _keepNext, ...item }) => Object.keys(item)),
        ...(own.paragraphs.some((line) => line.includes('\n')) ? ['softBreak'] : []),
      ])].sort();
      words.set(idOf(block), { prompt: own.paragraphs.join('\n'), runs: own.runs ?? [], unkept });
    } else words.set(idOf(block), { prompt: '', runs: [], unkept: [] });
    blocks.push({ ...block, data } as Block);
  }
  return { document: { ...document, blocks: blocks.map((block) => (block.kind === 'text' ? plain(block) : block)) }, words };
}

const withWords = (paper: ExamPaper, words: ReadonlyMap<string, Words>): ExamPaper => {
  let changed = false;
  const parts = paper.parts.map((part) => {
    const questions = part.questions.map((question) => {
      const own = words.get(question.id);
      if (!own || (own.prompt === question.prompt && alike(own.runs, questionRuns(question, 'prompt')))) return question;
      changed = true;
      return withQuestionRuns({ ...question, prompt: own.prompt }, 'prompt', own.runs as Parameters<typeof withQuestionRuns>[2]);
    });
    return questions.some((question, index) => question !== part.questions[index]) ? { ...part, questions } : part;
  });
  return changed ? { ...paper, parts } : paper;
};

/** `applyDocumentChange`, for a document whose questions' words are the editor's own. `unkept`: what the paper's format has no place for. */
export function applyNativeChange({ owner, paper }: OwnedPaper, { document, from, moved }: DocumentChange, ids: ReadonlySet<string>, copied?: CopiedBlocks): AppliedChange {
  if (from.paper !== paper && !alike(toNativeDocument(from.paper, ids), toNativeDocument(paper, ids))) return { status: 'refused', reason: 'stale', detail: 'the change was made from another state of the paper' };
  const folded = foldNative(document);
  const unkept = [...new Set([...folded.words.values()].flatMap((item) => item.unkept))];
  if (unkept.length) return { status: 'refused', reason: 'format', detail: `a question's words keep no ${unkept.join(', ')}` };
  const written = withWords(paper, folded.words);
  const result = applyDocumentChange({ owner, paper: written }, { document: folded.document, from: { owner, paper: written }, moved }, copied);
  if (result.status === 'refused') return result;
  // A question just pasted has its words here for the first time.
  const next = withWords(result.paper, folded.words);
  return { status: 'done', paper: next, changed: next !== paper };
}
