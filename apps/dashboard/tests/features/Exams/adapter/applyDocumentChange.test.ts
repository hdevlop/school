import { describe, expect, it } from 'bun:test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { FREE_IMAGE_TOP_MAX, freeTextFits, type ExamPaper } from '@sms/contracts';
import { applyCommand, copySelection, type DocumentSelection, type EditorCommand, type EditorDocument } from 'najm-editor';
import { applyDocumentChange, type OwnedPaper } from '@/features/Exams/paper/adapter/applyDocumentChange';
import { keepCopied, type CopiedBlocks } from '@/features/Exams/paper/adapter/copied';
import { SCHOOL_TYPES, schoolHost } from '@/features/Exams/paper/adapter/schoolHost';
import { toDocument } from '@/features/Exams/paper/adapter/toDocument';
import { paperTemplate, reuseContent, reuseItems, wholeExercise } from '@/features/Exams/paper/config/paperReuse';
import { CHANGES, expectedAfter, named } from '../baseline/mapping';
import { BASELINE } from '../baseline/papers';

const whole = (blockId: string, last = blockId): DocumentSelection => ({ anchor: { blockId, whole: true }, focus: { blockId: last, whole: true } });

/** A command as the editor runs it: refused or unchanged is a failure here. */
function run(document: EditorDocument, at: DocumentSelection | null, command: EditorCommand) {
  const result = applyCommand(document, at, command, schoolHost);
  if (result.status !== 'done') throw new Error(`${command.type}: ${result.status}${result.status === 'refused' ? ` ${result.reason} ${JSON.stringify(result.problems)}` : ''}`);
  return result;
}
/** Copied, then pasted at a place: the clipboard the editor makes, never the paper's. */
function copiedTo(document: EditorDocument, from: DocumentSelection, to: DocumentSelection) {
  const copied = copySelection(document, from, schoolHost);
  if (!copied || copied.left) throw new Error('nothing copied');
  return run(document, to, { type: 'insertContent', content: copied.content }).document;
}
const textEnd = (document: EditorDocument, blockId: string): DocumentSelection => {
  const block = document.blocks.find((item) => item.id === blockId);
  if (block?.kind !== 'text') throw new Error(`no text ${blockId}`);
  const end = block.paragraphs.join('\n').length;
  return { blockId, start: end, end };
};

/** Each recorded change, made as a teacher makes it in the editor. */
const EDITS: Record<string, (document: EditorDocument) => EditorDocument> = {
  'an object goes from before a question to its part’s end': (d) => run(d, whole('free:m-picture'), { type: 'move', blockId: 'free:m-picture', to: { before: 'part:m-two' } }).document,
  'an answer area goes before every part': (d) => run(d, whole('free:m-lines'), { type: 'move', blockId: 'free:m-lines', to: { before: 'free:m-top' } }).document,
  'a question goes, what stood before it goes before the next': (d) => run(d, whole('q:m-q1'), { type: 'delete' }).document,
  'a part’s last question goes, what stood before it goes to the part’s end': (d) => run(d, whole('q:m-q2'), { type: 'delete' }).document,
  'a question goes to another part, its writing stays': (d) => run(d, whole('q:m-q1'), { type: 'move', blockId: 'q:m-q1', to: { before: 'free:m-box' } }).document,
  'a paragraph before a question goes to its part’s end': (d) => {
    const copied = copySelection(d, whole('free:m-before'), schoolHost)!;
    const left = run(d, whole('free:m-before'), { type: 'delete' }).document;
    return run(left, textEnd(left, 'free:m-end'), { type: 'insertContent', content: copied.content }).document;
  },
  'a text is deleted, its neighbours stay': (d) => run(d, whole('free:m-before'), { type: 'delete' }).document,
  'a part is copied with its writing': (d) => copiedTo(d, whole('part:m-one', 'free:m-end'), { before: 'part:m-two' }),
  'a question is copied with its choices and its key': (d) => copiedTo(d, whole('q:s-b'), { before: 'q:s-alone' }),
  'a head question goes, its first letter heads the others': (d) => run(d, whole('q:s-head'), { type: 'delete' }).document,
  'a head question moves with its letters': (d) => run(d, whole('q:s-head'), { type: 'move', blockId: 'q:s-head', to: { before: null } }).document,
};

