import { describe, expect, it } from 'bun:test';
import { strToU8, zipSync } from 'fflate';
import { headingLabel, headingOf, placeOf, readHeading, teachersOf } from '@/features/Exams/import/paperHeading';
import { paperTopText, pdfLines } from '@/features/Exams/import/paperHeadingText';

const subjects = [
  { id: 'maths', name: 'Mathématiques', subSubjects: [{ name: 'Nombres et calcul' }, { name: 'Mesure' }] },
  { id: 'science', name: 'Activité scientifique', nameAr: 'النشاط العلمي', subSubjects: [{ name: 'Sciences' }] },
  { id: 'svt', name: 'Sciences de la vie et de la Terre' },
  { id: 'arabic', name: 'العربية', nameAr: 'اللغة العربية', subSubjects: [{ name: 'التعبير الكتابي' }, { name: 'الإملاء' }] },
  { id: 'french', name: 'Français', subSubjects: [{ name: 'Lecture' }] },
  { id: 'islamic', name: 'Éducation islamique', nameAr: 'التربية الإسلامية' },
  { id: 'sport', name: 'Éducation physique et sportive' },
  { id: 'physics', name: 'Physique-chimie', subSubjects: [{ name: 'Physique' }] },
];
const classes = ['CP', 'CE1', 'CE2', 'CM1', 'CM2', 'CE6', '1AC', '2AC', '3AC'].map((name) => ({ id: `c-${name}`, name }));
const read = (text: string) => readHeading(text, { classes, subjects });
const named = (text: string) => read(text).subjects.map(({ direct }) => direct.join());

describe('the level a paper is of', () => {
  it.each([
    ['Niveau : CE2 Année scolaire :2026/2027', ['CE2']],
    ['ÉVALUATION DE SVT - 6ème Unité : 2', ['CE6']],
    ['Calendrier 1APG • Contrôle 2 • Année scolaire : 2026-2027', ['CP']],
    ['Contrôle n°1 — 3 AC', ['3AC']],
    ['2ème année du collège', ['2AC']],
    ['Cinquième année primaire', ['CM2']],
    ['Classe : 3ème', ['CE2', '3AC']],
    ['المستوى الأول ابتدائي2024/2023', ['CP']],
    ['المستوى: السادس', ['CE6']],
    ['المستوى الثالث المراقبة 2 للأسدس الأول', ['CE2', '3AC']],
    ['السنة الثالثة إعدادي', ['3AC']],
    ['الثانية إعدادي', ['2AC']],
    ['Niveau : CE6 المراقبة المستمرة رقم 2 الدورة الأولى', ['CE6']],
  ])('%s', (text, levels) => { expect(read(text).levels).toEqual(levels); });

  it.each([
    '3ème trimestre', 'Contrôle 2 du 1er semestre', 'الدورة الأولى - الأسدس الثاني', 'المراقبة المستمرة الثانية', '3ème unité', 'CE2 et CM1', 'Nom : …… Prénom : ……',
  ])('is not said by « %s »', (text) => { expect(read(text).levels).toEqual([]); });
});

describe('the subject a paper is of', () => {
  it.each([
    ['Contrôle continu (1) Mathématiques', ['maths']],
    ['Évaluation de SVT – CM2', ['svt']],
    ['المراقبة المستمرة رقم 2مادة : التربية الإسلامية', ['islamic']],
    ['اللغة العربية الإملاء', ['arabic']],
    ['مادة : التعبير الكتابي', ['arabic']],
    ['Éducation physique et sportive', ['sport']],
    ['Niveau : CE6\nNombres et calcul :', ['maths']],
    // As a PDF gives it back: « لا » reversed.
    ['مادة التربية االسالمية', ['islamic']],
  ])('%s', (text, ids) => { expect(named(text)).toEqual(ids); });

  it('is not read past the first exercise', () => {
    expect(headingOf('Évaluation\nNom :\n1) Lecture\nFrançais')).toBe('evaluation\nnom :');
    expect(named('Évaluation CE2\nExercice 1 : le cours de français')).toEqual([]);
  });
});

