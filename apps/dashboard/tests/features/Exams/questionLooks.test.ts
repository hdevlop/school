import { describe, expect, it } from 'bun:test';
import { strFromU8, unzipSync } from 'fflate';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ExamPaper, ExamPaperQuestion, FreeTextBlock, WritingRun } from '@sms/contracts';
import { toOutput } from '@/features/Exams/paper/adapter/toOutput';
import { PaperPreview } from '@/features/Exams/paper/components/PaperPreview';
import { copyQuestion, createQuestion, emptyPaper, updateQuestion } from '@/features/Exams/paper/config/examPaperModel';
import { paperDocx } from '@/features/Exams/paper/config/paperDocx';
import { fieldRuns, withFieldRuns } from '@/features/Exams/paper/config/paperEdits';
import { formattedLook, lookRange, lookState, movedLook, questionRuns, rowsFrom, withQuestionRuns, withWritingLook, wordCommand } from '@/features/Exams/paper/config/questionLooks';
import { convertSource, proposeQuestion } from '@/features/Exams/paper/config/writingQuestion';

const RED = 'c00000';
const red = (start: number, end: number): WritingRun => ({ start, end, color: RED });
const holding = (question: ExamPaperQuestion): ExamPaper => {
  return { ...emptyPaper(), language: 'fr', parts: [{ id: 'p', title: '', planned: 0, questions: [question] }] };
};
const edited = (question: ExamPaperQuestion, change: Partial<ExamPaperQuestion>) => updateQuestion(holding(question), question.id, change).parts[0].questions[0];
const coloured = (question: ExamPaperQuestion, ...names: string[]) => names.reduce((next, at) => withQuestionRuns(next, at, [red(0, 99)]), question);
const draw = (question: ExamPaperQuestion, showKey = false) => renderToStaticMarkup(createElement(PaperPreview, {
  paper: holding(question), numbers: new Map([[question.id, 1]]), activeQuestionId: null, showKey, emptyText: '',
}));
const word = (question: ExamPaperQuestion, key = false) => strFromU8(unzipSync(paperDocx(holding(question), { key, pictures: new Map(), title: 'x' }).bytes)['word/document.xml']);
/** The words Word prints in this colour. */
const inRed = (xml: string) => [...xml.matchAll(/<w:r>(?:(?!<\/w:r>)[\s\S])*?<w:color w:val="C00000"\/>[\s\S]*?<\/w:r>/gu)].map(([run]) => run.replace(/<[^>]+>/gu, '')).join('|');

describe('a question’s formatted words', () => {
  it('keeps the prompt’s bold where every paper has it, the rest beside', () => {
    const question = withQuestionRuns(createQuestion('short_answer', { prompt: 'Calcule la somme' }), 'prompt', [{ start: 0, end: 7, bold: true, color: RED }]);
    expect(question.bold).toEqual([{ start: 0, end: 7 }]);
    expect(question.looks).toEqual([{ at: 'prompt', runs: [red(0, 7)] }]);
    expect(questionRuns(question, 'prompt')).toEqual([{ start: 0, end: 7, bold: true, color: RED }]);
    expect('looks' in withQuestionRuns(question, 'prompt', [])).toBe(false);
  });

  it('follows the words as they are typed', () => {
    expect(movedLook('la somme', 'toute la somme', [red(3, 8)])).toEqual([red(9, 14)]);
    expect(movedLook('la somme', 'la', [red(3, 8)])).toEqual([]);
    const question = coloured(createQuestion('mcq', { choices: [{ id: 'a', text: 'Fès' }, { id: 'b', text: 'Rabat' }] }), 'choice:b');
    expect(edited(question, { choices: [{ id: 'b', text: 'Rabat !' }] }).looks).toEqual([{ at: 'choice:b', runs: [red(0, 7)] }]);
    expect('looks' in edited(question, { choices: [{ id: 'a', text: 'Fès' }] })).toBe(false);
  });

  it('follows a row added, moved or taken away', () => {
    expect(rowsFrom(['a', 'b'], ['x', 'a', 'b'])).toEqual([-1, 0, 1]);
    expect(rowsFrom(['a', 'b', 'c'], ['c', 'a', 'b'])).toEqual([2, 0, 1]);
    const question = coloured(createQuestion('reorder', { sentences: ['Il part.', 'Il dort.'] }), 'sentence:1');
    expect(edited(question, { sentences: ['Il dort.'] }).looks).toEqual([{ at: 'sentence:0', runs: [red(0, 8)] }]);
    expect(edited(question, { sentences: ['Il part.', 'Il mange.', 'Il dort.'] }).looks?.[0].at).toBe('sentence:2');
  });

  it('goes with a copy, on the ids the copy has', () => {
    const question = coloured(createQuestion('mcq', { choices: [{ id: 'a', text: 'Fès' }, { id: 'b', text: 'Rabat' }] }), 'choice:b');
    const copy = copyQuestion(question);
    expect(copy.choices[1].id).not.toBe('b');
    expect(copy.looks).toEqual([{ at: `choice:${copy.choices[1].id}`, runs: [red(0, 5)] }]);
  });
});

