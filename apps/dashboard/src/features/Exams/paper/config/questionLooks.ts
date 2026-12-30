import type { TextCommand } from 'najm-editor';
import {
  questionRuns, questionText, tidyLook, withLooks, withQuestionRuns, WRITING_FONT_VALUES,
  type ExamPaperLook, type ExamPaperQuestion, type FreeTextBlock, type WritingFont, type WritingRun,
} from '@sms/contracts';
import { boldWords, wordAt } from './paperBold';
import { formatWriting, replaceWriting, writingPieces, writingState, WRITING_STYLE_KEYS, writtenText, type CharacterCommand, type TextRange, type WritingState } from './writingFormat';

/**
 * The looks of a question's texts (examPaperLooks), as the paper is edited:
 * they follow the words, the rows and the ids they belong to, and take the
 * ribbon's commands as free writing does, by the same rules (writingFormat).
 */

/** A question's text as a writing of its own, for writingFormat to work on. */
const writingOf = (text: string, runs: readonly WritingRun[]): FreeTextBlock => ({
  kind: 'text', id: '', partId: '', beforeQuestionId: null, paragraphs: text.split('\n'), ...(runs.length ? { runs: [...runs] } : {}),
});

/** The runs once the text changed from `before` to `after`: what was put in place of other words looks as they did. */
export function movedLook(before: string, after: string, runs: readonly WritingRun[]): WritingRun[] {
  if (before === after || !runs.length) return [...runs];
  const shortest = Math.min(before.length, after.length);
  let start = 0;
  while (start < shortest && before[start] === after[start]) start += 1;
  let tail = 0;
  while (tail < shortest - start && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail += 1;
  const next = replaceWriting(writingOf(before, runs), { start, end: before.length - tail }, after.slice(start, after.length - tail));
  return tidyLook(after, next.runs);
}

/** For each item of a list once changed, the one it was: rows kept at both ends, one moved found by what it says, one changed by its place; -1 for a new one. */
export function rowsFrom(before: readonly string[], after: readonly string[]): number[] {
  const shortest = Math.min(before.length, after.length);
  let head = 0;
  while (head < shortest && before[head] === after[head]) head += 1;
  let tail = 0;
  while (tail < shortest - head && before[before.length - 1 - tail] === after[after.length - 1 - tail]) tail += 1;
  const from = after.map((_, index) => (index < head ? index : index >= after.length - tail ? index - after.length + before.length : -1));
  const left = before.slice(0, before.length - tail).map((_, index) => index).slice(head);
  const middle = from.flatMap((source, index) => (source < 0 ? [index] : []));
  const still = middle.filter((index) => {
    const same = left.findIndex((source) => before[source] === after[index]);
    if (same < 0) return true;
    from[index] = left.splice(same, 1)[0];
    return false;
  });
  still.forEach((index, place) => { if (place < left.length) from[index] = left[place]; });
  return from;
}

/** Where a text of the question once changed was in it before: rows are known by their place alone. */
function sources(before: ExamPaperQuestion, after: ExamPaperQuestion): (at: string) => string | undefined {
  const sentences = rowsFrom(before.sentences, after.sentences);
  const [was, now] = [before.table, after.table];
  const down = (table: typeof was) => table.columns.map((column, index) => JSON.stringify([column, ...table.rows.map((row) => row[index] ?? '')]));
  const across = (table: typeof was) => table.rows.map((row) => JSON.stringify(row));
  const columns = was.rows.length === now.rows.length ? rowsFrom(down(was), down(now)) : now.columns.map((_, index) => (index < was.columns.length ? index : -1));
  const rows = was.columns.length === now.columns.length ? rowsFrom(across(was), across(now)) : now.rows.map((_, index) => (index < was.rows.length ? index : -1));
  return (at) => {
    const [kind, first, second] = at.split(':');
    const place = (from: number[], index: string) => { const source = from[Number(index)]; return source === undefined || source < 0 ? undefined : source; };
    if (kind === 'sentence') { const row = place(sentences, first); return row === undefined ? undefined : `sentence:${row}`; }
    if (kind === 'column') { const column = place(columns, first); return column === undefined ? undefined : `column:${column}`; }
    if (kind === 'cell') {
      const [row, column] = [place(rows, first), place(columns, second)];
      return row === undefined || column === undefined ? undefined : `cell:${row}:${column}`;
    }
    return at;
  };
}

/** The names a list's texts have now, for those looked at from where they were. */
function placesNow(after: ExamPaperQuestion): string[] {
  return [
    ...after.sentences.map((_, index) => `sentence:${index}`),
    ...after.table.columns.map((_, index) => `column:${index}`),
    ...after.table.rows.flatMap((row, index) => row.map((_, cell) => `cell:${index}:${cell}`)),
  ];
}
const LISTED = /^(?:sentence|column|cell):/u;

/**
 * The question once changed, its looks with the words and rows they belong
 * to. A look the change set itself is left as it set it.
 */
export function withLooksMoved(before: ExamPaperQuestion, after: ExamPaperQuestion): ExamPaperQuestion {
  if (!before.looks?.length || before === after) return after;
  const { sentences, table, prompt, expected, choices, pairs, labels } = after;
  if (after.looks === before.looks && sentences === before.sentences && table === before.table && prompt === before.prompt
    && expected === before.expected && choices === before.choices && pairs === before.pairs && labels === before.labels) return after;
  const old = new Map(before.looks.map((look) => [look.at, look]));
  const now = new Map((after.looks ?? []).map((look) => [look.at, look]));
  // Set by the change: another object than before, or gone.
  const set = new Set([...[...now].filter(([at, look]) => old.get(at) !== look).map(([at]) => at), ...[...old.keys()].filter((at) => !now.has(at))]);
  const from = sources(before, after);
  const looks: ExamPaperLook[] = [];
  const names = new Set([...now.keys(), ...(before.looks.some(({ at }) => LISTED.test(at)) ? placesNow(after) : [])]);
  for (const at of names) {
    if (set.has(at) && now.has(at)) { looks.push(now.get(at)!); continue; }
    if (set.has(at) && !LISTED.test(at)) continue;
    const source = from(at);
    const look = source === undefined ? undefined : old.get(source);
    const text = questionText(after, at);
    if (!look || !text || (set.has(at) && source === at)) continue;
    const was = questionText(before, look.at) ?? '';
    const runs = was === text ? look.runs : movedLook(was, text, look.runs);
    if (runs.length) looks.push(look.at === at && runs === look.runs ? look : { at, runs });
  }
  const same = looks.length === after.looks?.length && looks.every((look, index) => look === after.looks![index]);
  return same ? after : withLooks(after, looks);
}

/**
 * A question made of written words, as large and in the same font as most of
 * them were: its choices and rows would else go back to the paper's own size
 * beside words that keep theirs. A text that has a look already keeps it.
 */
export function withWritingLook(question: ExamPaperQuestion, from: readonly { block: FreeTextBlock; start: number; end: number }[]): ExamPaperQuestion {
  const looks = new Map<string, { style: Pick<WritingRun, 'pt' | 'font'>; letters: number }>();
  let letters = 0;
  for (const { block, start, end } of from) {
    const value = writtenText(block);
    const count = (first: number, last: number) => value.slice(first, last).replace(/\s/gu, '').length;
    letters += count(start, end);
    for (const run of block.runs ?? []) {
      const style = { ...(run.pt ? { pt: run.pt } : {}), ...(run.font ? { font: run.font } : {}) };
      const own = Math.max(0, count(Math.max(start, run.start), Math.min(end, run.end)));
      const key = JSON.stringify(style);
      if (key !== '{}' && run.end > start && run.start < end) looks.set(key, { style, letters: own + (looks.get(key)?.letters ?? 0) });
    }
  }
  const usual = [...looks.values()].find((look) => look.letters * 2 > letters)?.style;
  if (!usual) return question;
  const has = new Set(question.looks?.map(({ at }) => at));
  const names = ['prompt', ...question.choices.map(({ id }) => `choice:${id}`), ...question.pairs.flatMap(({ id }) => [`pair:${id}:left`, `pair:${id}:right`]),
    ...(question.labels ?? []).map(({ id }) => `label:${id}`), ...placesNow(question)];
  const added = names.flatMap((at): ExamPaperLook[] => {
    const text = has.has(at) ? '' : questionText(question, at);
    return text?.trim() ? [{ at, runs: [{ start: 0, end: text.length, ...usual }] }] : [];
  });
  return added.length ? withLooks(question, [...(question.looks ?? []), ...added]) : question;
}

/** The looks of a question copied, its answers, rows and points given new ids. */
export const copiedLooks = (looks: readonly ExamPaperLook[], ids: ReadonlyMap<string, string>): ExamPaperLook[] => looks.map(({ at, runs }) => {
  const [kind, id, side] = at.split(':');
  const own = ['choice', 'pair', 'label'].includes(kind) ? ids.get(id) : undefined;
  return { at: own ? [kind, own, ...(side ? [side] : [])].join(':') : at, runs: runs.map((run) => ({ ...run })) };
});

/** What the ribbon shows of words of a text, and says of formats they do not share. */
export type LookState = WritingState & { mixed?: (typeof WRITING_STYLE_KEYS)[number][] };

export function lookState(text: string, runs: readonly WritingRun[], range: TextRange): LookState {
  const block = writingOf(text, runs);
  const { style, mixedSize } = writingState(block, range);
  const pieces = range.start < range.end ? writingPieces(block, range) : [];
  const mixed = WRITING_STYLE_KEYS.filter((key) => pieces.some((piece) => piece[key] !== pieces[0][key]));
  return { style, paragraph: {}, ...(mixedSize ? { mixedSize } : {}), ...(mixed.length ? { mixed } : {}) };
}

/**
 * The words a command is for: those selected, or the word the caret is in.
 * Bold, italic and underline take whole words, so that an Arabic word is
 * never cut in two faces. Null where there is none: the next words typed.
 */
export function lookRange(text: string, { start, end }: TextRange, command: CharacterCommand): TextRange | null {
  if (start === end) {
    const word = wordAt(text, start);
    return word && word.start < start && start < word.end ? word : null;
  }
  if (!('toggle' in command) || command.toggle === 'strike') return { start, end };
  return boldWords(text, [{ start, end }])[0] ?? { start, end };
}

/** The runs with a command on the words from `start` to `end`. */
export const formattedLook = (text: string, runs: readonly WritingRun[], range: TextRange, command: CharacterCommand): WritingRun[] =>
  tidyLook(text, formatWriting(writingOf(text, runs), range, 'clear' in command ? { apply: {} } : command).runs);

/** A command of najm-editor's ribbon on words, as the paper says it; null for one it does not keep: a paragraph's, a font it has none of. */
export function wordCommand(command: TextCommand): CharacterCommand | null {
  if ('toggle' in command) {
    if (command.toggle === 'subscript') return { script: 'sub' };
    if (command.toggle === 'superscript') return { script: 'super' };
    return { toggle: command.toggle };
  }
  if ('size' in command) return { size: command.size };
  if ('pt' in command) return { pt: command.pt };
  if ('font' in command) { const { font } = command; if (!font) return { font: null }; return isFont(font) ? { font } : null; }
  if ('color' in command) return { color: command.color };
  if ('highlight' in command) return { highlight: command.highlight };
  if ('clear' in command) return { clear: true };
  if ('style' in command) { const { font, ...style } = command.style; return { apply: { ...style, ...(font && isFont(font) ? { font } : {}) } }; }
  return null;
}
const isFont = (name: string): name is WritingFont => (WRITING_FONT_VALUES as readonly string[]).includes(name);

export { questionRuns, withQuestionRuns };
