import { describe, expect, it } from 'bun:test';
import { boldPieces, type ExamPaper, type ExamPaperBold, type ExamPaperText } from '@sms/contracts';
import { emptyPaper, wordCount } from '@/features/Exams/paper/config/examPaperModel';
import { boldWords, isBoldAt, patchText, rebaseBold, textStylesAt, toggleBold, withTextStyleToggled } from '@/features/Exams/paper/config/paperBold';
import { applyCorrection, spellFields, type SpellFinding } from '@/features/Exams/paper/config/paperSpelling';

/**
 * A vowelization exercise (الشكل): the passage is vowelized except the four
 * runs the pupil vowelizes, which print in bold. "الرَّبِيعِ" stores shadda
 * before fatha, an order NFC would rewrite.
 */
const RUNS = [
  'دعا أبا أنير',
  'أن يرمموا سقف قصبة ابن حمو شيخ القبيلة، وكان قد أعد اللوازم الضرورية كي يباشروا العمل بهدوء.',
  'انطلقت الاشغال بإشارة من أبي أنير',
  'هم يتبادلون',
] as const;
const PASSAGE = `فِي صَبَاحِ يَوْمٍ مِنْ أَيَّامِ الرَّبِيعِ، ${RUNS[0]} جِيرَانَهُ الْبَنَّائِينَ، وَطَلَبَ مِنْهُمْ ${RUNS[1]}\n`
  + `وَفِي الْغَدِ، ${RUNS[2]}، فَكَانَ الْعُمَّالُ يَعْمَلُونَ بِنَشَاطٍ، ${RUNS[3]} النُّكَتَ وَالْأَحَادِيثَ. `
  + 'وَقَدْ بُنِيَتْ هٰذِهِ الْقَصَبَةُ سَنَةَ 1916، وَرُمِّمَتْ آخِرَ مَرَّةٍ سَنَةَ 2016.';

const at = (text: string, words: string): ExamPaperBold => {
  const start = text.indexOf(words);
  if (start < 0) throw new Error(`"${words}" is not in the text`);
  return { start, end: start + words.length };
};

/** Bolds each run as a teacher does: select it, then Bold. */
function boldAll(text: string, runs: readonly string[]) {
  return runs.reduce<ExamPaperBold[]>((current, words) => {
    const { start, end } = at(text, words);
    return toggleBold(text, current, start, end)!.runs;
  }, []);
}

const boldText = (text: string, runs: readonly ExamPaperBold[] | undefined) =>
  boldPieces(text, runs).filter((piece) => piece.bold).map((piece) => piece.text);

describe('the vowelization exercise', () => {
  const bold = boldAll(PASSAGE, RUNS);

  it('prints the four runs bold and the rest plain, the text unchanged', () => {
    expect(PASSAGE.normalize('NFC')).not.toBe(PASSAGE);
    expect(boldText(PASSAGE, bold)).toEqual([...RUNS]);
    expect(boldPieces(PASSAGE, bold).map((piece) => piece.text).join('')).toBe(PASSAGE);
  });

  it('keeps the bold runs bare and every diacritic of the plain text', () => {
    const diacritics = /[ً-ْٰ]/u;
    for (const piece of boldPieces(PASSAGE, bold)) {
      if (piece.bold) expect(diacritics.test(piece.text)).toBe(false);
    }
    const plain = boldPieces(PASSAGE, bold).filter((piece) => !piece.bold).map((piece) => piece.text).join('');
    const count = (text: string) => [...text].filter((char) => diacritics.test(char)).length;
    expect(count(plain)).toBe(count(PASSAGE));
  });

  it('leaves the word count and the spelling check reading the plain text', () => {
    const paper: ExamPaper = { ...emptyPaper({ language: 'ar' }), text: { none: false, title: '', body: PASSAGE, bold } };
    expect(wordCount(paper.text.body)).toBe(wordCount(PASSAGE));
    expect(spellFields(paper).find((field) => field.key === 'text:body')?.text).toBe(PASSAGE);
  });
});

describe('toggleBold', () => {
  const text = 'Les enfants jouent dans la cour.';

  it('widens a selection to whole words, so no word prints in two faces', () => {
    const result = toggleBold(text, [], text.indexOf('fants'), text.indexOf('jou') + 3)!;
    expect(boldText(text, result.runs)).toEqual(['enfants jouent']);
    expect(result.range).toEqual(at(text, 'enfants jouent'));
  });

  it('widens an Arabic selection that ends inside a word or before a diacritic', () => {
    const arabic = 'كَتَبَ التِّلْمِيذُ الدَّرْسَ';
    // From inside "التِّلْمِيذُ" to just before its last damma.
    const word = at(arabic, 'التِّلْمِيذُ');
    expect(boldText(arabic, toggleBold(arabic, [], word.start + 2, word.end - 1)!.runs)).toEqual(['التِّلْمِيذُ']);
  });

  it('leaves the edge spaces of a selection out', () => {
    const { start, end } = at(text, ' jouent ');
    expect(boldText(text, toggleBold(text, [], start, end)!.runs)).toEqual(['jouent']);
  });

  it('bolds the word the caret is in when nothing is selected, and unbolds it the same way', () => {
    const caret = text.indexOf('cour') + 2;
    const on = toggleBold(text, [], caret, caret)!;
    expect(boldText(text, on.runs)).toEqual(['cour']);
    expect(isBoldAt(text, on.runs, caret, caret)).toBe(true);
    expect(toggleBold(text, on.runs, caret, caret)!.runs).toEqual([]);
  });

  it('unbolds part of a run, splitting it', () => {
    const run = [at(text, 'enfants jouent dans')];
    const { start, end } = at(text, 'jouent');
    expect(boldText(text, toggleBold(text, run, start, end)!.runs)).toEqual(['enfants', 'dans']);
  });

  it('bolds the rest when only part of the selection is bold', () => {
    const run = [at(text, 'jouent')];
    const { start, end } = at(text, 'enfants jouent');
    expect(isBoldAt(text, run, start, end)).toBe(false);
    expect(boldText(text, toggleBold(text, run, start, end)!.runs)).toEqual(['enfants jouent']);
  });

  it('does nothing on a selection with no word in it', () => {
    expect(toggleBold(text, [], 3, 4)).toBeNull();
  });
});

