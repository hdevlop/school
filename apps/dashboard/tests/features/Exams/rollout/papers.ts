import { EXAM_QUESTION_TYPE_VALUES, type ExamPaper, type ExamPaperPiece, type ExamPaperQuestion, type ExamQuestionType } from '@sms/contracts';
import { PICTURE } from '../baseline/papers';

/**
 * The papers F10 of the continuous editing plan is checked on: one with every
 * piece the format gained, one with an answer of each kind. All invented.
 * Used by `rollout.test.ts` and `scripts/test-exam-rollout.mjs`, and by
 * `scripts/rehearse-exam-rollback.mjs` in an earlier build.
 */
const question = (id: string, type: ExamQuestionType, prompt: string, points: number, more: Partial<ExamPaperQuestion> = {}): ExamPaperQuestion => ({
  id, type, prompt, points, choices: [], correctChoiceId: null, answer: null, expected: '', lines: 2, sentences: [], pairs: [],
  table: { columns: [], rows: [] }, example: false, figure: { grid: true, columns: 32, rows: 10, axis: null, shapes: '' }, ...more,
});
const paper = (questions: ExamPaperQuestion[], more: Partial<ExamPaper> = {}): ExamPaper => ({
  version: 1, title: '', language: 'fr', text: { none: true, title: '', body: '' },
  header: { kind: 'local', subject: 'Mathématiques', component: '', level: 'CE2', session: '', duration: '1h', direction: '', school: 'École Test', totalPoints: 20, finalScale: 20, showPoints: true },
  freeBlocks: [{ id: 'libre', kind: 'text', partId: null, beforeQuestionId: null, paragraphs: ['Lis chaque consigne.'] }],
  parts: [{ id: 'p1', title: 'Partie une', planned: 0, questions }], ...more,
});

const typed = paper([question('a', 'short_answer', 'Cite deux planètes.', 2)]);
const PLAIN: ExamPaper = { ...typed, header: { ...typed.header, numberStyle: 'plain' } };

/** A small paper for each piece the format gained: a piece added later needs its own here. */
export const PIECES: Record<ExamPaperPiece, ExamPaper> = {
  pointsWritten: paper([question('a', 'short_answer', 'Cite deux animaux.', 2)], {
    freeBlocks: [{ id: 'libre', kind: 'text', partId: null, beforeQuestionId: null, paragraphs: ['Lis chaque consigne.', 'Calcule de tête (2 pts)'], layout: [{ index: 1, points: 2, pointsWritten: true }] }],
  }),
  pictureLine: paper([question('a', 'short_answer', 'Observe bien.\nCite deux fruits.', 2, { image: { src: PICTURE, width: 20 }, pictureLine: 0 })]),
  correctChoiceIds: paper([question('a', 'mcq', 'Coche les couleurs.', 2, { choices: [{ id: 'c1', text: 'rouge' }, { id: 'c2', text: 'table' }, { id: 'c3', text: 'bleu' }], correctChoiceIds: ['c1', 'c3'], lines: 0 })]),
  ungraded: paper([question('a', 'short_answer', 'Un exemple pour commencer.', 0, { ungraded: true })]),
  planned: paper([question('a', 'short_answer', 'Observe la figure.', 0, { planned: 3, lines: 0 }), question('b', 'short_answer', 'Nomme-la.', 3, { sub: true })]),
  scoreGroup: paper([], { parts: [{ ...paper([question('a', 'short_answer', 'Explique.', 2)]).parts[0], scoreGroup: 0 }] }),
  marked: paper([question('a', 'short_answer', 'Cite deux villes.', 2, { review: 'marked' })]),
  paragraphBox: paper([question('a', 'short_answer', 'Cite deux métiers.', 2)], {
    freeBlocks: [{ id: 'libre', kind: 'text', partId: null, beforeQuestionId: null, paragraphs: ['Domaine 1', 'Lis chaque consigne.'], layout: [{ index: 0, shading: 'dde7f3' }, { index: 1, lines: { top: { width: 0.5, color: 'a6a6a6', space: 4 } } }] }],
  }),
  linesBeside: paper([question('a', 'short_answer', 'Pourquoi pleut-il ?', 2, { linesBeside: true })]),
  titleBox: paper([], { parts: [{ ...paper([question('a', 'short_answer', 'Cite deux fleuves.', 2)]).parts[0], titleBox: { lines: { top: { width: 1, color: 'bfbfbf', space: 6 } } } }] }),
  quarterPoints: paper([question('a', 'short_answer', 'Cite deux mers.', 0.25)]),
  wordHeader: paper([question('a', 'short_answer', 'Cite deux lacs.', 1)], { wordHeader: [{ id: 'entete', kind: 'text', partId: null, beforeQuestionId: null, paragraphs: ['Groupe scolaire', 'Nom : ……'] }] }),
  plainLook: PLAIN,
};

