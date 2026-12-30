import { describe, expect, it } from 'bun:test';
import { freeTextFits, type ExamPaper, type ExamPaperHeader, type FreeBlock, type FreeTextBlock } from '@sms/contracts';
import { detachQuestion } from '@/features/Exams/paper/config/detachQuestion';
import { createPart, createQuestion, emptyPaper, newPaperId, questionNames } from '@/features/Exams/paper/config/examPaperModel';
import { freeValue } from '@/features/Exams/paper/config/writingFormat';
import { broughtBy, isInPlace, onlyItems, readSuggestions, withSuggestion, type SuggestionResult } from '@/features/Exams/paper/config/writingSuggestions';
import { KEYS_KEPT, PAPERS_KEPT, putAway, readPutAway, readSuggesting, writeSuggesting, type SuggestionStorage } from '@/features/Exams/paper/config/suggestionStore';

const gap = { partId: null, beforeQuestionId: null };
const text = (paragraphs: string[], extra: Partial<FreeTextBlock> = {}): FreeTextBlock => ({ kind: 'text', id: newPaperId(), ...gap, paragraphs, ...extra });
const table = (): FreeBlock => ({ kind: 'table', id: newPaperId(), ...gap, rows: [['Mot', 'Sens'], ['', '']], align: ['left', 'left'], header: true });
const picture = (): FreeBlock => ({ kind: 'image', id: newPaperId(), ...gap, src: 'data:image/png;base64,iVBORw0KGgo=', width: 30, ratio: 1, align: 'center' });
const paperWith = (blocks: FreeBlock[], header: Partial<ExamPaperHeader> = {}, parts: ExamPaper['parts'] = []): ExamPaper =>
  ({ ...emptyPaper({ header: { kind: 'continuous', showPoints: true, ...header } }), parts, freeBlocks: blocks });
const written = (...paragraphs: string[]) => paperWith([text(paragraphs)]);

const found = (paper: ExamPaper) => readSuggestions(paper).suggestions;
const titles = (paper: ExamPaper) => found(paper).map(({ title, questions }) => `${title ?? '-'}: ${questions.map(({ label }) => label).join(' ')}`);
const named = (paper: ExamPaper, title: string | null) => found(paper).find((each) => each.title === title) ?? { key: '', words: '' };
const keyOf = (paper: ExamPaper, title: string | null) => named(paper, title).key;
function taken(paper: ExamPaper, title: string | null): SuggestionResult {
  const result = withSuggestion(readSuggestions(paper), named(paper, title));
  if (!result || typeof result === 'string') throw new Error(`not taken: ${result}`);
  expect(freeTextFits(result.paper.freeBlocks ?? [])).toBe(true);
  return result;
}
const names = (paper: ExamPaper) => paper.parts.map((part) => { const all = questionNames(paper); return [part.title, ...part.questions.map(({ id }) => all.get(id))].join(' '); });
const left = (paper: ExamPaper) => (paper.freeBlocks ?? []).map((block) => (block.kind === 'text' ? freeValue(block) : block.kind));

const FIRST = ['Exercice 1 : Nombres (6 pts)', '1) Calcule : (2 pts)', '245 + 378 = ……', '12 × 4 = ……', '2) Quelle est la capitale ?', 'a) Rabat', 'b) Paris', '3) Complète : le chat ………… la souris.', '4) Explique pourquoi.', '………………………………'];
const SECOND = ['Exercice 2 (4 pts)', '1) Observe la carte.', 'a) Cite deux villes.', 'b) Explique leur place.'];

