import type { ExamPaperLook, ExamPaperQuestion, WritingRun, WritingStyle } from './examPaper';
import { EXAM_PAPER_TEXT_STYLES, graphemeBounds, type ExamPaperBold } from './examPaperBold';

/**
 * How the words of a question's texts look (colour, highlight, font, size,
 * bold…), as free writing's: runs kept beside each text, which stays plain.
 *
 * A text is named as the paper names it (`paperTexts` in the dashboard):
 * `prompt`, `expected`, `choice:<id>`, `pair:<id>:left`, `pair:<id>:right`,
 * `label:<id>`, `sentence:<index>`, `column:<index>`, `cell:<row>:<column>`.
 * The prompt's bold, italic and underlined words stay in the question's own
 * `bold`, `italic` and `underline`, as every paper saved before has them.
 */

/** Runs one text may hold, and texts of one question that may have some: every row and cell it can have. */
export const EXAM_PAPER_LOOK_LIMITS = { runs: 400, texts: 600, name: 80 } as const;

const STYLE_KEYS = ['bold', 'italic', 'underline', 'size', 'pt', 'font', 'color', 'highlight', 'strike', 'script'] as const satisfies readonly (keyof WritingStyle)[];

type QuestionTexts = Pick<ExamPaperQuestion, 'prompt' | 'expected' | 'choices' | 'sentences' | 'pairs' | 'table' | 'labels'>;

/** The text of a question a name stands for; undefined when the question has none of that name. */
export function questionText(question: QuestionTexts, at: string): string | undefined {
  if (at === 'prompt') return question.prompt;
  if (at === 'expected') return question.expected;
  const [kind, ...rest] = at.split(':');
  const index = (value: string | undefined) => (value !== undefined && /^\d+$/u.test(value) ? Number(value) : -1);
  switch (kind) {
    case 'choice': return question.choices.find((choice) => choice.id === rest.join(':'))?.text;
    case 'label': return question.labels?.find((label) => label.id === rest.join(':'))?.text;
    case 'sentence': return question.sentences[index(rest[0])];
    case 'column': return question.table.columns[index(rest[0])];
    case 'cell': return question.table.rows[index(rest[0])]?.[index(rest[1])];
    case 'pair': {
      const side = rest.at(-1);
      if (side !== 'left' && side !== 'right') return undefined;
      return question.pairs.find((pair) => pair.id === rest.slice(0, -1).join(':'))?.[side];
    }
    default: return undefined;
  }
}

const styleOf = (run: WritingRun): WritingStyle => Object.fromEntries(STYLE_KEYS.flatMap((key) => (run[key] === undefined ? [] : [[key, run[key]]])));
const sameStyle = (a: WritingStyle, b: WritingStyle) => STYLE_KEYS.every((key) => a[key] === b[key]);

/**
 * The runs as stored: inside the text and on whole characters (never between
 * an Arabic letter and its marks), in order, none over another, those that
 * touch and look the same joined, and one that says nothing left out.
 */
export function tidyLook(text: string, runs: readonly WritingRun[] | undefined): WritingRun[] {
  if (!runs?.length || !text) return [];
  const bounds = graphemeBounds(text);
  const tidy: WritingRun[] = [];
  for (const run of [...runs].sort((a, b) => a.start - b.start || a.end - b.end)) {
    const style = styleOf(run);
    if (!Object.keys(style).length) continue;
    const last = tidy.at(-1);
    const start = Math.max(bounds.findLast((at) => at <= run.start) ?? 0, last?.end ?? 0);
    const end = bounds.find((at) => at >= run.end) ?? text.length;
    if (start >= end) continue;
    if (last && last.end === start && sameStyle(last, style)) last.end = end;
    else tidy.push({ ...style, start, end });
  }
  return tidy;
}

