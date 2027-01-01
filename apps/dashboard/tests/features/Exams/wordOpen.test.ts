import { describe, expect, it } from 'bun:test';
import type { ExamPaper } from '@sms/contracts';
import { clearedPaper, emptyPaper, isPaperBlank, paperIssues } from '@/features/Exams/paper/config/examPaperModel';
import { hasOwnHeader, openWord, withOriginalHeader, withSchoolHeader, wordHeaderLines, type WordFile } from '@/features/Exams/paper/config/wordOpen';
import { asksPupils, isHeaderLine } from '@/features/Exams/paper/config/headerLines';
import type { WordItem } from '@/features/Exams/paper/config/paperWordImport';
import { headingParts, openingHeader, wordHeaderOf } from '@/features/Exams/paper/config/wordHeader';
import { freeValue } from '@/features/Exams/paper/config/writingFormat';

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
  const cut = (...items: WordItem[]) => openingHeader([...items, ...BODY], 20)?.cut.flatMap((item) => (item.kind === 'text' ? item.fragment.paragraphs : item.kind === 'table' ? item.rows.flat() : [])).filter(Boolean) ?? null;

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
    expect(openingHeader([...HEADER, ...BODY], 20)!.items).toEqual(BODY);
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

describe('the exam in the header’s place', () => {
  const FIELDS = ['Nom : …………', 'Classe : CE6'];
  const question = 'Qui est le plus âgé ? Justifie ta réponse.';
  /** Opened, its header put back and taken away again: what the pupils read each time. */
  const seen = (...items: WordItem[]) => {
    const { paper } = open(blank(), word(items));
    const back = withOriginalHeader(paper, ids());
    const again = withSchoolHeader(back ?? paper, ids());
    expect(written(again)).toBe(written(paper));
    if (back) for (const item of items) for (const words of item.kind === 'text' ? item.fragment.paragraphs : item.kind === 'table' ? item.rows.flat() : []) expect(written(back)).toContain(words.replace('\uE000', gaps.equation));
    return written(paper).split('\n').filter(Boolean);
  };

  it('stays when its first questions are in the header’s table', () => {
    const sums = ['1) 20 + 5 = ……', '2) 7 × 4 = ……'];
    expect(seen(table(FIELDS, sums), text('3) Écris les deux résultats en lettres.'))).toEqual([...sums, '3) Écris les deux résultats en lettres.']);
    expect(seen(table(FIELDS, ['1) Calcule :', '245 + 17 = …………']), text('2) Décompose le résultat.'))).toEqual(['1) Calcule :', '245 + 17 = …………', '2) Décompose le résultat.']);
    expect(seen(table(FIELDS, ['Calcule', '12 : 4'], ['Pose', '3,5 × 2']), ...BODY).slice(0, 4)).toEqual(['Calcule', '12 : 4', 'Pose', '3,5 × 2']);
  });

  it('stays when it is a table with « Nom » over what it says', () => {
    for (const rows of [
      [['Nom', 'Âge'], ['Ali', '11'], ['Sara', '12']], [['Nom :', 'Âge :'], ['Ali', '11']], [['Nom', 'Classe', 'Note'], ['Ali', 'CE6', '12'], ['Sara', 'CE5', '14']],
      [['Nom', 'Ali'], ['Classe', 'CE6'], ['Âge', '11']], [['Classe', 'Élèves'], ['CE5', '24'], ['CE6', '27']], [['Nom', 'École'], ['Ali', 'École Al Amal']],
      [['Nom', 'Prénom'], ['', ''], ['', '']], [['الاسم', 'العمر'], ['علي', '11'], ['سارة', '12']], [['Date', 'Température'], ['12/05/2026', '21']], [['Classe', 'Maîtresse'], ['CE5', 'Mme Alaoui'], ['CE6', 'M. Idrissi']], [['Date', 'Classe'], ['12/05/2026', 'CE5'], ['13/05/2026', 'CE6']],
    ]) {
      expect(seen(table(...rows), text(question))).toEqual([...rows.flat().filter(Boolean), question]);
      // Under the school's name too: the header alone goes.
      expect(seen(text('École Al Amal', 'Nom : ……  Classe : ……'), table(...rows), text(question))).toEqual([...rows.flat().filter(Boolean), question]);
      // Nor does it go when the teacher asks for the school's header.
      const { paper } = open(blank(), word([table(...rows), text(question)]));
      expect(written(withSchoolHeader(paper, ids()))).toBe(written(paper));
    }
  });

  it('stays when a calculation or figures come right after the header', () => {
    for (const line of ['3 + 4 = ……', '245 + 17', '12 - 5', '7 × 8 = ……', '…… + …… = 10', '12 ; 15 ; 18', '12   15   18', '3/4', '٣ + ٤ = ……', '5 < 8', '2025', '1944 : ……………', '1944 : …… 1956 : ……', '18/11/1955 : ……………', '1912/1956', 'Année 1944 : ……', 'Mathématiques : 3 + 4 = ……', 'Note : 12 + 5 = ……', 'Classe : chat, lion, table', '\uE000']) {
      const shown = line === '\uE000' ? '[équation]' : line;
      expect([line, seen(text('École Al Amal', 'Nom : ……… Classe : CE6', 'Mathématiques', line, '2) Calcule 7 × 8.'))]).toEqual([line, [shown, '2) Calcule 7 × 8.']]);
      expect([line, seen(table(FIELDS), table([line, 'chat']), ...BODY).slice(0, 2)]).toEqual([line, [shown, 'chat']]);
    }
  });

  it('keeps whole a table no one can part', () => {
    for (const rows of [
      [FIELDS, ['Le chat', 'le chien']], [['Nom : ……', '1) Calcule :'], ['Classe : ……', '245 + 17 = ……']], [['Nom : ……', 'Souligne les verbes :', 'Il mange']], [['Nom : ……', '12'], ['Classe : ……', '15']],
    ]) expect(seen(table(...rows), ...BODY).slice(0, rows.flat().length)).toEqual(rows.flat());
    // Cells joined over the header and the exam.
    const joined = { ...table(['Nom : ……', 'Classe : ……'], ['', '12 + 5 = ……']), merges: [{ row: 0, column: 0, rows: 2, columns: 1 }] } as WordItem;
    expect(seen(joined, ...BODY).slice(0, 3)).toEqual(['Nom : ……', 'Classe : ……', '12 + 5 = ……']);
    // Pictures alone under the fields are to look at.
    const picture = { row: 1, column: 0, src: 'data:image/png;base64,AA==', width: 20, ratio: 1 };
    expect(openingHeader([{ ...table(FIELDS, ['', '']), pictures: [picture] } as WordItem, ...BODY], 20)).toBeNull();
  });

  it('keeps its rows as they were drawn when the header’s go', () => {
    const drawn = { ...table(FIELDS, ['1) 20 + 5 = ……', '2) 7 × 4 = ……'], ['3) 9 × 9 = ……', '']), header: true, widths: [60, 40], heights: [10, 20, 30],
      merges: [{ row: 2, column: 0, rows: 1, columns: 2 }], shading: [{ row: 0, column: 0, color: 'eeeeee' }, { row: 1, column: 1, color: 'ffff00' }],
      formats: [{ row: 1, column: 0, runs: [{ start: 0, end: 2, bold: true }] }], pictures: [{ row: 1, column: 1, src: 'data:image/png;base64,AA==', width: 20, ratio: 1 }] } as unknown as WordItem;
    const { items, cut } = openingHeader([drawn, ...BODY], 20)!;
    expect(items[0]).toMatchObject({ rows: [['1) 20 + 5 = ……', '2) 7 × 4 = ……'], ['3) 9 × 9 = ……', '']], header: false, widths: [60, 40], heights: [20, 30],
      merges: [{ row: 1, column: 0, rows: 1, columns: 2 }], shading: [{ row: 0, column: 1, color: 'ffff00' }], formats: [{ row: 0, column: 0 }], pictures: [{ row: 0, column: 1 }] });
    expect(cut).toHaveLength(1);
    expect(cut[0]).toMatchObject({ rows: [FIELDS], header: true, heights: [10], shading: [{ row: 0, column: 0, color: 'eeeeee' }] });
    expect(JSON.stringify(cut)).not.toContain('base64');
  });

  it('lets a whole header go all the same, its title in a cell of its own', () => {
    for (const rows of [
      [['Groupe scolaire Atlas', 'Les fractions', 'Année scolaire : 2026/2027'], ['Nom : ……', 'Classe : ……', 'Note : …… / 20']], [['مدة الإنجا ز :45 دقيقة', '', 'الاسم : ......']],
      [['Nom et prénom', 'Classe', 'Note'], ['', '', '']], [['Nom et prénom : ……\nClasse : ……', 'Note\n....... / 10']], [['المستوى الثالث\nالاسم : ......', 'الأنشطة الداعمة\nاللغة العربية\nالصرف والتحويل']],
      [['Contrôle n° 1 - 2026/2027', 'Durée : 1h30', 'Date : 12/05/2026'], FIELDS.concat('/ 20')],
      [['Nom', '……………'], ['Prénom', '……………'], ['Classe', 'CE2']], [['Nom et prénom :', ''], ['Classe :', 'CE2'], ['Date :', '12/05/2026']], [['École Al Amal', 'Contrôle n° 1'], ['Mme Alaoui', '2026/2027']],
      [['Nom et prénom', 'Classe', 'N°'], ['', '', '']], [['Évaluation de français'], ['Lecture et compréhension'], ['Nom : ……']],
    ]) expect(seen(table(...rows), ...BODY)[0]).toBe('Exercice 1 : Calcule');
  });
});