describe('what is proposed', () => {
  it('an exercise at a time, with its questions of any kind', () => {
    const paper = written('Lis bien les consignes.', ...FIRST, '', ...SECOND, 'Bon courage !');
    expect(titles(paper)).toEqual(['Exercice 1 : Nombres: 1) 2) 3) 4)', 'Exercice 2: 1) a) b)']);
    const [first, second] = found(paper);
    expect(first.questions.map(({ type }) => type)).toEqual(['operations', 'mcq', 'fill_blank', 'short_answer']);
    expect([first.points, second.points]).toEqual([6, 4]);
  });

  it('an Arabic exercise with its sub-questions', () => {
    const paper = { ...written('التمرين الأول (4 ن)', '1) أجب عن الأسئلة :', 'أ) ما عاصمة المغرب ؟ (1 ن)', 'ب) أين تقع ؟ (1 ن)', 'ج) متى تأسست ؟ (2 ن)'), language: 'ar' as const };
    expect(titles(paper)).toEqual(['التمرين الأول: 1) أ) ب) ج)']);
    expect(found(paper)[0].points).toBe(4);
    expect(names(taken(paper, 'التمرين الأول').paper)).toEqual(['التمرين الأول 1 1أ 1ب 1ج']);
  });

  it('questions under no title together, not one by one', () => {
    expect(titles(written('1) Où habites-tu ?', '2) Que fais-tu ?', '3) Pourquoi ?'))).toEqual(['-: 1) 2) 3)']);
  });

  it.each([
    ['a list of what to bring', ['Matériel :', '1) une règle', '2) un compas', '3) une gomme']],
    ['the same under an exercise', ['Exercice 1', 'Matériel :', '1) une règle', '2) un compas']],
    ['a programme', ['Programme :', '1. Lecture', '2. Écriture']],
    ['what a lesson covers', ['1) Calculs', '2) Conjugaison', '3) Observation du sol']],
    ['dates', ['Date : 12/05/2026', '12/05/2026', '1. 2. 2026', '15/06/2026 le devoir']],
    ['a fraction alone', ['x/2', 'La moitié de x est x/2']],
    ['a title whose questions are still to write', ['Exercice 1']],
    ['words', ['Le chat dort.', 'Il fait beau aujourd’hui.']],
  ])('nothing of %s', (_what, paragraphs) => { expect(found(written(...paragraphs))).toEqual([]); });

  it('nothing of a list numbered by the ribbon', () => {
    expect(found(paperWith([text(['Matériel :', 'une règle', 'un compas'], { layout: [{ index: 1, list: 'number' }, { index: 2, list: 'number' }] })]))).toEqual([]);
  });

  it('no marks read in « x/2 » or « س/٢ »', () => {
    for (const paper of [written('Exercice 1', '1) Calcule x/2', '2) Simplifie x/2 + 3x/2'), written('التمرين الأول', '1) احسب س/٢', '2) احسب س/2')]) {
      const [suggestion] = found(paper);
      expect(suggestion.questions.map(({ written: marks }) => marks)).toEqual([undefined, undefined]);
      const { paper: after } = taken(paper, suggestion.title);
      expect(after.parts[0].questions.every(({ prompt }) => /\/[2٢]/u.test(prompt))).toBe(true);
    }
  });

  it('nothing of the questions the paper has', () => {
    const paper = paperWith([], {}, [{ ...createPart('Exercice 1'), questions: [createQuestion('short_answer', { prompt: '1) Explique pourquoi.' })] }]);
    expect(found(paper)).toEqual([]);
  });
});

describe('where it stands on the paper', () => {
  it('each paragraph in its own text, though the reading joins them', () => {
    const [one, two] = [text(['Lis.', ...FIRST.slice(0, 2)]), text([FIRST[2], FIRST[3], '', 'Bon courage !'])];
    const paper = paperWith([one, two]);
    const [{ sources }] = found(paper);
    expect(sources.map(({ blockId, text: words }) => [blockId, words])).toEqual([[one.id, FIRST[0]], [one.id, FIRST[1]], [two.id, FIRST[2]], [two.id, FIRST[3]]]);
    for (const { blockId, start, end, text: words } of sources) expect(freeValue(blockId === one.id ? one : two).slice(start, end)).toBe(words);
    expect(isInPlace(paper, { sources })).toBe(true);
  });

  it('no longer once a word of it changes', () => {
    const block = text(['Exercice 1', '1) Explique pourquoi.']);
    const [suggestion] = found(paperWith([block]));
    expect(isInPlace(paperWith([{ ...block, paragraphs: ['Exercice 1', '1) Explique comment.'] }]), suggestion)).toBe(false);
    expect(isInPlace(paperWith([]), suggestion)).toBe(false);
  });
});

describe('its name', () => {
  it('stays while its words do, and changes with them', () => {
    const key = keyOf(written(...SECOND), 'Exercice 2');
    expect(keyOf(written('Une ligne avant.', ...SECOND, 'Une après.'), 'Exercice 2')).toBe(key);
    // More written under it: one put away does not come back at each line.
    expect(keyOf(written(...SECOND, '2) Trace la route.', '3) Calcule sa longueur.'), 'Exercice 2')).toBe(key);
    expect(keyOf(written(SECOND[0], '1) Observe le plan.', ...SECOND.slice(2)), 'Exercice 2')).not.toBe(key);
    expect(key).not.toContain('Observe');
  });

  it('the same exercise written twice is two', () => {
    const keys = found(written(...SECOND, 'Fin.', ...SECOND)).map(({ key }) => key);
    expect(new Set(keys).size).toBe(2);
  });
});

