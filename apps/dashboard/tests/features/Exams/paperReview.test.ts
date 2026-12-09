import { describe, expect, it } from 'bun:test';
import {
  blankAnswers, blankMarks, blankRoom, blankRooms, BOX_BLANK, cellAnswer, isBoxAnswer, cellPieces, createPart, isBlankCell, spreadTableKey, tableBlanks, toAnswerCell, toTextCell, createQuestion, emptyPaper, joinPrompt, markBlanks, normalizePaper, nextQuestionPoints, paperIssues, paperTakesText,
  joinedToBlanks, pointsLeft, promptBody, promptHead, unmarkBlanks, withBlankAnswer,
} from '@/features/Exams/paper/config/examPaperModel';

// One answer per blank: the key cannot have more or fewer answers than the paper has blanks.
describe('blank answers', () => {
  const question = createQuestion('fill_blank', { prompt: 'Complète :\nLe chat ____ sur le mur.\nاقتنـ____ التلميذ كتابا ____.', expected: '' });

  it('gives one answer per blank, in their order', () => {
    expect(blankAnswers(question)).toEqual(['', '', '']);
    const answered = { ...question, expected: withBlankAnswer(question, 1, 'ى') };
    expect(blankAnswers(answered)).toEqual(['', 'ى', '']);
    expect(blankAnswers({ ...answered, expected: withBlankAnswer(answered, 0, 'saute') })).toEqual(['saute', 'ى', '']);
  });

  it('splits an older one-line key at its commas', () => {
    expect(blankAnswers({ ...question, expected: 'saute, ى, جديدا' })).toEqual(['saute', 'ى', 'جديدا']);
    expect(blankAnswers({ ...question, expected: 'الصداقة ، الحقيقة ، ي' })).toEqual(['الصداقة', 'الحقيقة', 'ي']);
  });

  it('keeps a comma inside one answer once the key has a line per blank', () => {
    const answered = { ...question, expected: withBlankAnswer(question, 0, 'oui, non') };
    expect(blankAnswers(answered)).toEqual(['oui, non', '', '']);
    expect(withBlankAnswer(answered, 0, '')).toBe('');
  });

  it('an answer stays on one line', () => {
    expect(withBlankAnswer(question, 0, 'a\nb')).toBe('a b\n\n');
  });
});

// The builder shows each answer in its blank: one field for the text and its key.
describe('answers written in their blanks', () => {
  const question = createQuestion('fill_blank', { prompt: 'Complète :\nLe chat ____ sur le mur.\nاقتنـ.... التلميذ كتابا ____.', expected: 'saute\n\nجديدا' });

  it('writes each answer between braces where its blank is', () => {
    expect(markBlanks(question)).toBe('Complète :\nLe chat {saute} sur le mur.\nاقتنـ{} التلميذ كتابا {جديدا}.');
  });

  it('reads the prompt and the key back', () => {
    expect(unmarkBlanks('Complète :\nLe chat {saute} sur le mur.\nاقتنـ{ ى } التلميذ كتابا {}.')).toEqual({
      prompt: 'Complète :\nLe chat ____ sur le mur.\nاقتنـ____ التلميذ كتابا ____.',
      expected: 'saute\nى\n',
    });
    expect(blankAnswers(unmarkBlanks(markBlanks(question)))).toEqual(['saute', '', 'جديدا']);
  });

  it('gives every blank the same room, whatever its answer, so its length is no hint', () => {
    expect(unmarkBlanks('Le {chat} et {l’hippopotame}.').prompt).toBe('Le ____ et ____.');
    expect(blankRoom('l’hippopotame')).toBe(4);
    expect(blankRoom('mot   ')).toBe(6);
  });

  it('keeps the room the teacher leaves in the braces', () => {
    const roomy = { ...question, ...unmarkBlanks('Le chat {saute         } sur le mur.') };
    expect(roomy.prompt).toBe('Le chat ______________ sur le mur.');
    expect(blankRooms(roomy.prompt)).toEqual([14]);
    expect(markBlanks(roomy)).toBe('Le chat {saute         } sur le mur.');
    expect(markBlanks({ prompt: 'Long ________ et court ___.', expected: '' })).toBe('Long {        } et court {}.');
  });

  it('prints a small box for a punctuation mark or a sign, a long blank once widened', () => {
    const marked = unmarkBlanks('هل ذهبت إلى المدرسة{؟} نعم{،} ذهبت{.}\n5 {>} 3 et {saute}');
    expect(marked.prompt).toBe(`هل ذهبت إلى المدرسة${BOX_BLANK} نعم${BOX_BLANK} ذهبت${BOX_BLANK}\n5 ${BOX_BLANK} 3 et ____`);
    expect(marked.expected).toBe('؟\n،\n.\n>\nsaute');
    expect(blankMarks(marked.prompt)).toEqual([BOX_BLANK, BOX_BLANK, BOX_BLANK, BOX_BLANK, '____']);
    expect(markBlanks(marked)).toBe('هل ذهبت إلى المدرسة{؟} نعم{،} ذهبت{.}\n5 {>} 3 et {saute}');
    expect(unmarkBlanks('Fin{ ?    }').prompt).toBe('Fin______');
    expect(isBoxAnswer('?!')).toBe(true);
    expect(isBoxAnswer('a')).toBe(false);
    expect(isBoxAnswer('')).toBe(false);
  });

  it('keeps an Arabic word joined across a blank inside it', () => {
    const joiner = '‍';
    expect(joinedToBlanks('- اقتن', false, true)).toBe(`- اقتن${joiner}`);
    expect(joinedToBlanks('ى التلميذ', true, false)).toBe(`${joiner}ى التلميذ`);
    expect(joinedToBlanks('اقتنَ', false, true)).toBe(`اقتنَ${joiner}`);
    // A blank between words, or beside French, is left as it is.
    expect(joinedToBlanks('اقتنى ', false, true)).toBe('اقتنى ');
    expect(joinedToBlanks('Le chat', false, true)).toBe('Le chat');
    expect(joinedToBlanks(' sur', true, false)).toBe(' sur');
  });

  it('keeps a blank typed bare, with no answer', () => {
    expect(unmarkBlanks('Le {chat} ___ sur le mur.')).toEqual({ prompt: 'Le ____ ___ sur le mur.', expected: 'chat\n' });
    expect(unmarkBlanks('Sans vide.')).toEqual({ prompt: 'Sans vide.', expected: '' });
  });
});