describe('what may be the exam’s', () => {
  const picture = (row: number, column: number) => ({ row, column, src: 'data:image/png;base64,AA==', width: 20, ratio: 1 });
  const pictured = (item: WordItem, ...places: [number, number][]) => ({ ...item, pictures: places.map(([row, column]) => picture(row, column)) }) as WordItem;
  const image = { kind: 'image', src: 'data:image/png;base64,AA==', width: 30, ratio: 1, align: 'center' } as WordItem;
  const pictures = (paper: ExamPaper) => (paper.freeBlocks ?? []).reduce((sum, block) => sum + (block.kind === 'image' ? 1 : block.kind === 'table' ? block.pictures?.length ?? 0 : 0), 0);
  const FIELDS = ['Nom : …………', 'Classe : CE6'];
  /** Opened, then from one header to the other: nothing of the exam's goes at any time. */
  const through = (items: WordItem[], check: (paper: ExamPaper) => void) => {
    const { paper } = open(blank(), word(items));
    const back = withOriginalHeader(paper, ids());
    for (const each of [paper, withSchoolHeader(paper, ids()), ...(back ? [withSchoolHeader(back, ids())] : [])]) check(each);
    return paper;
  };

  it('is a picture beside an instruction, or where no logo stands', () => {
    const question = text('Combien de triangles vois-tu ?');
    const paper = through([pictured(table(FIELDS, ['Observe la figure.', 'Note : …… / 20']), [1, 0]), question], (each) => {
      expect([pictures(each), written(each)]).toEqual([1, 'Observe la figure.\nCombien de triangles vois-tu ?']);
    });
    // The mark beside it is the header's: the school's prints its own.
    expect(wordHeaderLines(paper)).toEqual(['Nom : ………… Classe : CE6', 'Note : …… / 20']);
    for (const items of [
      [pictured(table(FIELDS, ['', 'Note : …… / 20']), [1, 0]), question], [pictured(table(FIELDS, ['', '']), [1, 1]), question], [pictured(table(FIELDS, ['Note : …… / 20', '']), [1, 1]), question], [text('Classe : CE6'), pictured(table(['Nom : ……', '']), [0, 1]), question],
      [text('École Al Amal', 'Nom : ……'), image, text('Géographie', 'Que montre la carte ?')], [table(FIELDS), image, text('Géographie', 'Que montre la carte ?')],
      [pictured(table([...FIELDS, ''], ['Observe la figure.', '', 'Note : …… / 20']), [0, 2]), question], [pictured(table(['', ''], ['École Al Amal', 'Observe la figure.']), [0, 0]), question],
      [image, table(['Nom : ……', 'Observe la figure.']), question],
      [table(FIELDS), pictured(table(['', '']), [0, 0]), text('Géographie', 'Que montre la carte ?')],
    ]) through(items, (each) => expect(pictures(each)).toBe(1));
    // A drawing or a chart of Word's is as much to look at.
    for (const gap of ['\uE001', '\uE002']) through([table(FIELDS, [`Observe :\n${gap}`, 'Note : …… / 20']), question], (each) => expect(written(each)).toContain(gap === '\uE001' ? '[graphique]' : '[dessin]'));
  });

  it('is no logo: the school’s goes with its header', () => {
    for (const items of [
      [pictured(table(['École Al Amal', '', 'Année scolaire : 2026/2027'], ['Nom : ……', '', 'Classe : ……']), [0, 1])], [pictured(table(['', ''], FIELDS), [0, 0])],
      // With « Nom » alone under it or beside it, as the school's own files have it.
      [image, table(FIELDS)], [pictured(table(['', ...FIELDS]), [0, 0])], [pictured(table(['', '']), [0, 1]), text('Nom : ……  Classe : ……')],
      [image, text('École Al Amal', 'Nom : ……')], [text('École Al Amal'), image, text('Nom : ……  Classe : ……')],
    ]) through([...items, ...BODY], (each) => expect([pictures(each), written(each).startsWith('Exercice 1')]).toEqual([0, true]));
  });

  it('is a year or a date to write about', () => {
    for (const [top, years, question] of [
      [['École Al Amal', 'Nom : ……… Classe : CE6', 'Histoire'], ['1944 : ………………', '1956 : ………………'], 'Quel événement correspond à chaque année ?'],
      [['الاسم : …… القسم : ……', 'التاريخ'], ['1944 : ……………', '1956 : ……………'], 'ما الحدث المرتبط بكل سنة ؟'],
      [['Nom : ……… Classe : CE6'], ['Année : 1944', 'Année : 1956'], 'Que s’est-il passé ?'],
    ] as const) {
      through([text(...top, ...years, question)], (each) => expect(written(each)).toBe([...years, question].join('\n')));
      through([table(...years.map((year) => [year])), text(question)], (each) => expect(written(each)).toBe([...years, question].join('\n')));
    }
    // A year under what the header says is the header's.
    through([table(['Contrôle n° 2\n2026', 'Nom : ……']), ...BODY], (each) => expect(written(each)).toStartWith('Exercice 1'));
  });

  it('is a field that comes again: several pupils, several classes', () => {
    const question = 'Qui est en CE5 ?';
    for (const rows of [
      [['Nom : Ali', 'Classe : CE6'], ['Nom : Sara', 'Classe : CE5']], [['Nom : Ali', 'Nom : Sara'], ['Classe : CE6', 'Classe : CE5']], [['Nom : Ali', 'Classe : ……'], ['Nom : Sara', 'Classe : ……']],
      [['Classe', 'CE5'], ['Classe', 'CE6']], [['الاسم : علي', 'القسم : الخامس'], ['الاسم : سارة', 'القسم : السادس']],
    ]) {
      through([table(...rows), text(question)], (each) => expect(written(each)).toBe([...rows.flat(), question].join('\n')));
      // Under the header, the header alone goes; in lines as in a table.
      through([text('École Al Amal', 'Nom : …… Classe : ……'), table(...rows), text(question)], (each) => expect(written(each)).toBe([...rows.flat(), question].join('\n')));
    }
    const lines = ['Nom : Ali  Classe : CE6', 'Nom : Sara  Classe : CE5'];
    for (const top of [['École Al Amal'], ['École Al Amal', 'Nom : ……  Classe : CE6'], []]) through([text(...top, ...lines, question)], (each) => expect(written(each)).toBe([...lines, question].join('\n')));
  });

  it('is found the same whichever header is asked for, or for a file put into a paper', () => {
    const lesson = ['Classe : chat, lion, table', 'Écris les animaux dans la première colonne et les objets dans la deuxième.'];
    const items = [text('École Al Amal', 'Nom : …… Classe : CE6', ...lesson)];
    through(items, (each) => {
      expect(written(each)).toBe(lesson.join('\n'));
      expect(hasOwnHeader(each)).toBe(false);
    });
    expect(wordHeaderOf(items, 20)!.items).toEqual([text(...lesson)]);
    // What is left at the top once a header is gone is not one more.
    const pupil = ['Nom : Ali  Classe : CE5', 'Dans quelle classe est Ali ?'];
    through([text('École Al Amal', 'Nom : ……  Classe : CE6', ...pupil)], (each) => expect(written(each)).toBe(pupil.join('\n')));
  });
});