type After = ReturnType<typeof expectedAfter>;
/**
 * The paper's writing is a list whose order means something inside a gap
 * only (`gaps` and `order` check it): marks are compared by where they are.
 */
const byPlace = (after: After): After => ({
  ...after,
  scores: { ...after.scores, paragraphs: after.scores.paragraphs.toSorted((one, other) => one.block.localeCompare(other.block) || one.index - other.index) },
});
const recorded = (index: number) => {
  const { change: _change, ...rest } = JSON.parse(readFileSync(join(import.meta.dir, `../baseline/expected/mapping/changes/${index}.json`), 'utf8')) as Record<string, unknown>;
  return byPlace(rest as After);
};
/**
 * Where School's own editor left two texts side by side, with only a
 * question taken from between them, najm-editor makes them one, as it does
 * after any block it takes away (and as School's editor did when a picture
 * left): the second's paragraphs follow the first's, with their marks, and
 * the second's id goes. The words, their order and their marks are the same.
 */
const EDITOR_JOINS: Record<string, [string, string]> = {
  'a question goes, what stood before it goes before the next': ['m-beside', 'm-between'],
  'a question goes to another part, its writing stays': ['m-beside', 'm-between'],
};
function joinedAs(after: After, first: string, second: string): After {
  const words = after.words as Record<string, string[]>;
  const shift = words[first].length;
  const { [second]: moved, ...rest } = words;
  return {
    ...after,
    order: after.order.filter((id) => id !== `free:${second}`),
    words: { ...rest, [first]: [...words[first], ...moved] },
    gaps: after.gaps.map((gap) => ({ ...gap, blocks: gap.blocks.filter((id) => id !== second) })),
    scores: { ...after.scores, paragraphs: after.scores.paragraphs.map((item) => (item.block === second ? { ...item, block: first, index: item.index + shift } : item)) },
  };
}

/** Every paper the adapter gives here, for the server's own paper check (`packages/server/tests/exams/EditedPapers.test.ts`). */
const given: Record<string, ExamPaper> = {};
const owned = (paper: ExamPaper, owner = 'exams:it'): OwnedPaper => ({ owner, paper });
const done = (paper: ExamPaper, next: EditorDocument) => {
  const result = applyDocumentChange(owned(paper), { document: next, from: owned(paper) });
  if (result.status !== 'done') throw new Error(`${result.reason}: ${result.detail}`);
  return result;
};

describe('a change made in najm-editor, taken back into the paper', () => {
  Object.keys(CHANGES).forEach((name, index) => {
    it(`leaves what the baseline recorded: ${name}`, () => {
      const { before } = CHANGES[name]();
      const result = done(before, EDITS[name](toDocument(before)));
      expect(result.changed).toBe(true);
      // New ids are random: recorded as `new-1`, `new-2`, in the order they are met.
      given[name] = named(result.paper, before);
      const joins = EDITOR_JOINS[name];
      const expected = recorded(index + 1);
      expect(byPlace(expectedAfter(named(result.paper, before)))).toEqual(joins ? byPlace(joinedAs(expected, ...joins)) : expected);
    });
  });

  for (const [name, { paper }] of Object.entries(BASELINE)) {
    it(`gives the paper itself when nothing changed, so opening and closing saves nothing: ${name}`, () => {
      const result = done(paper, toDocument(paper));
      expect(result.changed).toBe(false);
      expect(result.paper).toBe(paper);
    });
  }
});