// A table cell holds its answer the same way: « {المدير} », or « ال{مدير} » inside a word.
describe('table cells to fill', () => {
  it('reads a cell into its text and its answers', () => {
    expect(cellPieces('مدير')).toEqual(['مدير']);
    expect(cellPieces('{المدير}')).toEqual(['', 'المدير', '']);
    expect(cellPieces('ال{مدير}ون')).toEqual(['ال', 'مدير', 'ون']);
  });

  it('tells a whole cell to fill from a cell with a blank inside', () => {
    expect(isBlankCell('')).toBe(true);
    expect(isBlankCell(' {المدير} ')).toBe(true);
    expect(isBlankCell('{}')).toBe(true);
    expect(isBlankCell('ال{مدير}')).toBe(false);
    expect(isBlankCell('مدير')).toBe(false);
  });

  it('turns a cell into one the pupil fills in, and back', () => {
    expect(cellAnswer('{المدير}')).toBe('المدير');
    expect(cellAnswer('{}')).toBe('');
    expect(cellAnswer('مدير')).toBeNull();
    expect(cellAnswer('ال{مدير}')).toBeNull();
    expect(toAnswerCell('مدير')).toBe('{مدير}');
    expect(toAnswerCell('......')).toBe('{}');
    expect(toAnswerCell('{المدير}')).toBe('{المدير}');
    expect(toTextCell('{المدير}')).toBe('المدير');
    expect(toTextCell('مدير')).toBe('مدير');
  });

  it('puts a key written apart in its cells, each group in the row whose word it holds', () => {
    const table = { columns: ['الكلمات', 'ال', 'ل'], rows: [['مطالعة', '{}', '......'], ['رياضة', '', '{}']] };
    const key = 'المُدِيرُ / لِلمُدير ، الصُّورَةُ / لِلصُّورَةِ ، الْمُطَالَعَةُ / لِلْمُطَالَعَةِ ، الرِّيَاضَةُ / لِلرِّيَاضَةِ';
    const spread = spreadTableKey(table, key);
    expect(spread?.table.rows).toEqual([
      ['مطالعة', '{الْمُطَالَعَةُ}', '{لِلْمُطَالَعَةِ}'],
      ['رياضة', '{الرِّيَاضَةُ}', '{لِلرِّيَاضَةِ}'],
    ]);
    // The rows deleted since keep their answers in the key.
    expect(spread?.rest).toBe('المُدِيرُ / لِلمُدير\nالصُّورَةُ / لِلصُّورَةِ');
  });

  it('puts a group in the row in its place when the key has one per row', () => {
    const table = { columns: ['a', 'b'], rows: [['1', ''], ['2', '']] };
    expect(spreadTableKey(table, 'un\ndeux')).toEqual({ table: { ...table, rows: [['1', '{un}'], ['2', '{deux}']] }, rest: '' });
    expect(spreadTableKey(table, '')).toBeNull();
  });

  it('moves a table key written apart into its cells when the paper is read', () => {
    const paper = emptyPaper();
    const question = { ...createQuestion('table'), table: { columns: ['a', 'b'], rows: [['chat', '']] }, expected: 'chats' };
    const read = normalizePaper({ ...paper, parts: [{ ...paper.parts[0], questions: [question] }] }).parts[0].questions[0];
    expect(read.table.rows).toEqual([['chat', '{chats}']]);
    expect(read.expected).toBe('');
  });

  it('counts the blanks and the answered ones', () => {
    expect(tableBlanks({ columns: ['a', 'b'], rows: [['مدير', '{المدير}'], ['صورة', 'ال{}'], ['', '']] })).toEqual({ count: 2, filled: 1 });
  });
});