it('the marks are the paper\'s total, never a year, a day or a pupil\'s mark', () => {
  expect(read('Note : ……… / 20').marks).toBe(20);
  expect(read('النقطة:\n/10').marks).toBe(10);
  for (const text of ['2026/2027', 'بتاريخ: ...../.... /20......', 'Le 05/10/2026', 'Note : 15/20', 'Note : …/20 puis …/10']) expect(read(text).marks).toBeNull();
});

describe('the class and the subject among those taught', () => {
  const teaching = [
    { classId: 'c-CE2', sectionIds: ['a', 'b'], subjectIds: ['arabic', 'science'] },
    { classId: 'c-CM2', sectionIds: ['c'], subjectIds: ['science'] },
  ];
  const place = (text: string, extra = {}) => placeOf(read(text), { classes, teaching, ...extra });

  it('settle a level said without its cycle, and a subject called as in collège', () => {
    expect(place('المستوى الثالث - العربية')).toMatchObject({ classId: 'c-CE2', subjectId: 'arabic', otherLevels: [] });
    expect(place('Évaluation de SVT – CM2')).toMatchObject({ classId: 'c-CM2', subjectId: 'science' });
  });

  it('are asked where the paper leaves a choice', () => {
    expect(place('Activité scientifique')).toMatchObject({ classId: undefined, subjectId: 'science', classIds: ['c-CE2', 'c-CM2'] });
    expect(place('CE2')).toMatchObject({ classId: 'c-CE2', subjectId: undefined, subjectIds: ['arabic', 'science'] });
  });

  it('are never replaced by another: a subject not taught there, a class not the folder\'s', () => {
    expect(place('Français CM2')).toMatchObject({ classId: 'c-CM2', subjectId: undefined });
    expect(place('العربية CM1', { folder: 'c-CE2' })).toMatchObject({ classId: 'c-CE2', otherLevels: ['CM1'] });
    expect(place('العربية CM1').otherLevels).toEqual(['CM1']);
    expect(place('العربية', { folder: 'c-CE2' }).otherLevels).toEqual([]);
  });

  it('give the teacher all their sections there', () => {
    const teachers = [{ id: 'sara', name: 'Sara', assignments: teaching }, { id: 'omar', assignments: [] }];
    expect(teachersOf(teachers, 'c-CE2', 'arabic')).toEqual([{ id: 'sara', name: 'Sara', sectionIds: ['a', 'b'] }]);
    expect(teachersOf(teachers, 'c-CM2', 'arabic')).toEqual([]);
  });

  it('are named to the teacher', () => { expect(headingLabel(read('Classe : 3ème - Mathématiques'), subjects)).toBe('CE2 / 3AC · Mathématiques'); });
});

describe('the words at the top of a file', () => {
  const paragraph = (text: string) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`;
  it('are a Word file\'s page header, then its own', async () => {
    const bytes = zipSync({
      'word/document.xml': strToU8(`<w:document><w:body>${paragraph('1) Complète')}</w:body></w:document>`),
      'word/header1.xml': strToU8(`<w:hdr>${paragraph('Mathématiques CE2')}</w:hdr>`),
    });
    expect(await paperTopText([new File([bytes as BlobPart], 'a.docx')])).toBe('Mathématiques CE2\n1) Complète');
  });

  it('are none for photos or a file that cannot be read', async () => {
    expect(await paperTopText([new File(['x'], 'a.png', { type: 'image/png' })])).toBe('');
    expect(await paperTopText([new File(['x'], 'a.docx')])).toBe('');
  });

  it('are a PDF\'s lines, an Arabic one from its right', () => {
    const word = (str: string, x: number, y: number, width: number) => ({ str, transform: [1, 0, 0, 1, x, y], width });
    expect(pdfLines([word('CE2', 60, 700, 20), word('Niveau', 10, 701, 40), word('الثالث', 10, 650, 30), word('المستوى', 50, 650, 40)])).toEqual(['Niveau CE2', 'المستوى الثالث']);
  });
});
