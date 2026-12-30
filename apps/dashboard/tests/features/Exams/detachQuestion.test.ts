import { describe, expect, it } from 'bun:test';
import type { ExamPaper, ExamPaperQuestion, ExamPaperTextSize, FreeBlock } from '@sms/contracts';
import { detachQuestion } from '@/features/Exams/paper/config/detachQuestion';
import { createPart, createQuestion, duplicateQuestion, emptyPaper, scoredPoints, moveQuestionBy } from '@/features/Exams/paper/config/examPaperModel';
import { moveChoice, removeChoice } from '@/features/Exams/paper/config/paperEdits';
import { convertSource, convertWriting, gatheredSource, proposeQuestion, type ConvertType } from '@/features/Exams/paper/config/writingQuestion';

/** F4b of the continuous editing plan: ordinary writing linked to a question, and detached from it. */
const PICTURE = `data:image/png;base64,${'A'.repeat(40)}`;
const short = (id: string, prompt: string, more: Partial<ExamPaperQuestion> = {}) => createQuestion('short_answer', { id, prompt, points: 2, lines: 3, expected: `clé ${id}`, ...more });
const choice = (id: string, prompt = 'Choisis la capitale.', more: Partial<ExamPaperQuestion> = {}) => createQuestion('mcq', {
  id, prompt, points: 1.5, choices: [{ id: 'x', text: 'Rabat' }, { id: 'y', text: 'Fès' }, { id: 'z', text: 'Oujda' }], correctChoiceId: 'x', ...more,
});
const paperOf = (questions: ExamPaperQuestion[], freeBlocks: FreeBlock[] = []): ExamPaper => ({ ...emptyPaper({ language: 'fr' }), parts: [{ ...createPart('Partie', 10, questions), id: 'p' }], freeBlocks });
const text = (id: string, words: string, beforeQuestionId: string | null, more = {}): FreeBlock => ({ id, kind: 'text', partId: 'p', beforeQuestionId, paragraphs: words.split('\n'), ...more });
const image = (id: string, beforeQuestionId: string | null, more = {}): FreeBlock => ({ id, kind: 'image', partId: 'p', beforeQuestionId, src: PICTURE, width: 40, ratio: 2, align: 'center', ...more });
const lines = (id: string, beforeQuestionId: string | null, count = 4): FreeBlock => ({ id, kind: 'lines', partId: 'p', beforeQuestionId, count, ruling: 'dotted' });
const detached = (paper: ExamPaper, id: string, ratio?: number) => { const done = detachQuestion(paper, id, ratio); if ('refused' in done) throw new Error(done.refused); return done; };
const said = ({ freeBlocks = [] }: ExamPaper) => freeBlocks.map((block) => (block.kind === 'text' ? block.paragraphs.join('|') : block.kind === 'lines' ? `lines ${block.count}` : block.kind));
const ids = ({ parts }: ExamPaper) => parts.flatMap(({ questions }) => questions.map(({ id }) => id));