describe('instruction and text', () => {
  it('splits the prompt at its first line break and joins it back', () => {
    const prompt = 'أكمل الجمل:\nذهب ____ إلى المدرسة.\nسطر آخر';
    expect(promptHead(prompt)).toBe('أكمل الجمل:');
    expect(promptBody(prompt)).toBe('ذهب ____ إلى المدرسة.\nسطر آخر');
    expect(joinPrompt(promptHead(prompt), promptBody(prompt))).toBe(prompt);
    expect(joinPrompt('Seule consigne', '')).toBe('Seule consigne');
  });
});

describe('reading text by subject', () => {
  it('a dictation, a writing or a mathematics paper takes none', () => {
    expect(paperTakesText({ component: 'الإملاء', subject: 'اللغة العربية' })).toBe(false);
    expect(paperTakesText({ component: 'التعبير الكتابي', subject: 'اللغة العربية' })).toBe(false);
    expect(paperTakesText({ component: 'Dictée', subject: 'Français' })).toBe(false);
    expect(paperTakesText({ component: '', subject: 'Mathématiques' })).toBe(false);
    expect(paperTakesText({ component: 'فهم المقروء', subject: 'اللغة العربية' })).toBe(true);
    expect(paperTakesText({ component: 'Lecture', subject: 'Français' })).toBe(true);
    // Only a language's papers are set with one: an empty text elsewhere is not flagged.
    expect(paperTakesText({ component: 'Contrôle 1', subject: 'النشاط العلمي' })).toBe(false);
    expect(paperTakesText({ component: '', subject: 'Éveil scientifique' })).toBe(false);
    expect(paperTakesText({ component: 'Grammaire', subject: 'Langue française' })).toBe(true);
  });

  it('an empty text is not a problem on a dictation', () => {
    const dictation = emptyPaper({ language: 'ar', header: { component: 'الإملاء', subject: 'اللغة العربية' } });
    const reading = emptyPaper({ language: 'ar', header: { component: 'فهم المقروء', subject: 'اللغة العربية' } });
    expect(paperIssues(dictation).some((issue) => issue.kind === 'text')).toBe(false);
    expect(paperIssues(reading).some((issue) => issue.kind === 'text')).toBe(true);
  });
});

describe('a new question\'s points', () => {
  it('never passes what is left to give', () => {
    expect(nextQuestionPoints(14)).toBe(1);
    expect(nextQuestionPoints(0.5)).toBe(0.5);
    // Nothing left: the question still gets its point, and the total shows the excess.
    expect(nextQuestionPoints(0)).toBe(1);
  });

  it('reads what is left from the part\'s plan, else the paper\'s total', () => {
    const planned = createPart('', 10, [createQuestion('short_answer', { points: 6 })]);
    const free = createPart('', 0, [createQuestion('short_answer', { points: 9 })]);
    const paper = { ...emptyPaper({ header: { showPoints: true, totalPoints: 20 } }), parts: [planned, free] };
    expect(pointsLeft(paper, planned.id)).toBe(4);
    expect(pointsLeft(paper, free.id)).toBe(5);
    expect(pointsLeft({ ...paper, header: { ...paper.header, kind: 'continuous', showPoints: false } }, free.id)).toBeUndefined();
  });
});