describe('one taken', () => {
  it('the rest stays as written, with the pictures, the tables and the spacing', () => {
    const [grid, photo] = [table(), picture()];
    const paper = paperWith([text(['Lis bien.', '', ...FIRST]), grid, photo, text(['', ...SECOND, '', 'Bon courage !'])]);
    const before = structuredClone(paper);
    const result = taken(paper, 'Exercice 1 : Nombres');
    expect(paper).toEqual(before);
    expect(names(result.paper)).toEqual(['Exercice 1 : Nombres 1 2 3 4']);
    expect(result.paper.parts[0].planned).toBe(6);
    expect(left(result.paper)).toEqual(['Lis bien.', 'table', 'image', ['', ...SECOND, '', 'Bon courage !'].join('\n')]);
    expect(result.paper.freeBlocks!.find(({ kind }) => kind === 'table')).toMatchObject({ id: grid.id });
    expect(result.paper.freeBlocks!.find(({ kind }) => kind === 'image')).toMatchObject({ id: photo.id });
    expect(titles(result.paper)).toEqual(['Exercice 2: 1) a) b)']);
  });

  it.each([[['Exercice 1 : Nombres', 'Exercice 2']], [['Exercice 2', 'Exercice 1 : Nombres']]])('one after the other, %p, each keeps the numbers written', (order) => {
    let paper = written(...FIRST, ...SECOND);
    for (const title of order) {
      const result = taken(paper, title);
      expect(result.renumbered).toEqual([]);
      paper = result.paper;
    }
    expect(names(paper)).toEqual(['Exercice 1 : Nombres 1 2 3 4', 'Exercice 2 1 1a 1b']);
    expect(found(paper)).toEqual([]);
    expect(left(paper)).toEqual([]);
  });

  it('numbers that go on through the paper go on, in either order', () => {
    const paper = written('Exercice 1', '1) Explique.', '2) Calcule 3 + 4.', 'Exercice 2', '3) Trace un cercle.', '4) Cite un nombre.');
    const both = taken(taken(paper, 'Exercice 1').paper, 'Exercice 2');
    expect(both.renumbered).toEqual([]);
    expect(names(both.paper)).toEqual(['Exercice 1 1 2', 'Exercice 2 3 4']);
    const second = taken(paper, 'Exercice 2');
    expect(second.renumbered).toEqual([{ from: '3)', to: '1' }, { from: '4)', to: '2' }]);
    expect(names(taken(second.paper, 'Exercice 1').paper)).toEqual(['Exercice 1 1 2', 'Exercice 2 3 4']);
  });

  it('written after the first was taken, the second still begins at 1', () => {
    const { paper } = taken(written('Exercice 1', '1) Explique.', '2) Calcule 3 + 4.'), 'Exercice 1');
    const next = { ...paper, freeBlocks: [text(['Exercice 2', '1) Trace un cercle.'], { partId: paper.parts[0].id })] };
    expect(names(taken(next, 'Exercice 2').paper)).toEqual(['Exercice 1 1 2', 'Exercice 2 1']);
  });

  it('never renumbers the questions the paper has', () => {
    const parts = [1, 2].map((at) => ({ ...createPart(`Partie ${at}`), questions: [createQuestion('short_answer', { prompt: 'Explique.' })] }));
    const paper = paperWith([text(['Exercice 3', '1) Trace un cercle.'], { partId: parts[1].id })], {}, parts);
    const result = taken(paper, 'Exercice 3');
    expect(names(result.paper)).toEqual(['Partie 1 1', 'Partie 2 2', 'Exercice 3 3']);
    expect(result.renumbered).toEqual([{ from: '1)', to: '3' }]);
  });

  it('marks written on a paper that prints none are printed, never lost', () => {
    const paper = (paragraphs: string[]) => paperWith([text(paragraphs)], { showPoints: false });
    expect(taken(paper(SECOND), 'Exercice 2')).toMatchObject({ showsPoints: true, paper: { header: { showPoints: true } } });
    expect(taken(paper(['Exercice 1', '1) Explique.']), 'Exercice 1')).toMatchObject({ showsPoints: false, paper: { header: { showPoints: false } } });
  });

  it('nothing when its words changed since', () => {
    expect(withSuggestion(readSuggestions(written(...SECOND)), named(written(...FIRST), 'Exercice 1 : Nombres'))).toBeNull();
    // The same exercise, with a question more than the teacher was shown.
    expect(withSuggestion(readSuggestions(written(...SECOND, '2) Trace la route.')), named(written(...SECOND), 'Exercice 2'))).toBeNull();
  });

  it('refused when the paper has no room', () => {
    const parts = Array.from({ length: 200 }, (_, at) => createPart(`Partie ${at}`));
    const paper = paperWith([text(SECOND)], {}, parts);
    expect(withSuggestion(readSuggestions(paper), named(paper, 'Exercice 2'))).toBe('parts');
  });

  it('opened to change, it alone is ticked', () => {
    const { choices, suggestions } = readSuggestions(written(...FIRST, ...SECOND));
    const only = onlyItems(choices, new Set(suggestions[1].items));
    expect(Object.keys(only).filter((key) => only[key].on).sort()).toEqual([...suggestions[1].items].sort());
  });
});