describe('what an exam has in and under its header', () => {
  const picture = (row: number, column: number) => ({ row, column, src: 'data:image/png;base64,AA==', width: 20, ratio: 1 });
  const image = { kind: 'image', src: 'data:image/png;base64,AA==', width: 30, ratio: 1, align: 'center' } as WordItem;
  const FIELDS = ['Nom : …………', 'Classe : CE6'];
  const question = text('Combien de triangles vois-tu ?');
  const pictures = (items: readonly { kind: string; pictures?: readonly unknown[] }[]) => items.reduce((sum, item) => sum + (item.kind === 'image' ? 1 : item.pictures?.length ?? 0), 0);
  const top = (...lines: string[]) => written(open(blank(), word([text('École Al Amal', 'Nom : ……  Classe : CE6', ...lines), question])).paper).split('\n').slice(0, -1);

  it('stays when Word repeats the header over its pages, with its figure', () => {
    for (const items of [
      [{ ...table(FIELDS, ['Observe la figure.', 'Note : …… / 20']), pictures: [picture(1, 0)] } as WordItem],
      [table(FIELDS), text('Observe la figure.'), image],
      [text('École Al Amal', 'Nom : ……', 'Observe la figure.'), image],
      [text('Observe la figure.'), image],
    ]) {
      const { paper } = open(blank(), word([question], { heading: { items, notes: [] } }));
      expect([written(paper), pictures(paper.freeBlocks!)]).toEqual(['Observe la figure.\nCombien de triangles vois-tu ?', 1]);
      const back = withOriginalHeader(paper, ids()) ?? paper;
      expect([written(back).split('Observe la figure.').length, pictures(back.freeBlocks!)]).toEqual([2, 1]);
    }
    // A logo is the header's, and a page header that asks nothing goes whole.
    for (const items of [[image, text('École Al Amal')], [{ ...table(['École Al Amal', ''], FIELDS), pictures: [picture(0, 1)] } as WordItem], [text('Bon courage à tous')]]) {
      expect(headingParts(items, [], 20)).toEqual({ items: [], cut: items });
    }
  });

  it('keeps the dates it asks about, not the day it is written', () => {
    for (const line of ['Date : 11/01/1944', '11/01/1944', '1956', 'Année : 1912', 'Le 18 novembre 1955']) expect([line, top(line)]).toEqual([line, [line]]);
    for (const line of ['Date : 12/05/2026', 'Date : 12/05/26', 'Année scolaire : 2005/2006', 'السنة الدراسية : 2005/2006']) expect([line, top(line)]).toEqual([line, []]);
    // A school named after a day is a school.
    expect(openingHeader([text('Lycée 11 janvier 1944', 'Nom : ……  Classe : CE6'), question], 20)!.items).toEqual([question]);
  });

  it('keeps an exercise’s title, and knows the exam’s', () => {
    for (const line of ['Test de combustion', 'Contrôle de la température', 'Évaluation des risques', 'اختبار الاحتراق']) expect([line, top(line)]).toEqual([line, [line]]);
    for (const line of [
      'Test de mathématiques', 'Contrôle continu n° 2 du 1er semestre', 'Évaluation diagnostique', 'Examen normalisé provincial – Certificat d’études primaires', 'Examen normalisé local',
      'الامتحان الموحد الإقليمي لنيل شهادة الدروس الابتدائية', 'الامتحان الموحد الجهوي لنيل شهادة السلك الإعدادي', 'الامتحان الموحد المحلي على صعيد المؤسسة', 'المراقبة المستمرة رقم 2',
    ]) expect([line, top(line)]).toEqual([line, []]);
    // Its own words over the fields: the title of the exam.
    expect(openingHeader([text('Évaluation sur les volcans', 'Nom : ……  Classe : CE6'), question], 20)!.items).toEqual([question]);
  });

  it('keeps how an instruction looked', () => {
    const line = 'Observe la figure.';
    const bold = { start: 0, end: line.length, bold: true, underline: true, color: '932840' };
    const row = { ...table(FIELDS, [line, 'Note : …… / 20']), formats: [{ row: 1, column: 0, runs: [{ ...bold, pt: 11.5 }] }] } as unknown as WordItem;
    for (const file of [word([row, question]), word([question], { heading: { items: [row], notes: [] } })]) {
      const { paper } = open(blank(), file);
      const [first] = paper.freeBlocks!;
      const runs = first.kind === 'text' ? first.runs : first.kind === 'table' ? first.formats![0].runs : [];
      expect(runs).toMatchObject([bold]);
      // As it was there: asked once when its header comes back.
      expect(written(withOriginalHeader(paper, ids())!).split(line)).toHaveLength(2);
    }
  });

  it('says when it is marked out of another number than the exam', () => {
    const marks = (paper: ExamPaper) => paperIssues({ ...paper, header: { ...paper.header, totalPoints: 10 } }).filter((issue) => issue.kind === 'scale').map((issue) => issue.kind === 'scale' && [issue.written, issue.expected]);
    const file = (...rows: string[][]) => open(blank(), word([table(...rows), question]));
    for (const cells of [['Observe la figure.', 'Note : …… / 20'], ['Note', '…… / 20'], ['N° : ……', '…… / 20'], ['', 'Note\n…… / 20']]) {
      const { paper, scale } = file(FIELDS, cells);
      expect(scale).toBe(20);
      expect([cells, marks(paper)]).toEqual([cells, []]);
      expect([cells, marks(withOriginalHeader(paper, ids())!)]).toEqual([cells, [[20, 10]]]);
    }
    expect(file(FIELDS).scale).toBeNull();
    const own = (...lines: string[]) => marks(open(blank(), word([text(...lines)])).paper);
    expect(own('Calcule.', 'Note : …… / 20')).toEqual([[20, 10]]);
    // An exercise's own marks are not the exam's.
    expect(written(file(FIELDS, ['1) Calcule 3 × 4.', 'Note : …… / 4']).paper)).toContain('Note : …… / 4');
    // Nor is a part's, further down: an exam out of 20 with an Arabic part out of 10.
    const both = open(blank(), word([table(FIELDS, ['', 'Note : …… / 20']), question, table(['5 + 3']), text('تمرين'), table(['النقطة : …… / 10', ''])]));
    expect(both.scale).toBe(20);
    expect(paperIssues({ ...both.paper, header: { ...both.paper.header, totalPoints: 20 } }).filter((issue) => issue.kind === 'scale')).toEqual([]);
    for (const lines of [['Exercice 1', 'Note : …… / 4', 'Exercice 2', 'Note : …… / 6'], ['Exercice 1', 'Note : …… / 4'], ['Note : …… / 10'], ['Ali a la note 15/20.']]) expect([lines, own(...lines)]).toEqual([lines, []]);
  });
});