/** How one text of the question looks, every format in one list. */
export function questionRuns(question: ExamPaperQuestion, at: string): WritingRun[] {
  const own = question.looks?.find((look) => look.at === at)?.runs ?? [];
  if (at !== 'prompt') return own;
  if (!EXAM_PAPER_TEXT_STYLES.some((style) => question[style]?.length)) return own;
  const text = question.prompt;
  const cuts = [...new Set([0, text.length, ...own.flatMap((run) => [run.start, run.end]),
    ...EXAM_PAPER_TEXT_STYLES.flatMap((style) => (question[style] ?? []).flatMap((run) => [run.start, run.end]))])]
    .filter((cut) => cut >= 0 && cut <= text.length).sort((a, b) => a - b);
  const covers = (runs: readonly ExamPaperBold[] | undefined, from: number) => runs?.find((run) => run.start <= from && from < run.end);
  return tidyLook(text, cuts.slice(0, -1).map((start, index) => ({
    ...(covers(own, start) as WritingRun | undefined),
    ...Object.fromEntries(EXAM_PAPER_TEXT_STYLES.flatMap((style) => (covers(question[style], start) ? [[style, true]] : []))),
    start, end: cuts[index + 1],
  })));
}

/** The question with one text looking so (`questionRuns`' way); none: as the paper prints it. */
export function withQuestionRuns(question: ExamPaperQuestion, at: string, runs: readonly WritingRun[]): ExamPaperQuestion {
  const tidy = tidyLook(questionText(question, at) ?? '', runs);
  let next = question;
  let kept: ExamPaperLook['runs'] = tidy;
  if (at === 'prompt') {
    const { bold: _bold, italic: _italic, underline: _underline, ...plain } = question;
    next = plain;
    for (const style of EXAM_PAPER_TEXT_STYLES) {
      const own: ExamPaperBold[] = [];
      for (const { start, end } of tidy.filter((run) => run[style])) {
        const last = own.at(-1);
        if (last && last.end === start) last.end = end; else own.push({ start, end });
      }
      if (own.length) next = { ...next, [style]: own };
    }
    kept = tidyLook(question.prompt, tidy.map(({ bold: _b, italic: _i, underline: _u, ...rest }) => rest));
  }
  return withLooks(next, [...(next.looks ?? []).filter((look) => look.at !== at), ...(kept.length ? [{ at, runs: kept }] : [])]);
}

/** The question with these looks, none at all when there are none. */
export function withLooks(question: ExamPaperQuestion, looks: readonly ExamPaperLook[]): ExamPaperQuestion {
  if (looks.length) return { ...question, looks: [...looks] };
  if (!question.looks) return question;
  const { looks: _none, ...plain } = question;
  return plain;
}

/** The looks as stored: each of a text the question has, once, its runs tidied. */
export function tidyLooks(question: QuestionTexts, looks: readonly ExamPaperLook[] | undefined): ExamPaperLook[] {
  const seen = new Set<string>();
  return (looks ?? []).flatMap(({ at, runs }) => {
    const text = questionText(question, at);
    if (!text || seen.has(at)) return [];
    seen.add(at);
    const tidy = tidyLook(text, runs);
    return tidy.length ? [{ at, runs: tidy }] : [];
  });
}

/** The piece `text` of a longer one, standing at `from` of it, cut where its look changes; the runs count from the longer text's start. */
export function lookPieces(text: string, from: number, runs: readonly WritingRun[]): { text: string; style: WritingStyle | null }[] {
  const pieces: { text: string; style: WritingStyle | null }[] = [];
  let at = 0;
  for (const run of runs) {
    const start = Math.max(run.start - from, at);
    const end = Math.min(run.end - from, text.length);
    if (start >= end) continue;
    if (start > at) pieces.push({ text: text.slice(at, start), style: null });
    pieces.push({ text: text.slice(start, end), style: styleOf(run) });
    at = end;
  }
  if (at < text.length) pieces.push({ text: text.slice(at), style: null });
  return pieces;
}
