import { describe, expect, it } from 'bun:test';
import type { ExamPaper } from '@sms/contracts';
import { clearedPaper, emptyPaper, isPaperBlank } from '@/features/Exams/paper/config/examPaperModel';
import { hasOwnHeader, isSchoolHeader, openWord, withOriginalHeader, withSchoolHeader, wordHeaderLines, type WordFile } from '@/features/Exams/paper/config/wordOpen';
import type { WordItem } from '@/features/Exams/paper/config/paperWordImport';

/** Invented files, shaped as the school's: their header in a table or in lines, then the exercises. */
const text = (...paragraphs: string[]): WordItem => ({ kind: 'text', fragment: { paragraphs } });
const table = (...rows: string[][]): WordItem => ({ kind: 'table', rows, align: rows[0].map(() => 'left'), header: false, rightToLeft: false } as WordItem);
const HEADER = [table(['Groupe scolaire Les Oliviers', 'Année scolaire : 2026/2027'], ['Nom et prénom : ……………', 'Classe : CE2']), text('Contrôle de mathématiques')];
const BODY = [text('Exercice 1 : Calcule', '12 + 5 = ……'), table(['5 + 3', '8 - 2']), text('Exercice 2 : Écris une phrase.')];
const word = (items: WordItem[], more: Partial<WordFile> = {}): WordFile => ({ name: 'controle.docx', items, notes: [], ...more });
const gaps = { equation: '[équation]', chart: '[graphique]', shapes: '[dessin]', object: '[objet]', symbol: '[symbole]' };
let last = 0;
const ids = () => () => `n${++last}`;
const blank = (language: ExamPaper['language'] = 'fr') => clearedPaper(emptyPaper({ language, header: { school: 'École Test' } }));
const open = (paper: ExamPaper, file: WordFile, aside?: boolean) => {
  const result = openWord(paper, file, { newId: ids(), gaps, aside });
  if ('refused' in result) throw new Error(result.refused);
  return result;
};
const written = (paper: ExamPaper) => (paper.freeBlocks ?? []).flatMap((block) => (block.kind === 'text' ? block.paragraphs : block.kind === 'table' ? block.rows.flat() : [])).join('\n');

describe('what is surely the school’s header', () => {
  it('names the institution, the pupil or the class, two of them at least', () => {
    expect(isSchoolHeader(HEADER)).toBe(true);
    expect(isSchoolHeader([table(['مدرسة الزيتون', 'المستوى : الثالث'], ['الاسم : ……', 'التاريخ : ……'])])).toBe(true);
    expect(isSchoolHeader([text('Nom : ………… Prénom : …………')])).toBe(true);
    expect(isSchoolHeader([text('Groupe scolaire')])).toBe(false);
  });

  it('asks nothing of the pupils, and tells no story', () => {
    expect(isSchoolHeader([text('Nom : ……', 'Exercice 1 : Calcule')])).toBe(false);
    expect(isSchoolHeader([text('École primaire, classe de CE2', `À l’école, Nadia ${'raconte sa journée '.repeat(12)}`)])).toBe(false);
  });
});

