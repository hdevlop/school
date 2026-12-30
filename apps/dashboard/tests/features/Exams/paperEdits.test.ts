import { describe, expect, it } from 'bun:test';
import { EXAM_PAPER_LIMITS } from '@sms/contracts';
import { addQuestion, createQuestion, emptyPaper, findQuestion, unmarkBlanks, updateQuestion } from '@/features/Exams/paper/config/examPaperModel';
import { isAnswerField, addChoice, addPair, addPoint, addProblemRow, barText, movePoint, removePoint, withImageWidth, withoutImage, withPointName, withOperation, withResults, addSentence, issueOnPaper, problemPairs, removeChoice, removeSentence, toggleBlankAt, together, withCorrectChoice, withTruth,
  printedSentences, promptSource, promptStyles, stylesAt, typedText, withCell, withChoice, withPair, withPrompt, withSentence, withStyleToggled, } from '@/features/Exams/paper/config/paperEdits';

/** A paper with one question, and that question read back after `edit`. */
function edited(question: ReturnType<typeof createQuestion>, edit: Parameters<typeof updateQuestion>[2]) {
  const paper = emptyPaper();
  const start = addQuestion(paper, paper.parts[0].id, question);
  return findQuestion(updateQuestion(start, question.id, edit), question.id)!.question;
}

describe('typing on the paper', () => {
  it('edits a fill-in question with its answers in braces, as its editor field does', () => {
    const question = { ...createQuestion('fill_blank'), ...unmarkBlanks('Le chat {saute} sur le {mur}.') };
    expect(promptSource(question)).toBe('Le chat {saute} sur le {mur}.');

    const changed = edited(question, withPrompt('Le chien {court} dans le {jardin}.'));
    expect(changed.prompt).not.toContain('{');
    expect(promptSource(changed)).toBe('Le chien {court} dans le {jardin}.');
  });

  it('keeps a plain question\'s words as typed, its underlined words moving with them', () => {
    const question = { ...createQuestion('short_answer'), prompt: 'Relève le mot souligné.', underline: [{ start: 14, end: 22 }] };
    expect(promptSource(question)).toBe(question.prompt);

    const changed = edited(question, withPrompt('Relève dans le texte le mot souligné.'));
    expect(changed.prompt).toBe('Relève dans le texte le mot souligné.');
    expect(changed.underline).toEqual([{ start: 28, end: 36 }]);
    expect(changed.prompt.slice(28, 36)).toBe('souligné');
  });

  it('makes words bold, italic or underlined from the paper, on whole words, and takes the style off again', () => {
    const question = { ...createQuestion('short_answer'), prompt: 'Lis la phrase :\nLe chat dort.' };
    const at = question.prompt.indexOf('chat');
    // The selection inside the word: the whole word.
    const bold = edited(question, withStyleToggled(question.prompt, 'bold', at + 1, at + 3));
    expect(bold.bold).toEqual([{ start: at, end: at + 4 }]);
    expect(stylesAt(bold, bold.prompt, at, at + 4)).toEqual({ bold: true, italic: false, underline: false });
    const both = edited(bold, withStyleToggled(bold.prompt, 'italic', at, at + 4));
    expect(both).toMatchObject({ bold: [{ start: at, end: at + 4 }], italic: [{ start: at, end: at + 4 }] });
    expect('bold' in edited(both, withStyleToggled(both.prompt, 'bold', at, at + 4))).toBe(false);
  });

  it('styles words typed but not yet kept: the text and the style are one change, the other styles follow', () => {
    const question = { ...createQuestion('short_answer'), prompt: 'Le chat dort.', underline: [{ start: 8, end: 12 }] };
    const typed = 'Le petit chat dort.';
    const changed = edited(question, withStyleToggled(typed, 'italic', 3, 8));
    expect(changed.prompt).toBe(typed);
    expect(changed.italic).toEqual([{ start: 3, end: 8 }]);
    expect(changed.underline).toEqual([{ start: 14, end: 18 }]);
  });

  it('styles a fill-in question\'s words where its field shows them, its answers in braces', () => {
    const question = { ...createQuestion('fill_blank'), ...unmarkBlanks('Le {chat} dort sur le mur.') };
    const shown = promptSource(question);
    const at = shown.indexOf('mur');
    const changed = edited(question, withStyleToggled(shown, 'bold', at, at + 3));
    const stored = changed.bold![0];
    expect(changed.prompt.slice(stored.start, stored.end)).toBe('mur');
    expect(promptStyles(changed).bold).toEqual([{ start: at, end: at + 3 }]);
  });

  it('changes the one choice, statement or row typed in', () => {
    const mcq = createQuestion('mcq');
    const [first, second] = mcq.choices;
    const choices = edited(mcq, withChoice(second.id, 'Rabat')).choices;
    expect(choices.find((choice) => choice.id === second.id)?.text).toBe('Rabat');
    expect(choices.find((choice) => choice.id === first.id)?.text).toBe(first.text);

    const matching = { ...createQuestion('matching'), pairs: [{ id: 'a', left: 'chat', right: 'miaule' }, { id: 'b', left: 'chien', right: 'aboie' }] };
    expect(edited(matching, withPair('b', 'right', 'jappe')).pairs).toEqual([
      { id: 'a', left: 'chat', right: 'miaule' },
      { id: 'b', left: 'chien', right: 'jappe' },
    ]);
  });

  it('finds a reorder question\'s printed sentence where it is stored, past the empty ones', () => {
    const question = { ...createQuestion('reorder'), sentences: ['Il se lève.', '', 'Il part à l\'école.'] };
    const stored = printedSentences(question);
    expect(stored).toEqual([0, 2]);
    // The second printed sentence is the third stored.
    expect(edited(question, withSentence(stored[1], 'Il prend le bus.')).sentences).toEqual(['Il se lève.', '', 'Il prend le bus.']);
  });

  it('changes a table\'s header or cell, filling out a short row to it', () => {
    const question = { ...createQuestion('table'), table: { columns: ['Singulier', 'Pluriel'], rows: [['un œil']] } };
    expect(edited(question, withCell(null, 1, 'Au pluriel')).table.columns).toEqual(['Singulier', 'Au pluriel']);
    expect(edited(question, withCell(0, 1, '{des yeux}')).table.rows).toEqual([['un œil', '{des yeux}']]);
  });

  it('reads what was typed as the field keeps it', () => {
    // A field of one line: a pasted or typed break is a space, the edges trimmed.
    expect(typedText('  Partie\nun  ', false)).toBe('Partie un');
    // Several lines: the breaks kept, the browser's trailing break and spaces dropped.
    expect(typedText('Complète :\r\nLe chat {saute}.\n\n', true)).toBe('Complète :\nLe chat {saute}.');
    // The paper's own non-breaking space before a colon stays.
    expect(typedText('Complète :', false)).toBe('Complète :');
  });
});

