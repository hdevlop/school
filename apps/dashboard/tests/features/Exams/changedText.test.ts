import { describe, expect, test } from 'bun:test';
import type { ExamPaper, ExamPaperQuestion, FreeBlock } from '@sms/contracts';
import { changedText } from '../../../src/features/Exams/paper/config/changedText';
import { createQuestion } from '../../../src/features/Exams/paper/config/examPaperModel';
import { BASELINE } from './baseline/papers';

const question = (id: string, change: Partial<ExamPaperQuestion> = {}): ExamPaperQuestion => ({ ...createQuestion('short_answer', { prompt: `Question ${id}` }), id, ...change });
const words = (paragraphs: string[]): FreeBlock => ({ id: 'w', kind: 'text', partId: 'p', beforeQuestionId: 'a', paragraphs });
const paper = (questions: ExamPaperQuestion[], freeBlocks: FreeBlock[] = []): ExamPaper => ({ ...(BASELINE.old.paper as ExamPaper), freeBlocks, parts: [{ id: 'p', title: '', planned: 0, questions }] });

describe('changedText', () => {
  test('names the question’s text an undo changed, and where', () => {
    const before = paper([question('a'), question('b', { prompt: 'La commande très vite nerveuse' })]);
    const after = paper([question('a'), question('b', { prompt: 'La commande nerveuse' })]);
    expect(changedText(before, after)).toEqual({ field: 'q:b:prompt', at: 'La commande '.length });
    expect(changedText(after, before)).toEqual({ field: 'q:b:prompt', at: 'La commande très vite '.length });
  });

  test('stays in the text being typed when it is one of those changed', () => {
    const change = (text: string) => paper([question('a', { prompt: `${text} a` }), question('b', { prompt: `${text} b` })]);
    expect(changedText(change('un'), change('deux'), 'q:b:prompt')).toMatchObject({ field: 'q:b:prompt' });
    expect(changedText(change('un'), change('deux'), 'q:gone:prompt')).toMatchObject({ field: 'q:a:prompt' });
  });

  test('names a part’s title and the reading text by their block, but not one left empty', () => {
    const base = paper([question('a')]);
    const said = (title: string, body: string): ExamPaper => ({ ...base, text: { ...base.text, none: false, body }, parts: base.parts.map((part) => ({ ...part, title })) });
    expect(changedText(said('Partie A', 'Un'), said('Partie', 'Un'))).toEqual({ field: 'part:p', at: 'Partie'.length });
    expect(changedText(said('Partie', 'Un chat'), said('Partie', 'Un'))).toEqual({ field: 'text', at: 'Un'.length });
    expect(changedText(said('Partie', 'Un'), said('', ''))).toBeNull();
  });

  test('names the writing’s words, in their place', () => {
    const [before, after] = [paper([question('a')], [words(['Un', 'deux trois'])]), paper([question('a')], [words(['Un', 'deux'])])];
    expect(changedText(before, after)).toEqual({ writing: { partId: 'p', beforeQuestionId: 'a', id: 'w', start: 7, end: 7 } });
  });

  test('says nothing of an answer, of marks, or of a question put back', () => {
    const base = paper([question('a')]);
    expect(changedText(base, paper([question('a', { expected: 'secret' })]))).toBeNull();
    expect(changedText(base, paper([question('a', { points: 9 })]))).toBeNull();
    expect(changedText(base, paper([question('a'), question('b')]))).toBeNull();
    expect(changedText(base, base)).toBeNull();
  });
});