describe('a Word file opened', () => {
  it('is the paper at once, under the school’s header, its own kept aside', () => {
    const { paper, header, correction, notes } = open(blank(), word([...HEADER, ...BODY]));
    expect([header, correction, notes]).toEqual(['school', null, []]);
    expect(paper.header.showLetterhead).not.toBe(false);
    expect(written(paper)).toContain('Exercice 1');
    expect(written(paper)).not.toContain('Nom et prénom');
    expect(wordHeaderLines(paper).join(' ')).toContain('Groupe scolaire Les Oliviers');
    expect(paper.parts).toEqual([]);
  });

  it('puts the caret before its first words, as Word does', () => {
    const { paper, focus } = open(blank(), word([...HEADER, ...BODY]));
    expect(focus).toMatchObject({ id: paper.freeBlocks![0].id, start: 0, end: 0 });
  });

  it('loses no word of it, in the paper or aside', () => {
    const { paper } = open(blank(), word([...HEADER, ...BODY]));
    const all = `${written(paper)}\n${wordHeaderLines(paper).join('\n')}`.replace(/\s+/gu, ' ');
    for (const item of [...HEADER, ...BODY]) for (const line of item.kind === 'text' ? item.fragment.paragraphs : item.kind === 'table' ? item.rows.flat() : []) expect(all).toContain(line.replace(/\s+/gu, ' ').trim());
  });

  it('gives its header back, and takes it away again, nothing changed between', () => {
    for (const language of ['fr', 'ar'] as const) {
      const { paper } = open(blank(language), word([...HEADER, ...BODY]));
      const back = withOriginalHeader(paper, ids())!;
      expect(back.header.showLetterhead).toBe(false);
      expect(back.wordHeader).toBeUndefined();
      expect(written(back)).toContain('Nom et prénom');
      expect(hasOwnHeader(back)).toBe(true);
      const again = withSchoolHeader(back, ids());
      expect(again.header.showLetterhead).toBe(true);
      expect(written(again)).toBe(written(paper));
      expect(wordHeaderLines(again)).toEqual(wordHeaderLines(paper));
    }
    expect(withOriginalHeader(blank(), ids())).toBeNull();
  });

  it('keeps what was typed since when its header is put back', () => {
    const { paper } = open(blank(), word([...HEADER, ...BODY]));
    const typed = { ...paper, freeBlocks: paper.freeBlocks!.map((block, index) => (index === 0 && block.kind === 'text' ? { ...block, paragraphs: [...block.paragraphs, 'Une ligne de plus.'] } : block)) };
    expect(written(withOriginalHeader(typed, ids())!)).toContain('Une ligne de plus.');
  });

  it('keeps on the paper a top that only may be a header, and says so', () => {
    const { paper, header } = open(blank(), word([table(['Classe : CE2']), ...BODY]));
    expect(header).toBe('unsure');
    expect(paper.header.showLetterhead).not.toBe(false);
    expect(paper.wordHeader).toBeUndefined();
    expect(written(paper)).toStartWith('Classe : CE2');
    // The teacher says it is one: it goes aside, and comes back.
    const taken = withSchoolHeader(paper, ids());
    expect(written(taken)).not.toContain('Classe : CE2');
    expect(written(withOriginalHeader(taken, ids())!)).toStartWith('Classe : CE2');
  });

  it('leaves the file’s header on the paper, alone, where none can be kept aside', () => {
    const { paper, header } = open(blank(), word([...HEADER, ...BODY]), false);
    expect(header).toBe('original');
    expect(paper.header.showLetterhead).toBe(false);
    expect(paper.wordHeader).toBeUndefined();
    expect(written(paper)).toContain('Nom et prénom');
  });

  it('takes the place of work already written, its look with it, and keeps what the exam says', () => {
    const before = open(blank(), word([text('Mon travail.')])).paper;
    const old: ExamPaper = { ...before, header: { ...before.header, textSize: 'large', subject: 'Histoire' } };
    const { paper } = open(old, word([...HEADER, ...BODY]));
    expect(written(paper)).not.toContain('Mon travail.');
    expect(paper.header.textSize).toBeUndefined();
    expect(paper.header.subject).toBe('Histoire');
    expect(isPaperBlank(old)).toBe(false);
  });

  it('says it is a correction, and writes it on the paper', () => {
    const { paper, correction } = open(blank(), word([...HEADER, text('CORRIGÉ'), ...BODY], { name: 'controle corrigé.docx' }));
    expect(correction).not.toBeNull();
    expect(written(paper)).toMatch(/corrig/iu);
    const again = withSchoolHeader(withOriginalHeader(paper, ids())!, ids());
    expect(written(again)).toMatch(/corrig/iu);
  });

  it('is in the language it is written in, the school’s header with it; in both, in the paper’s', () => {
    const arabic = [text('التمرين الأول : احسب', 'اكتب جملة عن المدرسة.')];
    expect(open(blank('fr'), word(arabic)).paper.language).toBe('ar');
    expect(open(blank('ar'), word(BODY)).paper.language).toBe('fr');
    for (const language of ['fr', 'ar'] as const) expect(open(blank(language), word([...arabic, ...BODY])).paper.language).toBe(language);
    // Sums alone say no language.
    expect(open(blank('ar'), word([text('12 + 5 = ……')])).paper.language).toBe('ar');
  });

  it('opens what it can of a file with something the paper cannot draw, and tells it', () => {
    const notes = [{ kind: 'chart' as const, near: 'Observe le graphique' }];
    const opened = open(blank(), word([text('Observe le graphique', '\uE001'), ...BODY], { notes }));
    expect(opened.notes).toEqual(notes);
    expect(written(opened.paper)).toContain('[graphique]');
  });

  it('opens nothing when there is nothing to open', () => {
    expect(openWord(blank(), word([text('', ' ')]), { newId: ids(), gaps })).toEqual({ refused: 'empty' });
  });
});