describe('setting a question on the paper', () => {
  it('adds a row after the one typed in, as one change, up to what the paper takes', () => {
    const question = { ...createQuestion('mcq'), choices: [{ id: 'a', text: 'Un' }, { id: 'b', text: 'Deux' }] };
    const added = edited(question, together(withChoice('a', 'Une'), addChoice('new', 'a')));
    expect(added.choices.map(({ id, text }) => `${id}:${text}`)).toEqual(['a:Une', 'new:', 'b:Deux']);
    const full = Array.from({ length: 12 }, (_, index) => addChoice(`c${index}`)).reduce((current, edit) => edit(current), question);
    expect(full.choices).toHaveLength(8);
    expect(edited({ ...createQuestion('reorder'), sentences: ['1', '2'] }, addSentence(0)).sentences).toEqual(['1', '', '2']);
    expect(edited({ ...createQuestion('reorder'), sentences: ['1', '2'] }, removeSentence(0)).sentences).toEqual(['2']);
  });

  it('ticks the right answer, and forgets it with its choice', () => {
    const question = { ...createQuestion('mcq'), choices: [{ id: 'a', text: 'Un' }, { id: 'b', text: 'Deux' }] };
    const ticked = edited(question, withCorrectChoice('b', true));
    expect(ticked.correctChoiceId).toBe('b');
    expect(removeChoice('a')(ticked).correctChoiceId).toBe('b');
    expect(removeChoice('b')(ticked).correctChoiceId).toBeNull();
    const statements = { ...createQuestion('true_false'), pairs: [{ id: 's', left: 'La lune', right: '' }] };
    expect(edited(statements, withTruth('s', false)).pairs[0].right).toBe('false');
    expect(edited(statements, withTruth('s', null)).pairs[0].right).toBe('');
    expect(edited(createQuestion('true_false'), withTruth(null, true)).answer).toBe(true);
    expect(edited(statements, addPair('t', 's')).pairs.map(({ id }) => id)).toEqual(['s', 't']);
  });

  it('keeps the boxes of a problem saved before they were rows when a question is added', () => {
    const old = { ...createQuestion('problem'), pairs: [{ id: 'q1', left: 'Combien ?', right: '3' }] };
    expect(problemPairs(old).map(({ box }) => Boolean(box))).toEqual([false, true]);
    expect(edited(old, addProblemRow({ id: 'q2', left: '', right: '' })).pairs.map(({ left, box }) => (box ? 'box' : left))).toEqual(['Combien ?', 'box', '']);
  });

  it('makes a blank of the words selected, and words of the blank again', () => {
    const made = toggleBlankAt('Le chat dort.', 3, 8);
    expect(made?.value).toBe('Le {chat} dort.');
    expect(toggleBlankAt(made!.value, 3, 9)?.value).toBe('Le chat dort.');
    expect(toggleBlankAt('Le  dort.', 3, 3)?.value).toBe('Le {} dort.');
    expect(toggleBlankAt('Le {chat} dort.', 0, 12)).toBeNull();
    expect(toggleBlankAt('Un\nDeux', 0, 5)).toBeNull();
  });

  it('works an operation out as it is typed, and leaves a result the teacher typed', () => {
    const sums = { ...createQuestion('operations'), pairs: [{ id: 'a', left: '', right: '' }, { id: 'b', left: '7 : 3', right: '2,33' }] };
    const typed = edited(sums, withOperation('a', '245 + 37', 'reste'));
    expect(typed.pairs[0]).toEqual({ id: 'a', left: '245 + 37', right: '282' });
    expect(edited(typed, withOperation('a', '437 : 12', 'reste')).pairs[0].right).toBe('36 (reste 5)');
    expect(edited(typed, withOperation('a', 'pose', 'reste')).pairs[0].right).toBe('');
    expect(edited(typed, withOperation('b', '8 : 3', 'reste')).pairs[1].right).toBe('2,33');
    expect(edited({ ...sums, pairs: [{ id: 'a', left: '3 x 4', right: '' }, sums.pairs[1]] }, withResults('reste')).pairs.map((pair) => pair.right)).toEqual(['12', '2,33']);
  });

  it('puts, moves, names and takes away a picture’s points', () => {
    const question = { ...createQuestion('label'), image: { src: 'data:,', width: 70 } };
    const put = edited(question, together(addPoint('a', 10.04, 120), addPoint('b', 50, 50)));
    expect(put.labels).toEqual([{ id: 'a', x: 10, y: 100, text: '' }, { id: 'b', x: 50, y: 50, text: '' }]);
    const set = edited(put, together(movePoint('a', -3, 40), withPointName('b', 'La tige')));
    expect(set.labels).toEqual([{ id: 'a', x: 0, y: 40, text: '' }, { id: 'b', x: 50, y: 50, text: 'La tige' }]);
    expect(edited(set, removePoint('a')).labels?.map((point) => point.id)).toEqual(['b']);
    expect(edited(set, withImageWidth(48.6)).image?.width).toBe(49);
    expect(edited(set, withImageWidth(1000)).image?.width).toBe(EXAM_PAPER_LIMITS.imageWidthMax);
    const bare = edited(set, withoutImage);
    expect(bare.image).toBeUndefined();
    expect(bare.labels).toHaveLength(2);
    const full = { ...question, labels: Array.from({ length: EXAM_PAPER_LIMITS.labels }, (_, at) => ({ id: `p${at}`, x: 0, y: 0, text: '' })) };
    expect(edited(full, addPoint('more', 1, 1)).labels).toHaveLength(EXAM_PAPER_LIMITS.labels);
  });

  it('writes a bar’s value with a comma', () => {
    expect(barText(7.5)).toBe('7,5');
    expect(barText(0.1 + 0.2)).toBe('0,3');
  });

  it('finds on the paper what a warning is about, and the form only for what is not set there', () => {
    const choices = { ...createQuestion('mcq'), choices: [{ id: 'a', text: 'Un' }, { id: 'b', text: '' }] };
    expect(issueOnPaper(choices, 'prompt')).toEqual({ at: 'prompt' });
    expect(issueOnPaper(choices, 'choices')).toEqual({ at: 'choice:b' });
    expect(issueOnPaper(choices, 'correct')).toBeNull();
    expect(issueOnPaper(createQuestion('short_answer'), 'key')).toEqual({ at: 'expected' });
    const picture = { ...createQuestion('label'), labels: [{ id: 'a', x: 1, y: 1, text: 'Un' }, { id: 'b', x: 2, y: 2, text: '' }] };
    expect(issueOnPaper(picture, 'image')).toBeNull();
    expect(issueOnPaper(picture, 'labels')).toEqual({ at: 'label:b' });
    const sums = { ...createQuestion('operations'), pairs: [{ id: 'a', left: '2 + 2', right: '5' }, { id: 'b', left: '3 + 1', right: '' }] };
    expect(issueOnPaper(sums, 'result')).toEqual({ at: 'pair:a:right' });
    expect(issueOnPaper(sums, 'key')).toEqual({ at: 'pair:b:right' });
    expect(issueOnPaper({ ...sums, pairs: [{ id: 'a', left: '', right: '' }] }, 'operations')).toEqual({ at: 'pair:a:left' });
    const bars = { ...createQuestion('chart'), pairs: [{ id: 'a', left: 'Lundi', right: '4' }, { id: 'b', left: 'Mardi', right: 'x' }] };
    expect(issueOnPaper(bars, 'bars')).toEqual({ at: 'pair:b:right' });
    expect(issueOnPaper(bars, 'key')).toEqual({ at: 'expected' });
    expect(issueOnPaper(createQuestion('operations'), 'points')).toBeNull();
  });
});