describe('the ribbon on a question’s words', () => {
  it('formats the words selected, a caret’s word, or the next ones typed', () => {
    expect(formattedLook('la somme', [], { start: 3, end: 8 }, { color: RED })).toEqual([red(3, 8)]);
    expect(lookRange('la somme', { start: 5, end: 5 }, { color: RED })).toEqual({ start: 3, end: 8 });
    expect(lookRange('la somme ', { start: 9, end: 9 }, { color: RED })).toBeNull();
    expect(formattedLook('la somme', [{ start: 0, end: 8, bold: true, color: RED }], { start: 0, end: 8 }, { clear: true })).toEqual([]);
  });

  it('says what the selection has in part', () => {
    const state = lookState('la somme', [red(0, 2)], { start: 0, end: 8 });
    expect(state.style.color).toBeUndefined();
    expect(state.mixed).toContain('color');
  });

  it('takes najm-editor’s commands for words, and no paragraph’s', () => {
    expect(wordCommand({ toggle: 'superscript' })).toEqual({ script: 'super' });
    expect(wordCommand({ highlight: 'yellow' })).toEqual({ highlight: 'yellow' });
    expect(wordCommand({ font: 'times' })).toEqual({ font: 'times' });
    expect(wordCommand({ font: 'papyrus' })).toBeNull();
    expect(wordCommand({ align: 'center' } as never)).toBeNull();
  });

  it('counts a blank’s answer where the field shows it, not where the paper keeps it', () => {
    const question = createQuestion('fill_blank', { prompt: 'Le ____ est la capitale', expected: 'Rabat' });
    const shown = fieldRuns(withQuestionRuns(question, 'prompt', [red(question.prompt.indexOf('capitale'), question.prompt.length)]), 'prompt');
    const typed = 'Le {Rabat} est la capitale';
    expect(typed.slice(shown[0].start, shown[0].end)).toBe('capitale');
    const back = withFieldRuns(question, 'prompt', typed, shown);
    expect(question.prompt.slice(questionRuns(back, 'prompt')[0].start)).toBe('capitale');
  });
});

describe('writing turned into a question', () => {
  it('keeps how its words looked', () => {
    const block: FreeTextBlock = { kind: 'text', id: 'w', partId: null, beforeQuestionId: null, paragraphs: ['Où va Samia ?'], runs: [{ start: 6, end: 11, bold: true, color: RED }] };
    const source = convertSource({ ...emptyPaper(), parts: [], freeBlocks: [block] }, { partId: null, beforeQuestionId: null, id: 'w', start: 0, end: 13 })!;
    const { question } = proposeQuestion(source, 'short_answer', { recognise: false });
    expect(questionRuns(question, 'prompt')).toEqual([{ start: 6, end: 11, bold: true, color: RED }]);
  });
});

