import { describe, expect, it } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EXAM_PAPER_PIECE_VALUES, examPaperPieces, type ExamPaper } from '@sms/contracts';
import { applyCommand, copySelection, selectAll, type EditorDocument } from 'najm-editor';
import { strFromU8, unzipSync } from 'fflate';
import { PaperPreview } from '@/features/Exams/paper/components/PaperPreview';
import { nativeAsked, nativeHost, toNativeDocument } from '@/features/Exams/paper/adapter/nativePrompts';
import { schoolHost } from '@/features/Exams/paper/adapter/schoolHost';
import { toDocument } from '@/features/Exams/paper/adapter/toDocument';
import { applyDocumentChange } from '@/features/Exams/paper/adapter/applyDocumentChange';
import { toOutput } from '@/features/Exams/paper/adapter/toOutput';
import { normalizePaper, questionNumbers } from '@/features/Exams/paper/config/examPaperModel';
import { paperDocx } from '@/features/Exams/paper/config/paperDocx';
import { withParagraphMark } from '@/features/Exams/paper/config/writingFormat';
import { BASELINE, pictures } from '../baseline/papers';
import { ANSWERED, NEWER, PIECES, SECRETS } from './papers';

const old = Object.entries(BASELINE).map(([name, { paper }]) => [name, paper] as const);
const newer = Object.entries(PIECES);
const draw = (paper: ExamPaper, showKey: boolean) => renderToStaticMarkup(createElement(PaperPreview, { paper, numbers: questionNumbers(paper), activeQuestionId: null, showKey, emptyText: '' }));
const word = (paper: ExamPaper, key: boolean) => Object.values(unzipSync(paperDocx(paper, { key, pictures, title: 'Copie' }).bytes)).map((data) => strFromU8(data, true)).join('\n');
const told = (text: string) => SECRETS.filter((secret) => text.includes(secret));

describe('the pieces the format gained are known apart', () => {
  it('none on any paper from before them', () => {
    for (const [name, paper] of old) expect([name, ...examPaperPieces(paper)]).toEqual([name]);
  });
  it('each on a paper of its own, and all together', () => {
    for (const [piece, paper] of newer) expect([...examPaperPieces(paper)]).toEqual([piece as never]);
    expect([...examPaperPieces(NEWER)].sort()).toEqual([...EXAM_PAPER_PIECE_VALUES].sort());
  });
});

describe('opening a paper changes nothing of it', () => {
  for (const [name, paper] of [...old, ...newer]) {
    it(name, () => {
      const saved = JSON.stringify(paper);
      expect(JSON.parse(JSON.stringify(normalizePaper(structuredClone(paper))))).toEqual(JSON.parse(saved));
      // Drawn both ways and given back untouched, it is the same paper.
      toNativeDocument(paper);
      const document = toDocument(paper);
      const back = applyDocumentChange({ owner: 'exams:it', paper }, { document, from: { owner: 'exams:it', paper } });
      expect(back.status === 'done' && [back.changed, back.paper === paper]).toEqual([false, true]);
      expect(JSON.stringify(paper)).toBe(saved);
    });
  }
});

describe('a change of the free writing leaves every piece as it was', () => {
  for (const [name, paper] of newer) {
    it(name, () => {
      const document = toDocument(paper);
      const at = { blockId: 'free:libre', start: 0, end: 3 };
      const next = applyCommand(document, at, { type: 'insertText', text: 'Relis' }, schoolHost);
      if (next.status !== 'done') throw new Error(next.status);
      const back = applyDocumentChange({ owner: 'exams:it', paper }, { document: next.document as EditorDocument, from: { owner: 'exams:it', paper } });
      if (back.status !== 'done') throw new Error(back.reason);
      expect(back.paper.parts).toEqual(paper.parts);
      expect([...examPaperPieces(back.paper)]).toEqual([...examPaperPieces(paper)]);
    });
  }
});

describe('no answer leaves on the pupils’ copy, whatever the kind of question', () => {
  const pupil = toOutput(ANSWERED, 'pupil', { canSeeKey: false });
  const key = toOutput(ANSWERED, 'key', { canSeeKey: true });
  if (pupil.status !== 'done' || key.status !== 'done') throw new Error('refused');

  it('drawn, or in its Word file; the key has them all', () => {
    expect(told(draw(pupil.paper, false))).toEqual([]);
    expect(told(draw(ANSWERED, false))).toEqual([]);
    expect(told(word(ANSWERED, false))).toEqual([]);
    // The key draws a construction: its points are lines there, not words.
    const words = SECRETS.filter((secret) => secret !== 'C H 6,8');
    expect(told(draw(key.paper, true))).toEqual(words);
    expect(told(word(ANSWERED, true))).toEqual(words);
  });
  it('nor ticked, on paper or for a screen reader', () => {
    expect(draw(ANSWERED, true)).not.toBe(draw(ANSWERED, false));
    const unanswered = { ...ANSWERED, parts: ANSWERED.parts.map((part) => ({ ...part, questions: part.questions.map(({ correctChoiceIds: _ids, ...question }) => ({ ...question, answer: null })) })) };
    expect(draw(ANSWERED, false)).toBe(draw(unanswered, false));
    expect(word(ANSWERED, false)).toBe(word(unanswered, false));
  });
  it('nor in the editor’s document, nor what is copied from all of it', () => {
    for (const [document, host] of [[toDocument(ANSWERED), schoolHost], [toNativeDocument(ANSWERED), nativeHost]] as const) {
      expect(told(JSON.stringify(document) + JSON.stringify(copySelection(document, selectAll(document, host), host)))).toEqual([]);
    }
  });
});

describe('the newer writing is paused by the server', () => {
  it('questions’ words are School’s fields again', () => {
    expect([nativeAsked(), nativeAsked(true), nativeAsked(false)]).toEqual([true, true, false]);
  });
  it('marks given by hand need none of the pieces', () => {
    const [block] = NEWER.freeBlocks!;
    if (block.kind !== 'text') throw new Error('not a text');
    expect(examPaperPieces({ parts: [], freeBlocks: [withParagraphMark({ ...block, layout: undefined }, 0, { points: 2 })] }).size).toBe(0);
  });
});