describe('isAnswerField', () => {
  const pairs = [{ id: 'a', left: 'un mot', right: 'des mots' }, { id: 'b', left: 'un chat', right: 'des chats' }];
  const names = (type: Parameters<typeof createQuestion>[0], patch: Partial<ReturnType<typeof createQuestion>>, fields: string[]) =>
    fields.filter((at) => isAnswerField({ ...createQuestion(type), ...patch }, at));

  it('only what the pupils’ copy never prints needs the answer key', () => {
    expect(names('short_answer', {}, ['prompt', 'expected'])).toEqual(['expected']);
    expect(names('label', {}, ['prompt', 'label:l1'])).toEqual(['label:l1']);
    expect(names('operations', { pairs }, ['pair:a:left', 'pair:a:right'])).toEqual(['pair:a:right']);
    expect(names('problem', { pairs }, ['pair:a:left', 'pair:a:right'])).toEqual(['pair:a:right']);
    expect(names('classify', {}, ['column:0', 'cell:0:1'])).toEqual(['cell:0:1']);
    // Printed for the pupils: words to match, a chart's values, a table's cells, choices.
    expect(names('matching', { pairs }, ['pair:a:left', 'pair:a:right'])).toEqual([]);
    expect(names('chart', { pairs }, ['pair:a:right'])).toEqual([]);
    expect(names('table', {}, ['cell:0:0'])).toEqual([]);
    expect(names('mcq', {}, ['choice:c1'])).toEqual([]);
  });

  it('a transform’s example is printed with its answer', () => {
    expect(names('transform', { pairs, example: true }, ['pair:a:right', 'pair:b:right'])).toEqual(['pair:b:right']);
    expect(names('transform', { pairs, example: false }, ['pair:a:right', 'pair:b:right'])).toEqual(['pair:a:right', 'pair:b:right']);
  });
});