describe('what each mark is for', () => {
  const FIELDS = ['Nom : …………', 'Classe : CE6'];
  const out = (total: number, language: ExamPaper['language'] = 'fr') => { const paper = blank(language); return { ...paper, header: { ...paper.header, totalPoints: total } }; };
  const told = (paper: ExamPaper) => paperIssues(paper).flatMap((issue) => (issue.kind === 'scale' ? [issue.added ? `+${issue.written}` : String(issue.written)] : []));
  /** Opened, its header put back, and the school's again: each time nothing is lost and the marks stand where they did. */
  const through = (total: number, items: WordItem[]) => {
    const { paper, scale } = open(out(total), word(items));
    const back = withOriginalHeader(paper, ids());
    if (back) expect(written(withSchoolHeader(back, ids()))).toBe(written(paper));
    return { paper, scale, warned: told(paper), back };
  };
  const marks = (paper: ExamPaper) => written(paper).split('\n').filter((line) => /\/ ?[\d٠-٩]/u.test(line));

  it('is its exercise’s where they add up to the exam', () => {
    const two = [table(FIELDS, ['Exercice 1. Calcule 7 + 5.', 'Note : …… / 10'], ['Exercice 2. Calcule 13 + 5.', 'Note : …… / 10']), text('Justifie tes réponses.')];
    const four = [table(FIELDS, ['1) Complète.', 'Note : …… / 4']), text('Le Maroc se situe en …… .', '2) Écris une phrase sur le Maroc.', 'Note : …… / 16')];
    const equal = [text('Exercice 1', 'Note : …… / 10', 'Calcule 10 + 2.', 'Exercice 2', 'Note : …… / 10', 'Écris la réponse en lettres.')];
    const under = [text('Nom : ……  Classe : CE6', 'Note : …… / 10', 'Exercice 1 : Calcule.', 'Note : …… / 10', 'Exercice 2 : Écris.')];
    const named = [table(FIELDS, ['Exercice 1', 'Note : …… / 10'], ['Calcule 3 + 4.', ''], ['Exercice 2', 'Note : …… / 10'], ['Écris.', ''])];
    const halves = [table(FIELDS, ['1) Calcule 3 + 4.', 'Note : …… / 7,5'], ['2) Écris.', 'Note : …… / 12,5'])];
    const plain = [table(FIELDS, ['Lis attentivement.', ''], ['1) Complète.', '…… / 4'], ['2) Écris.', '…… / 16'])];
    for (const [name, items] of Object.entries({ two, four, equal, under, named, halves, plain })) {
      const right = through(20, items), other = through(10, items);
      expect([name, marks(right.paper).length, right.scale, right.warned]).toEqual([name, 2, 20, []]);
      // On an exam out of 10 both stay too, and it is their sum that is told.
      expect([name, marks(other.paper).length, other.scale, other.warned]).toEqual([name, 2, 20, ['+20']]);
      expect([name, written(right.paper).includes('Nom :')]).toEqual([name, false]);
    }
  });

  it('is the exam’s where it stands alone, or the others make it up', () => {
    const QUESTION = '1) Calcule 3 × 4.';
    for (const row of [[QUESTION, 'Note : …… / 20'], [QUESTION, 'Note\n…… / 20'], [QUESTION, 'Note\n……\n20'], [QUESTION, 'Note sur 20'], [QUESTION, 'النقطة : …… / ٢٠'], [QUESTION, 'النقطة : ۲۰ / ……'], [QUESTION, 'Note :', '…… / 20'], [QUESTION, 'Note : …… / 20', 'النقطة : …… / ٢٠']]) {
      const top = row.length > 2 ? [...FIELDS, ''] : FIELDS;
      for (const items of [[table(top, row), text('2) Écris.')], [table(top), table(row), text('2) Écris.')], [table(top, row)]]) {
        for (const total of [10, 20]) {
          const { paper, scale, warned, back } = through(total, items);
          expect([row, written(paper).split('\n')[0], marks(paper), scale, warned]).toEqual([row, QUESTION, [], 20, []]);
          // Back with Word's header, it is beside its question again.
          expect(back!.freeBlocks!.find((block) => block.kind === 'table' && block.rows[0][0] === QUESTION)).toMatchObject({ rows: [row] });
          expect(told(back!)).toEqual(total === 20 ? [] : ['20']);
        }
      }
    }
    const whole = through(10, [table(FIELDS, [QUESTION, 'Note : …… / 20']), text('Exercice 1', 'Note : …… / 8', 'Lis.', 'Exercice 2', 'Note : …… / 12', 'Écris.')]);
    expect([whole.scale, marks(whole.paper)]).toEqual([20, ['Note : …… / 8', 'Note : …… / 12']]);
    // « Note » over the « …… / 20 » of the next row.
    const over = through(10, [table(FIELDS, [QUESTION, 'Note'], ['2) Calcule 5 × 4.', '…… / 20'])]);
    expect([over.scale, marks(over.paper)]).toEqual([20, []]);
    expect(over.back!.freeBlocks!.at(-1)).toMatchObject({ rows: [[QUESTION, 'Note'], ['2) Calcule 5 × 4.', '…… / 20']] });
  });

  it('stays where it may be either, and a fraction is no mark', () => {
    const lone = through(20, [table(FIELDS, ['1) Calcule 3 + 4.', 'Note : …… / 10']), text('2) Écris.')]);
    expect([marks(lone.paper).length, lone.scale, lone.warned]).toEqual([1, 10, ['10']]);
    const fraction = through(20, [table(FIELDS, ['Complète la fraction 1/2 =', '…… / 10']), text('2) Écris.')]);
    expect([written(fraction.paper), fraction.scale, fraction.warned]).toEqual(['Complète la fraction 1/2 =\n…… / 10\n2) Écris.', null, []]);
    // Two papers in one file, each with its header: the first says what the exam is out of; a page further down has its own.
    const pair = through(20, [table([...FIELDS, 'Note : …… / 10']), text('1) Écris.'), table(['الاسم : ……', 'القسم : ……', 'النقطة : …… / 10']), text('اكتب.')]);
    expect([pair.scale, pair.warned]).toEqual([10, []]);
  });

  it('stays beside a question where it may be room for the answer', () => {
    const under = (row: string[], total = 10, more = text('2) Justifie ta réponse.')) => through(total, [table(FIELDS, row), more]);
    for (const ask of ['1) Écris un demi en vingtièmes.', 'Écris trois quarts en vingtièmes.', 'Donne le dénominateur.', '١) اكتب نصفًا على شكل كسر مقامه عشرون.', 'Écris 1/2 autrement : fraction'] ) {
      for (const room of ['…… / 20', '…… / ٢٠']) for (const total of [10, 20]) {
        const { paper, scale, warned, back } = under([ask, room], total);
        expect([ask, paper.freeBlocks![0], scale, warned]).toEqual([ask, expect.objectContaining({ rows: [[ask, room]] }), null, []]);
        expect([ask, told(back!)]).toEqual([ask, []]);
      }
    }
    // Under its question, and one about a mark.
    const over = through(10, [table(FIELDS, ['Écris un demi en vingtièmes.', ''], ['…… / 20', '']), text('2) Écris.')]);
    expect([marks(over.paper), over.warned]).toEqual([['…… / 20'], []]);
    expect(marks(under(['1) Ali a 15 bonnes réponses. Quelle est sa note ?', 'Note : …… / 20']).paper)).toEqual(['Note : …… / 20']);
    // Nothing says which: it stays, and the other number is told.
    for (const total of [10, 20]) { const { paper, scale, warned } = under(['1) Calcule 3 × 4.', '…… / 20'], total); expect([marks(paper), scale, warned]).toEqual([['…… / 20'], 20, total === 20 ? [] : ['20']]); }
    // An empty cell, or dots, beside a question go with it.
    for (const [ask, room] of [['1) Écris la capitale du Maroc.', ''], ['Écris la capitale du Maroc.', '…………']]) {
      expect(under([ask, room]).paper.freeBlocks![0]).toMatchObject({ rows: [[ask, room]] });
      expect(through(10, [table(FIELDS, [ask, room])]).paper.freeBlocks![0]).toMatchObject({ rows: [[ask, room]] });
    }
  });

  it('counts with those numbered as it is, not under them', () => {
    const ask = ['Calcule 2 + 6.', 'Calcule 3 + 6.', 'Calcule 4 + 6.'];
    const names: ((index: number) => string)[] = [(index) => `Exercice ${index}. `, (index) => `${index}) `, (index) => `Activité ${index} : `, (index) => `تمرين ${index} : `, (index) => `Partie ${index} : `, (index) => `${'ABC'[index - 1]}) `];
    const sheets: ((rows: string[][]) => WordItem[])[] = [
      (rows) => [table(FIELDS, ...rows), text('Justifie tes réponses.')],
      (rows) => [table(FIELDS), table(...rows), text('Justifie tes réponses.')],
      (rows) => [table(FIELDS), text(...rows.flat())],
      (rows) => [table(FIELDS), text(...rows.map(([words, mark]) => `${words}   ${mark}`))],
    ];
    for (const name of names) for (const sheet of sheets) for (const values of [[20, 10, 10], [10, 5, 5], [8, 8], [10, 4, 6], [20, 5]]) for (const total of [10, 20]) {
      const rows = values.map((value, index) => [name(index + 1) + ask[index], `Note : …… / ${value}`]);
      const sum = values.reduce((all, value) => all + value, 0);
      const { paper, scale, warned } = through(total, sheet(rows));
      const own = sum < total ? null : sum;
      expect([rows, marks(paper).length, scale, warned]).toEqual([rows, values.length, own, sum > total ? [`+${sum}`] : []]);
    }
    // Side by side, each under its own name.
    const beside = through(10, [table(FIELDS), table(['Exercice 1', 'Exercice 2'], ['Note : …… / 10', 'Note : …… / 10']), text('Écris.')]);
    expect([beside.scale, beside.warned]).toEqual([20, ['+20']]);
  });

  it('is in its exercise where it is numbered under it', () => {
    const rows = [['Exercice 1. Calcule.', 'Note : …… / 10'], ['a) 3 + 4', 'Note : …… / 4'], ['b) 3 + 5', 'Note : …… / 6'], ['Exercice 2. Écris.', 'Note : …… / 10'], ['a) Le nom.', 'Note : …… / 5'], ['b) Le verbe.', 'Note : …… / 5']];
    expect([20, 10].map((total) => { const { paper, scale, warned } = through(total, [table(FIELDS, ...rows)]); return [marks(paper).length, scale, warned]; })).toEqual([[6, 20, []], [6, 20, ['+20']]]);
    const parts = [['Partie I : Lecture', 'Note : …… / 12'], ['Exercice 1. Lis.', 'Note : …… / 4'], ['Exercice 2. Écris.', 'Note : …… / 8'], ['Partie II : Langue', 'Note : …… / 8'], ['Exercice 3. Souligne.', 'Note : …… / 8']];
    expect([20, 10].map((total) => { const { paper, scale, warned } = through(total, [table(FIELDS, ...parts)]); return [marks(paper).length, scale, warned]; })).toEqual([[5, 20, []], [5, 20, ['+20']]]);
    // Exercise 1 has its own beside the exam's.
    const whole = through(10, [table(FIELDS, ['Exercice 1 (8 pts) : Calcule.', 'Note : …… / 20'], ['Exercice 2 (12 pts) : Écris.', ''])]);
    expect([whole.scale, marks(whole.paper)]).toEqual([20, []]);
    // It has none, and the others say nothing of it: the mark may be its own, and stays.
    for (const others of [['Exercice 2 (10 pts) : Écris.', 'Exercice 3 (10 pts) : Lis.'], ['Exercice 2 (5 pts) : Écris.']]) {
      const own = through(10, [table(FIELDS, ['Exercice 1. Calcule.', 'Note : …… / 20'], ...others.map((words) => [words, '']))]);
      expect([marks(own.paper), own.scale, own.warned]).toEqual([['Note : …… / 20'], 20, ['20']]);
    }
  });

  it('is read at once on a long paper', () => {
    // 80 exercises out of 7, each with seven questions out of 1: 640 marks.
    const rows = Array.from({ length: 640 }, (_, index) => (index % 8 ? [`${'abcdefg'[index % 8 - 1]}) Calcule.`, 'Note : …… / 1'] : [`Exercice ${index / 8 + 1}. Calcule.`, 'Note : …… / 7']));
    for (const blocks of [[{ ...table(...rows), id: 't' }], [{ kind: 'text', id: 't', paragraphs: rows.flat() }], rows.map((cells, index) => ({ kind: 'text', id: `t${index}`, paragraphs: cells }))]) {
      const paper = { ...out(20), freeBlocks: blocks.map((block) => ({ ...block, partId: null, beforeQuestionId: null })) } as unknown as ExamPaper;
      const began = performance.now();
      const [issue] = told(paper);
      expect(issue).toBe('+560');
      expect(performance.now() - began).toBeLessThan(150);
    }
  });

  it('goes back to the very table and cell it came from', () => {
    const MARK = 'Note : …… / 20';
    const grid = [['1) Écris la capitale du Maroc.', ''], ['2) Écris la capitale de la France.', '']];
    for (const items of [
      [table(FIELDS, ['', MARK]), text(''), table(...grid), text('Écris une réponse par case.')],
      [table(FIELDS, ['', MARK]), table(...grid)],
      [table(FIELDS, ['', MARK], ...grid)],
      [table([...FIELDS, MARK]), table(...grid)],
      [table(FIELDS), table(['', MARK]), table(...grid)],
    ]) {
      const { paper, back } = through(10, items);
      expect(marks(paper)).toEqual([]);
      const tables = back!.freeBlocks!.filter((block) => block.kind === 'table');
      expect(tables.at(-1)).toMatchObject({ rows: grid });
      expect(written(back!).split(MARK)).toHaveLength(2);
    }
    // Its table taken away or written anew since: it is in the header, as it was there.
    const { paper } = through(10, [table(FIELDS, [grid[0][0], MARK], grid[1])]);
    const [own] = paper.freeBlocks!;
    expect(paper.wordHeader!.at(-1)!.id).toBe(own.id);
    const other = { ...paper, freeBlocks: [{ ...own, id: 'mine' }] } as ExamPaper;
    const apart = withOriginalHeader(other, ids())!.freeBlocks!;
    expect(apart.slice(-2)).toMatchObject([{ rows: [FIELDS, ['', MARK]] }, { rows: grid.map(([ask]) => [ask]) }]);
    expect(new Set(apart.map(({ id }) => id)).size).toBe(apart.length);
    // Another table put over it, or text: it is still its own that takes it.
    const moved = { ...paper, freeBlocks: [{ ...own, id: 'mine', rows: [[''], ['']] }, own] } as ExamPaper;
    expect(withOriginalHeader(moved, ids())!.freeBlocks!.slice(-2)).toMatchObject([{ rows: [[''], ['']] }, { rows: [[grid[0][0], MARK], grid[1]] }]);
  });

  it('is a part’s own in the writing over its questions', () => {
    const paper = out(20);
    const block = (partId: string | null) => ({ kind: 'text' as const, id: 'box', partId, beforeQuestionId: null, paragraphs: ['Note : …… / 10'] });
    const parts = [{ id: 'one', title: '', planned: 0, questions: [] }, { id: 'two', title: '', planned: 0, questions: [] }];
    expect(told({ ...paper, parts, freeBlocks: [block('two')] })).toEqual([]);
    expect(told({ ...paper, parts, freeBlocks: [block(null)] })).toEqual(['10']);
  });

  it('comes back in its cell only where the teacher left it room', () => {
    const { paper } = through(10, [table(FIELDS, ['1) Calcule 3 × 4.', 'Note : …… / 20'], ['2) Calcule 5 × 4.', 'Aide : 10 + 10'])]);
    const typed: ExamPaper = { ...paper, freeBlocks: paper.freeBlocks!.map((block) => (block.kind === 'table' ? { ...block, rows: block.rows.with(0, ['1) Calcule 3 × 4.', 'Mon aide']) } : block)) };
    const back = written(withOriginalHeader(typed, ids())!);
    for (const words of ['Mon aide', 'Note : …… / 20', 'Nom : …………', 'Aide : 10 + 10']) expect(back.split(words)).toHaveLength(2);
  });
});

