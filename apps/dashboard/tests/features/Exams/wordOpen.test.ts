import { describe, expect, it } from 'bun:test';
import type { ExamPaper } from '@sms/contracts';
import { clearedPaper, emptyPaper, isPaperBlank } from '@/features/Exams/paper/config/examPaperModel';
import { hasOwnHeader, openingHeader, openWord, withOriginalHeader, withSchoolHeader, wordHeaderLines, type WordFile } from '@/features/Exams/paper/config/wordOpen';
import { asksPupils, isHeaderLine } from '@/features/Exams/paper/config/headerLines';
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

describe('the header a file opens with', () => {
  const cut = (...items: WordItem[]) => openingHeader([...items, ...BODY])?.cut.flatMap((item) => (item.kind === 'text' ? item.fragment.paragraphs : item.kind === 'table' ? item.rows.flat() : [])).filter(Boolean) ?? null;

  it('is taken whole: the school, the fields, the exam’s name over or under them', () => {
    for (const lines of [
      ['Contrôle de mathématiques', 'Nom : ……………… Classe : ……'],
      ['Nom : ……………… Classe : ……', 'Contrôle de mathématiques'],
      ['École Al Amal', 'Mathématiques', 'Nom : ……', 'Évaluation n° 2'],
      ['Royaume du Maroc', 'Ministère de l’éducation nationale', 'Académie régionale Casablanca-Settat', 'Direction provinciale Anfa', 'École Al Amal', 'Année scolaire : 2026/2027', 'Matière : Mathématiques', 'Niveau : CE6', 'Durée : 1h', 'Date : ……', 'Nom : ……', 'Prénom : ……', 'Note : …… / 20'],
      ['مدرسة الأمل', 'فرض في مادة الرياضيات', 'الاسم : ……  القسم : ……'],
      ['Classe : CE2'], ['Nom : Karim Alaoui   Classe : CE6'], ['École Al Amal'], ['Évaluation de SVT – CM1'],
    ]) {
      expect(cut(text(...lines))).toEqual(lines);
      expect(cut(...lines.map((line) => text(line)))).toEqual(lines);
    }
    expect(cut(table(['Classe : CE2']))).toEqual(['Classe : CE2']);
    // Its title under it too: nothing of the header is left.
    expect(openingHeader([...HEADER, ...BODY])!.items).toEqual(BODY);
  });

  it('is not the exam, nor a lesson that has its words', () => {
    for (const line of ['Groupe scolaire', 'École buissonnière', 'Nom : chat, table', 'Classe grammaticale : ……', 'Niveau de langue : ……', 'Matière vivante : ……', 'Cycle de l’eau', 'Histoire d’un loup', 'Le chat dort', 'CORRIGÉ', 'المادة العضوية : ……']) {
      expect([line, cut(text(line))]).toEqual([line, null]);
      // Under a header either.
      if (line !== 'Groupe scolaire') expect([line, cut(text('Nom : ……  Classe : ……', line))]).toEqual([line, ['Nom : ……  Classe : ……']]);
    }
    // Alone, nothing says these are a header.
    for (const line of ['Unité 2 : Les fractions', 'Date : ……', 'Mathématiques']) expect([line, cut(text(line))]).toEqual([line, null]);
    expect(cut(table(['Nom', 'Prénom'], ['', ''], ['', ''], ['', ''], ['', '']))).toBeNull();
    expect(cut(table(['Nom :', 'Verbe :', 'Classe :'], ['', '', '']))).toBeNull();
  });
});

describe('a line at the top of a file', () => {
  it('is a header’s only when all of it is', () => {
    for (const line of [
      'Nom : ……………… Classe : CE6', 'Nom et prénom : Classe : Date :', 'Nom et prénom \t  │  Classe \t', 'NOTE  \t  / 10', 'École Al Amal', 'École Al Amal – Niveau CE6', 'Classe : CE 2',
      'Royaume du Maroc', 'Ministère de l’éducation nationale, du préscolaire et des sports', 'Année scolaire : 2026/2027', 'Contrôle n° 2 de mathématiques', 'Nom de l’école : Al Amal', 'Professeur : M. Alaoui',
      'الاسم : ……………', 'الإسم الكامل:....', 'مدرسة عين السبع', 'الامتحان الموحد المحلي على صعيد المؤسسة', 'في مادة النشاط العلمي', '2026 - 2027', 'عناصر الإجابة وسلم التنقيط',
    ]) expect([line, isHeaderLine(line)]).toEqual([line, true]);
  });

  it('is the exam’s when it asks, tells or may', () => {
    const asks = [
      'Souligne le nom : le chat dort.', 'Souligner le nom : le chat dort', 'Trie les noms : chat, courir', 'Encercle le nom : chat', 'Classe les mots : chat, lion', 'Classe : les mots suivants', 'Note les résultats : ……',
      'Recopie ton nom : ……', 'À l’école, Nadia joue avec Karim.', 'Comment s’appelle ton école ?', '1) Nom : ……', 'Le nom : ……',
      'استخرج الاسم : ذهب أحمد إلى المدرسة.', 'أَكْمِلِ الاسم : ......', 'ضع خطا تحت الاسم : ......', 'حددي الاسم : ......',
    ];
    for (const line of asks) expect([line, asksPupils(line)]).toEqual([line, true]);
    // A name already there, or a word of a lesson: no one says, so it stays.
    for (const line of [...asks, 'Nom : chat, table', 'Nom : …… Verbe : ……', 'الاسم : ذهب أحمد', 'École, maison, jardin']) expect([line, isHeaderLine(line)]).toEqual([line, false]);
  });
});