describe('a question made ordinary writing again', () => {
  it('keeps what the pupils read, in its place, and the paper’s total', () => {
    const paper = paperOf([short('a', 'Observe.\nExplique bien.', { bold: [{ start: 9, end: 17 }], image: { src: PICTURE, width: 30 } }), short('b', 'La suite.')], [text('g', 'Avant.', 'a'), text('h', 'Entre.', 'b')]);
    const { paper: next, at } = detached(paper, 'a', 2);
    expect(said(next)).toEqual(['Avant.|Observe.|Explique bien.', 'image', 'lines 3', 'Entre.']);
    expect(ids(next)).toEqual(['b']);
    expect(scoredPoints(next)).toBe(scoredPoints(paper));
    const [words] = next.freeBlocks!;
    expect(words.kind === 'text' && words.runs).toEqual([{ start: 16, end: 24, bold: true }]);
    expect(words.kind === 'text' && words.layout).toEqual([{ index: 1, points: 2 }, { index: 2, keepNext: true }]);
    expect(at).toEqual({ partId: 'p', beforeQuestionId: 'b', id: 'g', start: 7, end: 30 });
    expect(JSON.stringify(next)).not.toContain('clé a');
  });

  it('puts the answers of a multiple choice after boxes, and never says which is right', () => {
    const { paper } = detached(paperOf([choice('a')]), 'a');
    expect(said(paper)).toEqual(['Choisis la capitale.|☐ Rabat\t☐ Fès\t☐ Oujda']);
    expect(said(detached(paperOf([choice('a', 'Choisis.', { perLine: 2 })]), 'a').paper)).toEqual(['Choisis.|☐ Rabat\t☐ Fès|☐ Oujda']);
    const long = [{ id: 'x', text: 'Une réponse assez longue pour sa ligne' }, { id: 'y', text: 'Une autre réponse assez longue aussi' }];
    expect(said(detached(paperOf([choice('a', 'Choisis.', { choices: long })]), 'a').paper)).toEqual([`Choisis.|☐ ${long[0].text}|☐ ${long[1].text}`]);
  });

  it('sets the answers from the side the question is read from, whatever letters they are in', () => {
    const arabic = detached({ ...paperOf([choice('a', 'ما هي العاصمة؟')]), language: 'ar' }, 'a').paper.freeBlocks![0];
    expect(arabic.kind === 'text' && arabic.layout).toEqual([{ index: 0, points: 1.5 }, ...[1, 2, 3].map((index) => ({ index, direction: 'rtl' as const }))]);
    // One a line, in their order: on one line the page would show them in reverse, however many the question prints on one.
    expect(arabic.kind === 'text' && arabic.paragraphs.slice(1)).toEqual(['☐ Rabat', '☐ Fès', '☐ Oujda']);
    const same = [{ id: 'x', text: 'الرباط' }, { id: 'y', text: 'فاس' }];
    const row = detached({ ...paperOf([choice('a', 'ما هي العاصمة؟', { choices: same })]), language: 'ar' }, 'a').paper.freeBlocks![0];
    expect(row.kind === 'text' && row.paragraphs.slice(1)).toEqual(['☐ الرباط\t☐ فاس']);
    const french = detached(paperOf([choice('a')]), 'a').paper.freeBlocks![0];
    expect(french.kind === 'text' && french.layout).toEqual([{ index: 0, points: 1.5 }]);
  });

  it('is linked again as it was, but for its correction', () => {
    const relinked = (paper: ExamPaper, at: Parameters<typeof convertSource>[1], type: ConvertType) => {
      const source = convertSource(paper, at)!;
      return convertWriting(paper, source, proposeQuestion(source, type, { recognise: type === 'mcq' }))!.parts[0].questions[0];
    };
    const one = short('a', 'Observe.\nExplique bien.', { italic: [{ start: 0, end: 7 }], looks: [{ at: 'prompt', runs: [{ start: 9, end: 17, color: 'ff0000' }] }] });
    const back = detached(paperOf([one]), 'a');
    expect(relinked(back.paper, back.at, 'short_answer')).toEqual({ ...one, id: expect.any(String), expected: '' });
    const many = detached(paperOf([choice('a')]), 'a');
    const again = relinked(many.paper, { ...many.at, end: many.paper.freeBlocks![0].kind === 'text' ? many.paper.freeBlocks![0].paragraphs.join('\n').length : 0 }, 'mcq');
    expect([again.prompt, again.points, again.choices.map((item) => item.text), again.correctChoiceId]).toEqual(['Choisis la capitale.', 1.5, ['Rabat', 'Fès', 'Oujda'], null]);
  });

  it('gives its sub-questions numbers of their own; one of them alone leaves the others theirs', () => {
    const paper = paperOf([short('z', 'Avant.'), short('a', 'Observe.', { points: 0, lines: 0 }), short('b', 'Un.', { sub: true }), short('c', 'Deux.', { sub: true }), short('d', 'Après.')]);
    expect(detached(paper, 'a').paper.parts[0].questions.map(({ id, sub }) => [id, sub])).toEqual([['z', undefined], ['b', undefined], ['c', undefined], ['d', undefined]]);
    expect(detached(paper, 'b').paper.parts[0].questions.map(({ id, sub }) => [id, sub])).toEqual([['z', undefined], ['a', undefined], ['c', true], ['d', undefined]]);
  });

  it('keeps its size, its page break and the room after it', () => {
    const [block] = detached(paperOf([short('a', 'Un\ndeux', { lines: 0, textSize: 'large' as ExamPaperTextSize, pageBreak: true, spaceAfter: 2, points: 0 })]), 'a').paper.freeBlocks!;
    expect(block.kind === 'text' && [block.runs, block.layout]).toEqual([[{ start: 0, end: 7, size: 'large' }], [{ index: 0, pageBreak: true }, { index: 1, after: 42 }]]);
  });

  it('is refused where writing cannot hold what it prints', () => {
    const refused = (question: ExamPaperQuestion) => detachQuestion(paperOf([question]), 'a');
    for (const type of ['figure', 'chart', 'label'] as const) expect(refused(createQuestion(type, { id: 'a', prompt: 'Observe.' }))).toEqual({ refused: 'type' });
    expect(refused(createQuestion('matching', { id: 'a', prompt: 'Relie.', pairs: [{ id: 'x', left: '', leftPicture: PICTURE, right: 'chat' }] }))).toEqual({ refused: 'pictures' });
    expect(refused(choice('a', 'Colorie.', { choices: [{ id: 'x', text: 'Un', picture: PICTURE }, { id: 'y', text: 'Deux' }] }))).toEqual({ refused: 'pictures' });
    expect(refused(short('a', 'Un', { linePictures: [PICTURE] }))).toEqual({ refused: 'pictures' });
    expect(refused(short('a', 'Un', { image: { src: PICTURE, width: 30 } }))).toEqual({ refused: 'pictures' });
  });

  const all = (paper: ExamPaper) => (paper.freeBlocks ?? []).map((block) => (block.kind === 'text' ? block.paragraphs.join('|') : block.kind === 'table' ? block.rows.map((row) => row.join(' ; ')).join('|') : block.kind === 'lines' ? `lines ${block.count}` : block.kind));
  const pairs = (...list: [string, string][]) => list.map(([left, right], at) => ({ id: `r${at}`, left, right }));
  const kinds: [ExamPaperQuestion['type'], Partial<ExamPaperQuestion>, string[], string[]][] = [
    ['writing', { prompt: 'Raconte.', lines: 6, expected: 'SECRET' }, ['Raconte.', 'lines 6'], []],
    ['fill_blank', { prompt: 'Le chat ____ sur le mur.', expected: 'SECRET' }, ['Le chat ____ sur le mur.'], []],
    ['mark', { prompt: 'Souligne le verbe.\nIl {mange} une {pomme}.' }, ['Souligne le verbe.|Il mange une pomme.'], ['{']],
    ['true_false', { prompt: 'Coche.', pairs: pairs(['Le soleil brille', 'true'], ['La lune chauffe', 'false']) }, ['Coche.|– Le soleil brille\t☐ Vrai\t☐ Faux|– La lune chauffe\t☐ Vrai\t☐ Faux'], ['true']],
    ['true_false', { prompt: 'Il pleut.', answer: true }, ['Il pleut.|☐ Vrai\t☐ Faux'], []],
    ['reorder', { prompt: 'Range.', sentences: ['Il se lève.', '', 'Il mange.', 'Il part.'], order: [2, 0, 1] }, ['Range.|(....) Il part.|(....) Il se lève.|(....) Il mange.'], []],
    ['transform', { prompt: 'Mets au pluriel.', example: true, pairs: pairs(['un mot', 'des mots'], ['un chat', 'SECRET']) }, ['Mets au pluriel.|Exemple : un mot → des mots|un chat → …………………………'], []],
    ['matching', { prompt: 'Relie.', pairs: pairs(['chat', 'miaule'], ['chien', 'aboie']), order: [1, 0] }, ['Relie.', 'chat ; • ;  ; • ; aboie|chien ; • ;  ; • ; miaule'], []],
    ['matching', { prompt: 'Colorie.', match: 'color', pairs: pairs(['chat', 'miaule'], ['chien', 'aboie']), order: [1, 0] }, ['Colorie.', 'chat ; aboie|chien ; miaule'], []],
    ['table', { prompt: 'Complète.', table: { columns: ['Singulier', 'Pluriel'], rows: [['cheval', '{SECRET}'], ['nez', 'le{SECRET} nez']] } }, ['Complète.', 'Singulier ; Pluriel|cheval ; ……|nez ; le____ nez'], ['{']],
    ['classify', { prompt: 'Classe.', table: { columns: ['Fruits', 'Légumes'], rows: [['pomme', 'navet'], ['', 'chou']] }, order: [2, 0, 1] }, ['Classe.|chou  –  pomme  –  navet', 'Fruits ; Légumes| ; | ; '], []],
    ['operations', { prompt: 'Pose.', lines: 4, pairs: pairs(['45 + 23', '68'], ['31 + 8 =', '39'], ['2 x 3', '6'], ['9 - 1', '8']) }, ['Pose.', '45 + 23 = ; 31 + 8 = ; 2 x 3 =|9 - 1 = ;  ; '], ['68', '39']],
    ['problem', { prompt: 'Un achat.', lines: 3, expected: 'SECRET', pairs: pairs(['Combien ?', 'SECRET'], ['Que reste-t-il ?', 'SECRET']) }, ['Un achat.|a) Combien ?', 'Opérations ; Réponse| ; ', 'b) Que reste-t-il ?', 'Opérations ; Réponse| ; '], []],
  ];
  for (const [type, more, expected, never] of kinds) {
    it(`gives what the pupils read of « ${type} », ${more.prompt}`, () => {
      const paper = paperOf([createQuestion(type, { id: 'a', points: 2, ...more })]);
      const { paper: next, lost } = detached(paper, 'a');
      expect(all(next).map((words) => words.replace(/…{3,}/gu, '…………………………'))).toEqual(expected);
      for (const secret of ['SECRET', ...never]) expect(JSON.stringify(next.freeBlocks!.map((block) => ('rows' in block ? block.rows : 'paragraphs' in block ? block.paragraphs : ''))).includes(secret)).toBe(false);
      expect(scoredPoints(next)).toBe(scoredPoints(paper));
      expect(lost).toBe(true);
    });
  }

  it('keeps the looks on the words they were on, braces and answers gone', () => {
    const red = (start: number, end: number) => [{ start, end, color: 'cc0000' }];
    const marked = detached(paperOf([createQuestion('mark', { id: 'a', prompt: 'Il {mange} une pomme.', points: 1, looks: [{ at: 'prompt', runs: red(3, 10) }, ] })]), 'a').paper.freeBlocks![0];
    expect(marked.kind === 'text' && marked.runs).toEqual(red(3, 8));
    const [, grid] = detached(paperOf([createQuestion('table', {
      id: 'a', prompt: 'Complète.', points: 1, table: { columns: ['A', 'B'], rows: [['x', 'le {chat} noir']] }, looks: [{ at: 'cell:0:1', runs: red(10, 14) }, { at: 'column:0', runs: red(0, 1) }],
    })]), 'a').paper.freeBlocks!;
    expect(grid.kind === 'table' && grid.formats).toEqual([{ row: 0, column: 0, runs: red(0, 1) }, { row: 1, column: 1, runs: red(8, 12) }]);
  });

  it('keeps the line over a table or a picture on its page, and the example readable under Arabic words', () => {
    const [words] = detached(paperOf([createQuestion('table', { id: 'a', prompt: 'Lis.\nComplète.', points: 1, table: { columns: ['A'], rows: [['x']] } })]), 'a').paper.freeBlocks!;
    expect(words.kind === 'text' && words.layout).toEqual([{ index: 0, points: 1 }, { index: 1, keepNext: true }]);
    const turned = createQuestion('transform', { id: 'a', prompt: 'حول', points: 1, example: true, pairs: pairs(['un mot', 'des mots'], ['un chat', 'x']) });
    const [arabic] = detached({ ...paperOf([turned]), language: 'ar' }, 'a').paper.freeBlocks!;
    expect(arabic.kind === 'text' && arabic.paragraphs[1]).toBe('مثال : un mot \u200f←\u200f des mots');
  });

  it('leaves its copy alone', () => {
    const { paper, id } = duplicateQuestion(paperOf([choice('a')]), 'a');
    const copy = paper.parts[0].questions[1];
    expect(copy.choices.map((item) => item.id).some((own) => ['x', 'y', 'z'].includes(own))).toBe(false);
    expect(copy.choices.find((item) => item.id === copy.correctChoiceId)?.text).toBe('Rabat');
    const next = detached(paper, 'a').paper;
    expect(next.parts[0].questions).toEqual([copy]);
    expect(copy.id).toBe(id!);
    expect(moveQuestionBy(paper, 'a', 1).parts[0].questions[1]).toBe(paper.parts[0].questions[0]);
  });
});