describe('rebaseBold', () => {
  const before = 'Les enfants jouent dans la cour.';
  const run = [at(before, 'jouent')];
  const edit = (after: string) => boldText(after, rebaseBold(before, after, run));

  it('moves a run with the words when text is typed before it', () => {
    expect(edit('Les petits enfants jouent dans la cour.')).toEqual(['jouent']);
  });

  it('keeps a run in place when text is typed after it', () => {
    expect(edit('Les enfants jouent dans la grande cour.')).toEqual(['jouent']);
  });

  it('does not bold a new word typed right after or right before a run', () => {
    expect(edit('Les enfants jouent bien dans la cour.')).toEqual(['jouent']);
    expect(edit('Les enfants bien jouent dans la cour.')).toEqual(['jouent']);
  });

  it('grows a run with letters typed inside its word or at its edges', () => {
    expect(edit('Les enfants jouaient dans la cour.')).toEqual(['jouaient']);
    expect(edit('Les enfants jouents dans la cour.')).toEqual(['jouents']);
    expect(edit('Les enfants rejouent dans la cour.')).toEqual(['rejouent']);
  });

  it('drops a run whose words are deleted, and cuts one partly deleted', () => {
    expect(edit('Les enfants  dans la cour.')).toEqual([]);
    const two = [at(before, 'jouent dans')];
    expect(boldText('Les enfants jouent la cour.', rebaseBold(before, 'Les enfants jouent la cour.', two))).toEqual(['jouent']);
  });

  it('keeps every run when the same text comes back', () => {
    expect(rebaseBold(before, before, run)).toEqual(run);
  });

  it('keeps whole words', () => {
    expect(boldWords(before, [{ start: 13, end: 15 }])).toEqual(run);
  });
});

describe('patchText', () => {
  const text: ExamPaperText = { none: false, title: 'La cour', body: 'Les enfants jouent.', bold: [{ start: 12, end: 18 }] };

  it('moves the runs when the text changes', () => {
    expect(patchText(text, { body: 'Les petits enfants jouent.' }).bold).toEqual([{ start: 19, end: 25 }]);
  });

  it('sets the runs it is given, on whole words', () => {
    expect(patchText(text, { bold: [{ start: 5, end: 7 }] }).bold).toEqual([{ start: 4, end: 11 }]);
  });

  it('leaves no bold field on a text without bold, as a paper saved before', () => {
    const plain: ExamPaperText = { none: false, title: '', body: 'Texte' };
    expect('bold' in patchText(plain, { body: 'Texte lu' })).toBe(false);
    expect('bold' in patchText(text, { bold: [] })).toBe(false);
    expect(patchText(text, { title: 'Autre' }).bold).toBe(text.bold);
  });

  it('moves the runs when a spelling correction changes the text', () => {
    const body = 'Les enfant jouent dans la cour.';
    const paper: ExamPaper = { ...emptyPaper(), text: { none: false, title: '', body, bold: [at(body, 'jouent')] } };
    const field = spellFields(paper).find((item) => item.key === 'text:body')!;
    const finding: SpellFinding = {
      id: 'a', field, offset: 4, length: 6, word: 'enfant', issue: 'grammar', message: '', replacements: ['enfants'],
    };
    const next = applyCorrection(paper, finding, 'enfants')!;
    expect(next.text.body).toBe('Les enfants jouent dans la cour.');
    expect(boldText(next.text.body, next.text.bold)).toEqual(['jouent']);
  });

  it('styles the reading text as typed on the paper, its other styles following the words', () => {
    const body = 'Le chat dort sur le mur.';
    const kept: ExamPaperText = { none: false, title: '', body, bold: [at(body, 'chat')] };
    // Typed on the paper, not kept yet: "Le petit chat dort sur le mur." with "dort" made italic.
    const typed = 'Le petit chat dort sur le mur.';
    const start = typed.indexOf('dort');
    const next = withTextStyleToggled(kept, typed, 'italic', start + 1, start + 2);
    expect(next.body).toBe(typed);
    expect(boldText(typed, next.italic)).toEqual(['dort']);
    expect(boldText(typed, next.bold)).toEqual(['chat']);
    expect(textStylesAt(next, typed, start, start + 4)).toEqual({ bold: false, italic: true, underline: false });
    expect(textStylesAt(kept, typed, typed.indexOf('chat'), typed.indexOf('chat') + 4).bold).toBe(true);
    // Toggled again, it goes, and leaves no empty field.
    expect('italic' in withTextStyleToggled(next, typed, 'italic', start, start + 4)).toBe(false);
  });
});