describe('a Word file opened', () => {
  it('never takes an instruction for a field, wherever it stands', () => {
    for (const line of ['Souligne le nom : le chat dort.', 'استخرج الاسم : ذهب أحمد إلى المدرسة.', 'Classe : les mots suivants.']) {
      for (const top of [[], [text('École Al Amal', 'Nom : ……  Classe : CE6')], HEADER.slice(0, 1)]) {
        const { paper } = open(blank(), word([...top, text(line, '2) Écris.')]));
        expect(written(paper)).toStartWith(line);
        expect(wordHeaderLines(paper).join(' ')).not.toContain(line);
        // Nor when the teacher asks for the school's header again.
        expect(written(withSchoolHeader(withOriginalHeader(paper, ids()) ?? paper, ids()))).toContain(line);
      }
      // Inside the header’s table, or in Word’s own page header: the header goes, what it asks stays, and is asked once.
      for (const file of [word([table(['Nom : ……', line]), ...BODY]), word(BODY, { heading: { items: [text('Nom : ……  Classe : ……', line)], notes: [] } })]) {
        const { paper } = open(blank(), file);
        expect(written(paper)).toStartWith(`${line}\nExercice 1`);
        expect(written(paper)).not.toContain('Nom :');
        const back = withOriginalHeader(paper, ids())!;
        expect(written(back).split(line)).toHaveLength(2);
        expect(written(withSchoolHeader(back, ids()))).toBe(written(paper));
      }
    }
  });

  it('keeps a lesson’s table that only looks like a header’s', () => {
    const { paper, header } = open(blank(), word([table(['Nom :', 'Verbe :', 'Classe :'], ['', '', '']), ...BODY]));
    expect([written(paper).startsWith('Nom :'), header, paper.wordHeader]).toEqual([true, 'school', undefined]);
  });

  it('takes the school’s name with the fields under it, and the exam’s between them', () => {
    for (const top of [['École Al Amal', 'Nom : ………………\tClasse : CE6'], ['École Al Amal', '', 'Contrôle n° 2 de mathématiques', 'Nom : ……  Classe : CE6'], ['مدرسة الأمل', 'الاسم : ……  القسم : ……']]) {
      const { paper, header } = open(blank(), word([text(...top, 'Exercice 1 : Calcule 3 × 4.')]));
      expect([header, written(paper)]).toEqual(['school', 'Exercice 1 : Calcule 3 × 4.']);
      expect(wordHeaderLines(paper)).toHaveLength(top.filter(Boolean).length);
      expect(written(withOriginalHeader(paper, ids())!)).toStartWith(top[0]);
    }
  });

  it('leaves no word of the work before, hidden or not', () => {
    const before: ExamPaper = { ...open(blank(), word([text('Mon travail.')])).paper, text: { none: false, title: 'Le loup', body: 'Ce passage appartient au travail précédent.', source: 'Un auteur' } };
    for (const old of [before, { ...before, text: { ...before.text, none: true } }]) {
      const { paper } = open(old, word([...HEADER, ...BODY]));
      expect(paper.text).toEqual({ none: true, title: '', body: '' });
      expect(JSON.stringify(paper)).not.toMatch(/travail|Le loup|Un auteur/u);
    }
  });

  it('says once that it is a correction when its own header says it', () => {
    const count = (paper: ExamPaper) => written(paper).split('عناصر الإجابة وسلم التنقيط').length - 1;
    const top = table(['شعار', 'الامتحان الموحد المحلي\nعناصر الإجابة وسلم التنقيط', 'السنة الدراسية : 2026/2027'], ['الاسم : ……', '', 'القسم : ……']);
    for (const body of [BODY, [table(['5 + 3', '8 - 2']), ...BODY]]) {
      const { paper } = open(blank('ar'), word([top, ...body]));
      expect(count(paper)).toBe(1);
      const back = withOriginalHeader(paper, ids())!;
      expect(count(back)).toBe(1);
      expect(written(back)).toContain('Exercice 1');
      expect(count(withSchoolHeader(back, ids()))).toBe(1);
      // Changed by the teacher, it is theirs.
      const mine = { ...paper, freeBlocks: paper.freeBlocks!.map((block, at) => (at === 0 && block.kind === 'text' ? { ...block, runs: [] } : block)) };
      expect(count(withOriginalHeader(mine, ids())!)).toBe(2);
    }
  });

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

  it('leaves one header on the paper, the school’s, however little the file’s own is', () => {
    for (const top of [table(['Classe : CE2']), text('Contrôle de mathématiques', 'Nom : ……'), text('École Al Amal')]) {
      const { paper, header } = open(blank(), word([top, ...BODY]));
      expect([header, written(paper).startsWith('Exercice 1'), paper.header.showLetterhead !== false]).toEqual(['school', true, true]);
      const back = withOriginalHeader(paper, ids())!;
      expect([written(back).startsWith('Exercice 1'), back.header.showLetterhead]).toEqual([false, false]);
      expect(written(withSchoolHeader(back, ids()))).toBe(written(paper));
    }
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
