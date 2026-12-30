import type { Block, EditorDocument, ExtensionBlock, TextBlock } from 'najm-editor';
import { documentBlockId, SCHOOL_TYPES } from './schoolHost';

/**
 * A question whose words are the document's own is two blocks: its words,
 * then the rest of it (`rest`). `ASK`, on the first paragraph of the words,
 * says they are that question's; the rest says it again. Whatever the editor
 * joins, copies or moves, the words of a question are those from its `ASK` to
 * the rest that follows.
 */
export const ASK = 'school.ask';
/** On the paragraph of a question's words its picture stands under: the room that picture takes, as `[width, shape]` (`pictureLine`). */
export const PICTURED = 'school.picture';
export const askId = (questionId: string) => documentBlockId(`ask:${questionId}`);
/** The words of any question on the sheet, whatever its ID (`documentBlockId`). */
export const ASKED_TEXT = `[data-block^="ask:"],[data-block^="${documentBlockId('ask:é').slice(0, -4)}"]`;

export const isRest = (block: Block | undefined): block is ExtensionBlock => block?.kind === 'extension' && block.type === SCHOOL_TYPES.question && (block.data as { rest?: true }).rest === true;
export const idOf = (block: ExtensionBlock) => (block.data as { questionId: string }).questionId;
/** The question a pasted one was copied from. */
export const sourceOf = (block: ExtensionBlock) => (block.data as { from?: string }).from;
export const wordsOf = (block: TextBlock) => block.paragraphs.join('\n');

type Layout = NonNullable<TextBlock['layout']>[number];
const made = (text: TextBlock, paragraphs: string[], runs: NonNullable<TextBlock['runs']>, layout: Layout[]): TextBlock => {
  const { runs: _runs, layout: _layout, ...rest } = text;
  return { ...rest, paragraphs, ...(runs.length ? { runs } : {}), ...(layout.length ? { layout } : {}) } as TextBlock;
};
const without = ({ annotations, ...item }: Layout, types: readonly string[]): Layout => {
  const kept = Object.fromEntries(Object.entries(annotations ?? {}).filter(([type]) => !types.includes(type)));
  return { ...item, ...(Object.keys(kept).length ? { annotations: kept } : {}) };
};

/** Some characters of a text, with their looks. What is said of a paragraph's beginning (its marks, its page) stays with it. */
export function cutText(text: TextBlock, start: number, end = wordsOf(text).length): TextBlock {
  const words = wordsOf(text);
  const before = words.slice(0, start);
  const first = before.split('\n').length - 1;
  const paragraphs = words.slice(start, end).split('\n');
  const whole = !before || before.endsWith('\n');
  const runs = (text.runs ?? []).filter((run) => run.end > start && run.start < end).map((run) => ({ ...run, start: Math.max(run.start, start) - start, end: Math.min(run.end, end) - start }));
  const layout = (text.layout ?? []).filter(({ index }) => index >= first && index < first + paragraphs.length).map((item) => {
    if (item.index > first || whole) return { ...item, index: item.index - first };
    const { pageBreak: _pageBreak, annotations: _annotations, ...kept } = item;
    return { ...kept, index: 0 };
  }).filter((item) => Object.keys(item).length > 1);
  return made(text, paragraphs, runs, layout);
}

/** One text of two, the second's paragraphs after the first's. */
export function joinText(one: TextBlock, two: TextBlock): TextBlock {
  const [length, count] = [wordsOf(one).length + 1, one.paragraphs.length];
  return made(one, [...one.paragraphs, ...two.paragraphs], [...(one.runs ?? []), ...(two.runs ?? []).map((run) => ({ ...run, start: run.start + length, end: run.end + length }))],
    [...(one.layout ?? []), ...(two.layout ?? []).map((item) => ({ ...item, index: item.index + count }))]);
}

/** Where a question's words begin in a text, by its paragraph: the whole of the one that bears its name. -1 when none of them are there. */
export function askedAt(block: Block | undefined, ids: readonly (string | undefined)[]) {
  if (block?.kind !== 'text') return -1;
  if (ids.some((id) => id !== undefined && block.id === askId(id))) return 0;
  return block.layout?.find((item) => { const id = item.annotations?.[ASK]; return typeof id === 'string' && ids.includes(id); })?.index ?? -1;
}

/** The questions said to begin in a text after its first paragraph, last first. */
export const beginsIn = (text: TextBlock) => (text.layout ?? []).flatMap(({ index, annotations }) => { const id = annotations?.[ASK]; return index > 0 && typeof id === 'string' ? [{ index, id }] : []; }).reverse();
/** The same words, no question's. */
export const unasked = (text: TextBlock): TextBlock => made(text, text.paragraphs, text.runs ?? [], (text.layout ?? []).map((item) => without(item, [ASK])).filter((item) => Object.keys(item).length > 1));

/** The same words, said to be this question's from their first paragraph. */
export function asked(text: TextBlock, questionId: string): TextBlock {
  const layout = (text.layout ?? []).map((item) => without(item, [ASK])).filter((item) => Object.keys(item).length > 1);
  const first = layout.find(({ index }) => index === 0);
  return {
    ...text, id: askId(questionId),
    layout: [{ ...first, index: 0, annotations: { ...first?.annotations, [ASK]: questionId } }, ...layout.filter(({ index }) => index > 0)],
  } as TextBlock;
}

/** Ordinary writing: what was said of a question goes from the paragraphs that were its. */
function plain(text: TextBlock): TextBlock {
  const begins = text.layout?.find((item) => item.annotations?.[ASK] !== undefined)?.index ?? Infinity;
  const layout = (text.layout ?? []).map(({ keepNext, ...said }) => {
    const item = without(said, [PICTURED, ...(said.annotations?.[ASK] === undefined ? [] : [ASK, SCHOOL_TYPES.points])]);
    return keepNext && said.index < begins ? { ...item, keepNext } : item;
  }).filter((item) => Object.keys(item).length > 1);
  return made(text, text.paragraphs, text.runs ?? [], layout);
}

export type Words = { prompt: string; runs: NonNullable<TextBlock['runs']>; /** What of their paragraphs a question does not keep. */ unkept: string[] };

/** The document as School's own again (`toDocument`), and the words each question has in it. */
export function foldNative(document: EditorDocument): { document: EditorDocument; words: Map<string, Words> } {
  const words = new Map<string, Words>();
  const blocks: Block[] = [];
  for (const block of document.blocks) {
    if (!isRest(block)) { blocks.push(block); continue; }
    const { rest: _rest, ...data } = block.data as { rest: true; questionId: string };
    const before = blocks.at(-1);
    const from = askedAt(before, [idOf(block), sourceOf(block)]);
    if (before?.kind === 'text' && from >= 0) {
      const start = before.paragraphs.slice(0, from).reduce((sum, line) => sum + line.length + 1, 0);
      blocks.pop();
      if (from > 0) blocks.push(cutText(before, 0, start - 1));
      const own = cutText(before, start);
      const unkept = [...new Set((own.layout ?? []).flatMap(({ index: _index, annotations: _annotations, keepNext: _keepNext, ...item }) => Object.keys(item)))].sort();
      words.set(idOf(block), { prompt: wordsOf(own).replace(/\u2028/gu, '\n'), runs: own.runs ?? [], unkept });
    } else words.set(idOf(block), { prompt: '', runs: [], unkept: [] });
    blocks.push({ ...block, data } as Block);
  }
  return { document: { ...document, blocks: blocks.map((block) => (block.kind === 'text' ? plain(block) : block)) }, words };
}