describe('what the adapter gives, for the server to check', () => {
  it('a paper holding every field najm-editor 0.3.0 writes that a paper keeps, in a text and a cell', () => {
    const { paper } = BASELINE.mixed;
    const base = toDocument(paper);
    const blocks = base.blocks.map((block) => {
      if (block.id === 'free:m-top' && block.kind === 'text') {
        return { ...block, layout: [{ index: 0, lineSpacing: { pt: 20 }, indentStart: 35.45, indentEnd: 14.2, firstLine: -17.7, tabs: [{ at: 72, kind: 'start' as const, leader: 'dot' as const }, { at: 300, kind: 'decimal' as const }, { at: 320, kind: 'bar' as const }] }],
          runs: [{ start: 0, end: 3, strike: true as const }, { start: 3, end: 5, script: 'super' as const }] };
      }
      if (block.id === 'free:m-grid' && block.kind === 'table') return { ...block, formats: [{ row: 0, column: 0, layout: [{ index: 0, lineSpacing: { lines: 1.15 }, tabs: [{ at: 36, kind: 'center' as const }] }], runs: [{ start: 0, end: 1, script: 'sub' as const }] }] };
      return block;
    });
    given.formatting = done(paper, { ...base, blocks }).paper;
  });

  /** UPDATE_BASELINE=1 records again, as the baseline does: only for a change meant to change it. */
  it('is recorded with what the question bank would be sent of each, and the same as recorded', () => {
    expect(Object.keys(given)).toEqual([...Object.keys(CHANGES), 'formatting']);
    const bank = Object.fromEntries(Object.entries(given).map(([name, paper]) => [name, bankBodies(paper)]));
    const recordedNow = JSON.parse(JSON.stringify({ papers: given, bank }));
    const file = join(import.meta.dir, 'expected', 'edited.json');
    if (process.env.UPDATE_BASELINE === '1') { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, `${JSON.stringify(recordedNow, null, 1)}\n`); }
    if (!existsSync(file)) throw new Error('Nothing recorded: run with UPDATE_BASELINE=1');
    expect(recordedNow).toEqual(JSON.parse(readFileSync(file, 'utf8')));
  });
});

describe('the paper’s header and its reading text in the editor', () => {
  // The mixed paper, with the old paper's reading text.
  const paper: ExamPaper = { ...BASELINE.mixed.paper, text: BASELINE.old.paper.text };
  const base = toDocument(paper);
  const fixedFirst = base.blocks.slice(0, 2).map((block) => block.id);

  it('stand first, the reading text only where the paper has one', () => {
    expect(fixedFirst).toEqual(['header', 'text']);
    expect(toDocument(BASELINE.mixed.paper).blocks.map((block) => block.id).slice(0, 2)).toEqual(['header', 'free:m-top']);
  });

  it('are never deleted, alone or with what follows', () => {
    for (const at of [whole('header'), whole('text'), whole('header', 'free:m-top')]) {
      const result = applyCommand(base, at, { type: 'delete' }, schoolHost);
      const left = result.status === 'done' ? result.document.blocks.slice(0, 2).map((block) => block.id) : fixedFirst;
      expect(left).toEqual(fixedFirst);
    }
  });

  it('are never copied elsewhere', () => {
    const copied = copySelection(base, whole('header', 'text'), schoolHost);
    const pasted = copied && !copied.left ? applyCommand(base, { before: 'part:m-two' }, { type: 'insertContent', content: copied.content }, schoolHost) : null;
    expect(pasted?.status === 'done' ? pasted.document.blocks.filter((block) => block.id === 'header' || block.id === 'text').length : 2).toBe(2);
  });

  it('give the paper back unchanged, and refuse a document where they moved', () => {
    expect(applyDocumentChange(owned(paper), { document: base, from: owned(paper) })).toEqual({ status: 'done', paper, changed: false });
    const [header, text, ...rest] = base.blocks;
    for (const blocks of [[text, header, ...rest], [header, ...rest, text], [header, ...rest]]) {
      const result = applyDocumentChange(owned(paper), { document: { ...base, blocks }, from: owned(paper) });
      expect(result.status === 'refused' ? result.reason : result.status).toBe('structure');
    }
  });
});

/** The question bank's contents a paper gives, as its dialogs build them: each part whole and reused, its writing of no part, and the paper as a template. */
function bankBodies(paper: ExamPaper) {
  const all = (partId: string | null) => new Set(reuseItems(paper, partId).map((item) => item.key));
  const bodies = [
    ...paper.parts.map((part) => ({ exercise: wholeExercise(paper, part, null) })),
    ...paper.parts.map((part) => reuseContent(paper, part.id, all(part.id))),
    reuseContent(paper, null, all(null)),
    { template: paperTemplate(paper, true) },
  ].filter((body) => body !== null);
  return withNamedIds(bodies, paper);
}