describe('what is printed', () => {
  const pairs = [{ id: 'x', left: '245 + 37', right: '282' }, { id: 'y', left: 'gauche', right: 'droite' }];
  const cases: [string, ExamPaperQuestion, string[], string[]][] = [
    ['choices', createQuestion('mcq', { prompt: 'Ville', choices: [{ id: 'a', text: 'Fès' }, { id: 'b', text: 'Rabat' }] }), ['prompt', 'choice:b'], ['Ville', 'Rabat']],
    ['sentences', createQuestion('reorder', { prompt: 'Range', sentences: ['Il part.', 'Il dort.'] }), ['sentence:1'], ['Il dort.']],
    ['pairs', createQuestion('matching', { prompt: 'Relie', pairs }), ['pair:y:left', 'pair:y:right'], ['gauche', 'droite']],
    ['statements', createQuestion('true_false', { prompt: 'Vrai ?', pairs: [{ id: 'y', left: 'gauche', right: 'true' }] }), ['pair:y:left'], ['gauche']],
    ['a table', createQuestion('table', { prompt: 'Tableau', table: { columns: ['Nom', 'Verbe'], rows: [['chat', 'dort']] } }), ['column:0', 'cell:0:1'], ['Nom', 'dort']],
    ['operations', createQuestion('operations', { prompt: 'Pose', pairs }), ['pair:x:left'], ['245 + 37']],
  ];
  for (const [name, plain, names, words] of cases) {
    it(`${name}: on the paper and in Word`, () => {
      const question = coloured(plain, ...names);
      expect(draw(plain)).not.toContain(`#${RED}`);
      const html = draw(question).match(/<span style="color:#c00000">(?:(?!<\/span>)[\s\S])*/gu)?.map((part) => part.replace(/<[^>]+>/gu, '')) ?? [];
      const printed = inRed(word(question));
      for (const text of words) {
        expect(html).toContain(text);
        expect(printed).toContain(text);
      }
    });
  }

  it('the size, the font, the highlight and the line through, in Word', () => {
    const question = withQuestionRuns(createQuestion('mcq', { prompt: 'Ville', choices: [{ id: 'a', text: 'Fès' }, { id: 'b', text: 'Rabat' }] }), 'choice:a', [
      { start: 0, end: 3, pt: 20, font: 'times', highlight: 'yellow', strike: true, script: 'super' }]);
    const xml = word(question);
    for (const mark of ['<w:sz w:val="40"/>', 'Times New Roman', '<w:highlight w:val="yellow"/>', '<w:strike/>', 'superscript']) expect(xml).toContain(mark);
  });

  it('keeps the answer and its look off the pupils’ copy', () => {
    const question = coloured(createQuestion('short_answer', { prompt: 'Capitale ?', expected: 'Rabat' }), 'expected');
    expect(draw(question, true)).toContain(`#${RED}`);
    expect(draw(question)).not.toContain(`#${RED}`);
    expect(inRed(word(question))).toBe('');
    expect(inRed(word(question, true))).toContain('Rabat');
    expect(JSON.stringify(toOutput(holding(question), 'pupil', { canSeeKey: false }))).not.toContain(RED);
  });
});

it('a question made of a Word file’s words keeps their size and font in its choices too', () => {
  const value = 'Où est Rabat ? Maroc Chili';
  const block = { kind: 'text' as const, id: 'w', partId: null, beforeQuestionId: null, paragraphs: [value], runs: [{ start: 0, end: 14, bold: true as const, pt: 16, font: 'calibri' as const }, { start: 14, end: value.length, pt: 16, font: 'calibri' as const }] };
  const question = createQuestion('mcq', { prompt: 'Où est Rabat ?', choices: [{ id: 'a', text: 'Maroc' }, { id: 'b', text: 'Chili' }], looks: [{ at: 'choice:b', runs: [{ start: 0, end: 5, color: 'c00000' }] }] });
  const made = withWritingLook(question, [{ block, start: 0, end: value.length }]);
  expect(new Map(made.looks?.map(({ at, runs }) => [at, runs]))).toEqual(new Map([
    ['choice:b', [{ start: 0, end: 5, color: 'c00000' as const }]],
    ['prompt', [{ start: 0, end: 14, pt: 16, font: 'calibri' as const }]], ['choice:a', [{ start: 0, end: 5, pt: 16, font: 'calibri' as const }]],
  ]) as never);
  // Written at the paper's own size, it stays so; a word larger among them says nothing of the others.
  expect(withWritingLook(question, [{ block: { ...block, runs: [{ start: 0, end: 2, pt: 20 }] }, start: 0, end: value.length }])).toBe(question);
});