/** All of them on one paper. */
const combined = paper(Object.entries(PIECES).flatMap(([piece, { parts }]) => parts.flatMap((part) => part.questions.map((each) => ({ ...each, id: `${piece}-${each.id}` })))),
  { freeBlocks: [...PIECES.pointsWritten.freeBlocks!, ...PIECES.paragraphBox.freeBlocks!.map((block) => ({ ...block, id: 'domaine' }))] });
export const NEWER = { ...combined, wordHeader: PIECES.wordHeader.wordHeader, header: PLAIN.header, parts: combined.parts.map((part) => ({ ...part, scoreGroup: 0, titleBox: PIECES.titleBox.parts[0].titleBox })) };

/** What only whoever corrects may read, for each kind of question; null where the answer is an order, a link or a tick, not words. */
const ANSWERS: Record<ExamQuestionType, Partial<ExamPaperQuestion> | null> = {
  short_answer: { expected: 'secret-court' },
  writing: { expected: 'secret-critere' },
  fill_blank: { prompt: 'Le chat ____ la souris.', expected: 'secret-trou' },
  table: { table: { columns: ['Mot', 'Pluriel'], rows: [['cheval', '{secret-tableau}']] } },
  transform: { pairs: [{ id: 't1', left: 'je mange', right: 'secret-transforme' }] },
  label: { expected: 'secret-legende', image: { src: PICTURE, width: 60 }, labels: [{ id: 'l1', x: 20, y: 30, text: 'secret-point' }] },
  operations: { pairs: [{ id: 'o1', left: '12 + 5', right: '90817' }] },
  figure: { figure: { grid: true, columns: 32, rows: 10, axis: null, shapes: 'A 2,8 B 10,8 C 6,2 A', keyShapes: 'C H 6,8' }, expected: 'secret-figure' },
  chart: { pairs: [{ id: 'h1', left: 'lundi', right: '4' }, { id: 'h2', left: 'mardi', right: '6' }], expected: 'secret-diagramme' },
  problem: { pairs: [{ id: 'r1', left: 'Combien ?', right: 'secret-probleme' }], expected: 'secret-demarche' },
  mcq: null, true_false: null, reorder: null, matching: null, mark: null, classify: null,
};
export const SECRETS = ['secret-court', 'secret-critere', 'secret-trou', 'secret-tableau', 'secret-transforme', 'secret-legende', 'secret-point', '90817', 'C H 6,8', 'secret-figure', 'secret-diagramme', 'secret-probleme', 'secret-demarche'];

/** A question of every kind, its answer given. */
export const ANSWERED = paper([
  ...EXAM_QUESTION_TYPE_VALUES.flatMap((type) => (ANSWERS[type] ? [question(type, type, `Consigne ${type}.`, 1, ANSWERS[type])] : [])),
  question('mcq', 'mcq', 'Coche.', 1, { choices: [{ id: 'k1', text: 'vrai choix' }, { id: 'k2', text: 'autre choix' }], correctChoiceIds: ['k1'] }),
  question('true_false', 'true_false', 'Le ciel est bleu.', 1, { answer: true }),
]);