describe('a question made ordinary writing again', () => {
  it('is what its own change brings, not what was proposed already', () => {
    const question = createQuestion('short_answer', { prompt: 'Exercice 1 : Explique pourquoi.' });
    const part = { ...createPart('Partie'), questions: [question] };
    const paper = paperWith([text(SECOND, { partId: part.id })], {}, [part]);
    expect(titles(paper)).toEqual(['Exercice 2: 1) a) b)']);
    const done = detachQuestion(paper, question.id, undefined);
    if ('refused' in done) throw new Error(done.refused);
    expect(titles(done.paper)).toHaveLength(2);
    const brought = broughtBy(paper, done.paper);
    expect(found(done.paper).filter(({ key }) => !brought.includes(key)).map(({ title }) => title)).toEqual(['Exercice 2']);
  });
});

describe('what the browser keeps', () => {
  const storage = (): SuggestionStorage & { all: Map<string, string> } => {
    const all = new Map<string, string>();
    return { all, getItem: (key) => all.get(key) ?? null, setItem: (key, value) => { all.set(key, value); }, removeItem: (key) => { all.delete(key); } };
  };

  it('those put away on each paper, with another tab’s', () => {
    const kept = storage();
    putAway(kept, 'exams:a', [], ['x']);
    putAway(kept, 'exams:b', [], ['z']);
    expect(putAway(kept, 'exams:a', [], ['y'])).toEqual(['x', 'y']);
    expect([readPutAway(kept, 'exams:a'), readPutAway(kept, 'exams:b'), readPutAway(kept, 'exams:c')]).toEqual([['x', 'y'], ['z'], []]);
  });

  it('a few papers and names, never the words', () => {
    const kept = storage();
    for (let at = 0; at < PAPERS_KEPT + 5; at++) putAway(kept, `exams:${at}`, [], ['x']);
    expect([readPutAway(kept, 'exams:0'), readPutAway(kept, `exams:${PAPERS_KEPT + 4}`)]).toEqual([[], ['x']]);
    expect(putAway(kept, 'exams:0', [], Array.from({ length: KEYS_KEPT + 9 }, (_, at) => `${at}`))).toHaveLength(KEYS_KEPT);
  });

  it('nothing breaks when it is refused, or holds something else', () => {
    const refused: SuggestionStorage = { getItem: () => { throw new Error(); }, setItem: () => { throw new Error(); }, removeItem: () => { throw new Error(); } };
    expect(putAway(refused, 'exams:a', ['x'], ['y'])).toEqual(['x', 'y']);
    expect(putAway(null, 'exams:a', ['x'], ['y'])).toEqual(['x', 'y']);
    expect(readSuggesting(refused)).toBe(true);
    writeSuggesting(refused, false);
    const odd = storage();
    odd.setItem('sms.examPaper.suggestions.putAway', '{"a":1}');
    expect(readPutAway(odd, 'a')).toEqual([]);
  });

  it('whether any are proposed', () => {
    const kept = storage();
    expect(readSuggesting(kept)).toBe(true);
    writeSuggesting(kept, false);
    expect(readSuggesting(kept)).toBe(false);
    writeSuggesting(kept, true);
    expect([readSuggesting(kept), kept.all.size]).toEqual([true, 0]);
  });
});