/** New ids are random: named `new-1`, `new-2` in the order met, everywhere they are used. */
function withNamedIds<T>(value: T, source: unknown): T {
  const ids = (from: unknown, found: string[] = []): string[] => {
    if (Array.isArray(from)) from.forEach((item) => ids(item, found));
    else if (from && typeof from === 'object') for (const [key, item] of Object.entries(from)) { if (key === 'id' && typeof item === 'string') found.push(item); else ids(item, found); }
    return found;
  };
  const known = new Set(ids(source));
  const names = new Map<string, string>();
  for (const id of ids(value)) if (!known.has(id) && !names.has(id)) names.set(id, `new-${names.size + 1}`);
  return JSON.parse(JSON.stringify(value, (_key, item: unknown) => (typeof item === 'string' ? names.get(item) ?? item : item))) as T;
}

describe('a question pasted is the one that was copied', () => {
  const { paper } = BASELINE.mixed;
  const copy = { id: 'q:new', kind: 'extension' as const, type: SCHOOL_TYPES.question, version: 1, data: { questionId: 'new', from: 'm-q1' } };
  const original = paper.parts[0].questions[0];
  const without = { ...paper, parts: paper.parts.map((part) => ({ ...part, questions: part.questions.filter((question) => question.id !== 'm-q1') })) };
  const changed = { ...paper, parts: paper.parts.map((part) => ({ ...part, questions: part.questions.map((question) => (question.id === 'm-q1' ? { ...question, prompt: 'Autre' } : question)) })) };
  const pasted = (own: ExamPaper, copied?: CopiedBlocks) => {
    const document = toDocument(own);
    return applyDocumentChange(owned(own), { document: { ...document, blocks: [...document.blocks, copy] }, from: owned(own) }, copied);
  };
  it('cut from the paper, or changed since, with ids of its own', () => {
    for (const own of [without, changed]) {
      const result = pasted(own, { question: (id) => (id === 'm-q1' ? original : undefined), part: () => undefined });
      if (result.status !== 'done') throw new Error(result.detail);
      expect(result.paper.parts.at(-1)!.questions.at(-1)).toEqual({ ...original, id: 'new' });
    }
  });
  it('and refused once nothing says what it was', () => {
    const result = pasted(without);
    expect(result.status === 'refused' && result.reason).toBe('structure');
  });
  it('keeps a picture over the words where it is dragged, no farther than the paper takes', () => {
    const { paper: own } = BASELINE.mixed;
    const document = toDocument(own);
    const moved = (top: number) => {
      const blocks = document.blocks.map((block) => (block.id === 'free:m-picture' && block.kind === 'image' ? (({ wrap: _wrap, ...rest }) => ({ ...rest, width: 30.257, over: 'behind' as const, inset: { left: 10, top } }))(block) : block));
      const result = applyDocumentChange(owned(own), { document: { ...document, blocks }, from: owned(own) });
      if (result.status !== 'done') throw new Error(JSON.stringify(result));
      const picture = result.paper.freeBlocks!.find((block) => block.id === 'm-picture')!;
      expect(freeTextFits([picture])).toBe(true);
      expect(toDocument(result.paper).blocks.find((block) => block.id === 'free:m-picture')).toMatchObject({ over: 'behind' });
      return picture;
    };
    expect(moved(-12.5)).toMatchObject({ over: 'behind', inset: { left: 10, top: -12.5 } });
    expect(moved(-600)).toMatchObject({ inset: { top: -FREE_IMAGE_TOP_MAX } });
  });
  it('gives other programs its instruction alone, and only while it is the last copy', () => {
    const said = () => schoolHost.extensions![SCHOOL_TYPES.question].text!({ questionId: 'm-q1' });
    keepCopied([{ key: 'q:m-q1', kind: 'question', question: original }]);
    expect(said()).toBe('Le chat ____ la souris.');
    keepCopied([{ key: 'q:m-q1', kind: 'question', question: { ...original, type: 'mark', prompt: 'Le {chat} dort' } }]);
    expect(said()).toBe('Le chat dort');
    keepCopied([]);
    expect(said()).toBe('');
  });
});