describe('a selection over several blocks linked to one question', () => {
  const linked = (paper: ExamPaper, blocks: string[], start: number, end: number) => {
    const source = gatheredSource(paper, blocks, start, end);
    if (!source) return null;
    const proposal = proposeQuestion(source, 'short_answer', { recognise: false });
    return { next: convertWriting(paper, source, proposal), proposal, source };
  };
  const blocks = [text('t', 'Avant.\nObserve la photo.', 'n', { layout: [{ index: 1, points: 4 }] }), image('i', 'n'), text('u', 'Que montre-t-elle ?', 'n'), lines('l', 'n', 5), text('v', 'Après.', 'n')];

  it('takes its words, its picture, its points and its lines, and leaves the rest where it was', () => {
    const paper = paperOf([short('n', 'Ensuite.')], blocks);
    const { next, proposal } = linked(paper, ['t', 'i', 'u'], 7, 19)!;
    const [question] = next!.parts[0].questions;
    expect([question.prompt, question.image, question.pictureLine, question.points, question.lines]).toEqual(['Observe la photo.\nQue montre-t-elle ?', { src: PICTURE, width: 40 }, 0, 4, 5]);
    expect(next!.freeBlocks!.map((block) => [block.beforeQuestionId, block.kind === 'text' && block.paragraphs.join('|')])).toEqual([[question.id, 'Avant.'], ['n', 'Après.']]);
    expect(proposal.notes).toContainEqual({ kind: 'picture', moved: false });
    expect(scoredPoints(next!)).toBe(scoredPoints(paper));
  });

  it('keeps its picture between the same words, and gives it back there', () => {
    const paper = paperOf([short('n', 'Ensuite.')], blocks);
    const { next } = linked(paper, ['t', 'i', 'u'], 7, 19)!;
    const { paper: back, at } = detached(next!, next!.parts[0].questions[0].id, 2);
    expect(said(back)).toEqual(['Avant.|Observe la photo.', 'image', 'Que montre-t-elle ?', 'lines 5', 'Après.']);
    expect(back.freeBlocks![0]).toMatchObject({ layout: [{ index: 1, points: 4, keepNext: true }] });
    // Its first text alone is selected: the words go on past the picture.
    expect([at.start, at.end]).toEqual([7, 24]);
    const looked = detached(paperOf([short('a', 'Un deux.\nTrois quatre.\nCinq.', { image: { src: PICTURE, width: 30 }, pictureLine: 0, bold: [{ start: 3, end: 14 }] })]), 'a', 2).paper.freeBlocks!;
    expect(looked.map((block) => (block.kind === 'text' ? [block.paragraphs, block.runs] : block.kind))).toEqual([[['Un deux.'], [{ start: 3, end: 8, bold: true }]], 'image', [['Trois quatre.', 'Cinq.'], [{ start: 0, end: 5, bold: true }]], 'lines']);
  });

  it('says a picture prints elsewhere only when it cannot stay', () => {
    const line = (list: FreeBlock[], end: number, type: ConvertType = 'mcq') => {
      const source = gatheredSource(paperOf([], list), list.map(({ id }) => id), 0, end)!;
      const { question, notes } = proposeQuestion(source, type, { recognise: true });
      return [question.pictureLine, notes.find((note) => note.kind === 'picture')];
    };
    const [stays, moves] = [{ kind: 'picture', moved: false } as const, { kind: 'picture', moved: true } as const];
    // Over the answers it is under the words; among them, or before every word, it has no place.
    expect(line([text('t', '1) Choisis.\nBien.', null), image('i', null), text('u', '☐ Rabat\n☐ Fès', null)], 13)).toEqual([undefined, stays]);
    expect(line([text('t', 'Choisis.\n☐ Rabat', null), image('i', null), text('u', '☐ Fès', null)], 5)).toEqual([undefined, moves]);
    expect(line([text('t', '2) Observe. (2 pts)', null), image('i', null), text('u', 'Explique.', null)], 9, 'short_answer')).toEqual([0, stays]);
  });

  it('takes only the words chosen, from the middle of one text to the middle of another', () => {
    const { next } = linked(paperOf([short('n', 'Ensuite.')], blocks), ['t', 'i', 'u'], 7, 11)!;
    expect(next!.parts[0].questions[0].prompt).toBe('Observe la photo.\nQue montre-');
    expect(next!.freeBlocks!.map((block) => (block.kind === 'text' ? block.paragraphs.join('|') : block.kind))).toEqual(['Avant.', 't-elle ?', 'lines', 'Après.']);
  });

  it('is refused with a table, a second picture, or words after the lines, and when the writing changed since', () => {
    const table: FreeBlock = { id: 'w', kind: 'table', partId: 'p', beforeQuestionId: 'n', rows: [['Un', 'Deux']], align: ['left', 'left'], header: false };
    const paper = paperOf([short('n', 'Ensuite.')], [...blocks, table, image('j', 'n')]);
    expect(gatheredSource(paper, ['v', 'w'], 0, 1)).toBeNull();
    expect(gatheredSource(paper, ['t', 'i', 'u', 'l', 'v'], 0, 6)).toBeNull();
    expect(gatheredSource(paperOf([short('n', 'Ensuite.')], [blocks[0], blocks[1], image('j', 'n')]), ['t', 'i', 'j'], 0, 1)).toBeNull();
    const { source, proposal } = linked(paper, ['t', 'i', 'u'], 7, 19)!;
    expect(convertWriting({ ...paper, freeBlocks: paper.freeBlocks!.map((block) => (block.id === 'u' ? text('u', 'Autre.', 'n') : block)) }, source, proposal)).toBeNull();
    expect(convertWriting({ ...paper, freeBlocks: paper.freeBlocks!.filter((block) => block.id !== 'i') }, source, proposal)).toBeNull();
  });
});

describe('the answers of a multiple choice', () => {
  it('move with their correction and their look; the right one taken away leaves none', () => {
    const question = choice('a', 'Choisis.', { looks: [{ at: 'choice:x', runs: [{ start: 0, end: 5, color: 'ff0000' }] }] });
    const moved = moveChoice('x', 1)(question);
    expect([moved.choices.map((item) => item.text), moved.correctChoiceId, moved.looks]).toEqual([['Fès', 'Rabat', 'Oujda'], 'x', question.looks]);
    expect(moveChoice('x', -1)(question)).toBe(question);
    expect(moveChoice('z', 1)(question)).toBe(question);
    expect(removeChoice('x')(moved).correctChoiceId).toBeNull();
    expect(removeChoice('y')(moved).correctChoiceId).toBe('x');
  });
});