describe('the original header over what the teacher changed', () => {
  const ask = 'Réponds sur la feuille.';
  const question = 'Exercice 1. Quelle est la capitale du Maroc ?';
  const edited = (paper: ExamPaper, ...paragraphs: string[]): ExamPaper => ({ ...paper, freeBlocks: paper.freeBlocks!.map((block, index) => (index || block.kind !== 'text' ? block : { id: block.id, kind: 'text', partId: null, beforeQuestionId: null, paragraphs })) });
  const files = [
    word([table(['Nom : …………', 'Classe : CE6'], [ask, 'Note : …… / 20']), text(question)]),
    word([table(['Nom : …………', `Classe : CE6\n${ask}`]), text(question)]),
    word([text(question)], { heading: { items: [table(['Nom : …………', 'Classe : CE6'], [ask, ''])], notes: [] } }),
    word([text(question)], { heading: { items: [text('École Al Amal', ask, 'Nom : ……')], notes: [] } }),
  ];

  it('asks once, as the teacher left it: changed, moved or taken away', () => {
    for (const file of files) {
      const { paper } = open(blank(), file);
      expect(written(paper)).toBe(`${ask}\n${question}`);
      for (const lines of [['Écris dans le cahier.', question], [question], [question, ask], ['Bonne chance à tous.', ask, question]]) {
        const mine = edited(paper, ...lines);
        const back = withOriginalHeader(mine, ids())!;
        expect(written(back)).toEndWith(lines.join('\n'));
        expect(written(back).split(ask)).toHaveLength(lines.includes(ask) ? 2 : 1);
        expect(written(back)).toContain('Nom : ……');
        expect(written(withSchoolHeader(back, ids()))).toBe(written(mine));
      }
      // Only put in bold, it is the teacher's all the same.
      const bold: ExamPaper = { ...paper, freeBlocks: paper.freeBlocks!.map((block, index) => (index || block.kind !== 'text' ? block : { ...block, runs: [{ start: 0, end: ask.length, bold: true }] })) };
      const shown = withOriginalHeader(bold, ids())!;
      expect(written(shown).split(ask)).toHaveLength(2);
      expect(shown.freeBlocks!.some((block) => block.kind === 'text' && block.runs?.some((run) => run.bold && freeValue(block).slice(run.start, run.end) === ask))).toBe(true);
      // Untouched, the header is as it was in Word.
      expect(written(withOriginalHeader(paper, ids())!).split(ask)).toHaveLength(2);
      expect(written(withOriginalHeader(paper, ids())!)).toEndWith(`\n${question}`);
    }
  });

  it('keeps the rest of it as it was, and no empty row', () => {
    const { paper } = open(blank(), files[2]);
    expect(withOriginalHeader(edited(paper, question), ids())!.freeBlocks![0]).toMatchObject({ kind: 'table', rows: [['Nom : …………', 'Classe : CE6']] });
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
