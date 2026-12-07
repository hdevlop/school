import { describe, expect, it } from 'bun:test';
import type { ExamPaper, SpellcheckMatch } from '@sms/contracts';
import { addQuestion, createPart, createQuestion, emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import {
  afterCorrection, afterIgnoringWord, applyCorrection, findingContext, latinLanguage, spellFields, spellFindings, spellRequest,
} from '@/features/Exams/paper/config/paperSpelling';

function paperWith(build: (paper: ExamPaper, partId: string) => ExamPaper): ExamPaper {
  const part = { ...createPart(), title: 'Grammaire' };
  const paper = { ...emptyPaper(), parts: [part] };
  return build({ ...paper, text: { none: false, title: 'La foret', body: 'Les enfant sont allé a l’ecole.', source: '' } }, part.id);
}

const match = (index: number, offset: number, length: number, replacements: string[], issue: SpellcheckMatch['issue'] = 'spelling'): SpellcheckMatch =>
  ({ index, offset, length, issue, message: 'm', replacements });

describe('spellFields', () => {
  it('sends the reading text, part titles and the fields each question type shows, blank ones left out', () => {
    const mcq = { ...createQuestion('mcq'), prompt: 'Choisis', choices: [{ id: 'c1', text: 'chat' }, { id: 'c2', text: '' }] };
    const trueFalse = { ...createQuestion('true_false'), prompt: 'Vrai ou faux', pairs: [{ id: 'p1', left: 'Le ciel est bleu', right: 'true' }] };
    const operations = { ...createQuestion('operations'), prompt: 'Calcule', expected: '372', pairs: [{ id: 'p2', left: '345 + 27', right: '372' }] };
    const paper = paperWith((current, partId) => [mcq, trueFalse, operations].reduce((next, question) => addQuestion(next, partId, question), current));
    expect(spellFields(paper).map((field) => [field.key.replace(/:[^:]+:/u, ':id:'), field.text])).toEqual([
      ['text:title', 'La foret'],
      ['text:body', 'Les enfant sont allé a l’ecole.'],
      ['part:id:title', 'Grammaire'],
      ['q:id:prompt', 'Choisis'],
      ['q:id:choice:c1', 'chat'],
      ['q:id:prompt', 'Vrai ou faux'],
      // A true/false row's "true" is not words; an operation's rows and result are numbers.
      ['q:id:pair:p1:left', 'Le ciel est bleu'],
      ['q:id:prompt', 'Calcule'],
    ]);
  });

  it('leaves out fragments of fewer than three letters, as a table cell holding a prefix', () => {
    const table = { ...createQuestion('table'), prompt: 'صنف الكلمات', table: { columns: ['ال', 'لل', 'الكلمة'], rows: [['', '12', 'كتاب']] } };
    const paper = paperWith((current, partId) => addQuestion(current, partId, table));
    expect(spellFields(paper).filter((field) => field.place.kind === 'question').map((field) => field.text)).toEqual(['صنف الكلمات', 'الكلمة', 'كتاب']);
  });

  it('leaves the reading text out when the paper has none', () => {
    const paper = paperWith((current) => ({ ...current, text: { ...current.text, none: true } }));
    expect(spellFields(paper).some((field) => field.place.kind === 'text')).toBe(false);
  });

  it('numbers questions as the paper does', () => {
    const paper = paperWith((current, partId) => addQuestion(addQuestion(current, partId, { ...createQuestion('short_answer'), prompt: 'Lis' }), partId, { ...createQuestion('short_answer'), prompt: 'Deux' }));
    expect(spellFields(paper).flatMap((field) => (field.place.kind === 'question' ? [field.place.number] : []))).toEqual([1, 2]);
  });
});

describe('spellRequest', () => {
  it('checks Arabic text in Arabic and Latin text in French, or English on an English paper', () => {
    const paper = paperWith((current) => ({ ...current, text: { ...current.text, title: 'الغابة' } }));
    expect(spellRequest(paper, spellFields(paper)).map((text) => text.language)).toEqual(['ar', 'fr', 'fr']);
    const english = { ...paper, header: { ...paper.header, subject: 'Anglais' } };
    expect(latinLanguage(english)).toBe('en');
    expect(spellRequest(english, spellFields(english)).map((text) => text.language)).toEqual(['ar', 'en', 'en']);
  });
});

describe('corrections', () => {
  const paper = paperWith((current) => current);
  const fields = spellFields(paper);
  // "Les enfant sont allé a l’ecole." — body is the second field.
  const findings = spellFindings(fields, [match(1, 4, 6, ['enfants'], 'grammar'), match(1, 16, 4, ['allés']), match(1, 21, 1, ['à']), match(1, 25, 5, ['école']), match(9, 0, 1, ['x'])]);

  it('places findings on their fields and drops one the paper has no field for', () => {
    expect(findings.map((finding) => finding.word)).toEqual(['enfant', 'allé', 'a', 'ecole']);
  });

  it('shows the words around a finding', () => {
    expect(findingContext(findings[3])).toEqual({ before: 'Les enfant sont allé a l’', word: 'ecole', after: '.' });
    const long = { ...findings[0], field: { ...findings[0].field, text: `${'mot '.repeat(30)}fote ${'mot '.repeat(30)}` }, offset: 120, length: 4 };
    const context = findingContext(long, 12);
    expect(context.word).toBe('fote');
    expect(context.before.startsWith('…')).toBe(true);
    expect(context.after.endsWith('…')).toBe(true);
  });

  it('applies corrections one after another, the others following the text', () => {
    let current = paper;
    let left = findings;
    for (const replacement of ['enfants', 'allés', 'à', 'école']) {
      const finding = left[0];
      const next = applyCorrection(current, finding, replacement);
      expect(next).not.toBeNull();
      current = next!;
      left = afterCorrection(left, finding, replacement);
      if (left[0]) expect(current.text.body.slice(left[0].offset, left[0].offset + left[0].length)).toBe(left[0].word);
    }
    expect(current.text.body).toBe('Les enfants sont allés à l’école.');
    expect(left).toEqual([]);
  });

  it('refuses a correction once its text has changed', () => {
    const edited = { ...paper, text: { ...paper.text, body: 'Les élèves sont allé a l’ecole.' } };
    expect(applyCorrection(edited, findings[0], 'enfants')).toBeNull();
  });

  it('writes a correction back into a question’s choice and a part title', () => {
    const withChoice = paperWith((current, partId) => addQuestion(current, partId, { ...createQuestion('mcq'), prompt: 'Choisis', choices: [{ id: 'c1', text: 'le chein' }] }));
    const choiceFields = spellFields(withChoice);
    const choice = choiceFields.findIndex((field) => field.key.endsWith(':choice:c1'));
    const title = choiceFields.findIndex((field) => field.place.kind === 'part');
    const [chein, grammaire] = spellFindings(choiceFields, [match(choice, 3, 5, ['chien']), match(title, 0, 9, ['Grammaires'])]);
    const fixed = applyCorrection(applyCorrection(withChoice, chein, 'chien')!, grammaire, 'Grammaires')!;
    expect(fixed.parts[0].questions[0].choices[0].text).toBe('le chien');
    expect(fixed.parts[0].title).toBe('Grammaires');
  });

  it('ignores every spelling finding on the same word, a grammar one alone', () => {
    const names = paperWith((current) => ({ ...current, text: { ...current.text, title: 'Yassine', body: 'Yassine et Yassine.' } }));
    const nameFields = spellFields(names);
    const found = spellFindings(nameFields, [match(0, 0, 7, []), match(1, 0, 7, []), match(1, 11, 7, ['x'], 'grammar')]);
    expect(afterIgnoringWord(found, found[0]).map((finding) => finding.issue)).toEqual(['grammar']);
    expect(afterIgnoringWord(found, found[2])).toHaveLength(2);
  });
});
