import type { ExamPaper, ExamPaperLanguage, FreeBlock } from '@sms/contracts';
import { createPart, createQuestion, emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import type { ExportPicture } from '@/features/Exams/paper/config/paperDocx';

/**
 * Two invented papers, French and Arabic, with everything free writing holds:
 * formatting, lists, points, a page break, a table with joined and shaded
 * cells, pictures, answer lines, equations and a page set up; and guided
 * questions whose answers belong to the key alone. `*-word.docx` beside this
 * file are their pupils' copies after a teacher changed, in Word, a
 * paragraph, a joined cell and an equation (see word.ps1).
 */

const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAACgAAAAUCAIAAABwJOjsAAAAMklEQVR42mP4tNEED9JvOIAHUaKXYdTiUYtHLR61mGyLaWc0fr2jFo9aPGrxqMVk6wUAkjYdrKQLtMwAAAAASUVORK5CYII='), (c) => c.charCodeAt(0));
export const PICTURE = 'data:image/png;base64,AAAA';
export const pictures = new Map<string, ExportPicture>([[PICTURE, { bytes: PNG, type: 'png', width: 40, height: 20 }]]);
/** Said nowhere but in the key. */
export const SECRET = { fr: 'réponse-secrète', ar: 'جواب-سري' } as const;

const gap = { partId: null, beforeQuestionId: null };
const WORDS = {
  fr: {
    subject: 'Mathématiques', lines: ['Exercice 1 : Les fractions', 'Lis puis calcule avec soin.', 'Calcule 3/4 + (x+1)/2 − x^2 en mots.', 'Première étape', 'Deuxième étape', 'Un mot rouge, un mot surligné, un mot en Arial.', 'Dernière ligne.'],
    red: 'rouge', marked: 'surligné', arial: 'Arial', table: [['Opérations posées', '', 'Résultat'], ['12 + 5', '30 − 7', ''], ['8 × 3', '', 'juste']],
    after: ['Écris une phrase sur l’école.', 'La page suivante commence ici.'], header: 'Contrôle continu', footer: 'Bon travail', prompt: 'Combien font deux et trois ?', question: 'Choisis la bonne réponse.', choices: ['quatre', 'cinq'],
  },
  ar: {
    subject: 'الرياضيات', lines: ['التمرين الأول : الكسور', 'اقرأ ثم احسب بعناية.', 'احسب 3/4 + (x+1)/2 − x^2 في دفترك.', 'المرحلة الأولى', 'المرحلة الثانية', 'كلمة حمراء وكلمة مظللة وكلمة بخط آخر.', 'السطر الأخير.'],
    red: 'حمراء', marked: 'مظللة', arial: 'آخر', table: [['عمليات عمودية', '', 'النتيجة'], ['12 + 5', '30 − 7', ''], ['8 × 3', '', 'صحيح']],
    after: ['اكتب جملة عن المدرسة.', 'تبدأ الصفحة الموالية هنا.'], header: 'المراقبة المستمرة', footer: 'بالتوفيق', prompt: 'ما مجموع اثنين وثلاثة؟', question: 'اختر الجواب الصحيح.', choices: ['أربعة', 'خمسة'],
  },
} as const;

export function wordPaper(language: 'fr' | 'ar'): ExamPaper {
  const say = WORDS[language];
  const value = say.lines.join('\n');
  const run = (word: string, style: object) => ({ start: value.indexOf(word), end: value.indexOf(word) + word.length, ...style });
  const freeBlocks: FreeBlock[] = [
    {
      id: 'text', kind: 'text', ...gap, paragraphs: [...say.lines],
      runs: [
        { start: 0, end: say.lines[0].indexOf(' :'), bold: true, underline: true },
        run(say.red, { color: 'c00000', bold: true }), run(say.marked, { highlight: 'yellow', italic: true }), run(say.arial, { font: 'arial', pt: 16 }),
      ],
      layout: [
        { index: 0, title: true, align: 'center' }, { index: 1, points: 2, after: 6 }, { index: 2, indent: 1 },
        { index: 3, list: 'number' }, { index: 4, list: 'number' }, { index: 6, spacing: 'airy', align: 'justify' },
      ],
    },
    {
      id: 'table', kind: 'table', ...gap, rows: say.table.map((row) => [...row]), align: ['left', 'center', 'center'], header: true, widths: [50, 30, 20], heights: [null, 12, null],
      merges: [{ row: 0, column: 0, rows: 1, columns: 2 }, { row: 2, column: 0, rows: 1, columns: 2 }], shading: [{ row: 0, column: 0, color: 'd9eaf7' }, { row: 1, column: 2, color: 'fff2cc' }],
    },
    { id: 'picture', kind: 'image', ...gap, src: PICTURE, width: 40, ratio: 2, align: 'center' },
    { id: 'after', kind: 'text', ...gap, paragraphs: [...say.after], layout: [{ index: 0, points: 1.5 }, { index: 1, pageBreak: true }] },
    { id: 'lines', kind: 'lines', ...gap, count: 3, ruling: 'dotted' },
  ];
  const paper = emptyPaper({
    header: {
      kind: 'local', subject: say.subject, level: 'CE2', duration: '1h', showPoints: true, totalPoints: 20, finalScale: 20,
      page: { orientation: 'landscape', margins: { top: 15, bottom: 15, left: 20, right: 12 }, header: say.header, footer: say.footer, numbers: 'total' },
    },
  });
  const mcq = createQuestion('mcq', { prompt: say.question, points: 2 });
  mcq.choices = say.choices.map((text, index) => ({ ...mcq.choices[index], id: `c${index}`, text }));
  mcq.correctChoiceId = 'c1';
  const open = createQuestion('short_answer', { prompt: say.prompt, points: 3, expected: SECRET[language], lines: 2 });
  return { ...paper, language: language as ExamPaperLanguage, freeBlocks, parts: [createPart('', 0, [mcq, open])] };
}
