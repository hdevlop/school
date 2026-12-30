import { describe, expect, it } from 'bun:test';
import { EXAM_PAPER_LIMITS } from '@sms/contracts';
import { saveExamPaperDto } from '../../src/modules/exams/ExamPaperDto';

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const question = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  type: 'label',
  prompt: 'Légende le schéma :',
  points: 2,
  choices: [],
  correctChoiceId: null,
  answer: null,
  expected: '',
  lines: 0,
  sentences: [],
  ...extra,
});

const save = (...questions: Record<string, unknown>[]) => saveExamPaperDto.safeParse({
  paper: {
    version: 1,
    title: '',
    language: 'fr',
    header: { kind: 'local', subject: '', level: '', session: '', duration: '', direction: '', school: '', totalPoints: 20, finalScale: 20 },
    text: { none: true, title: '', body: '' },
    parts: [{ id: 'p1', title: 'I', planned: 0, questions }],
  },
});

const messages = (result: ReturnType<typeof save>) => (result.success ? [] : result.error.issues.map((issue) => issue.message));

describe('a paper’s pictures on save', () => {
  it('keeps the line of the words a picture stands under, and refuses one that is no line', () => {
    const at = (pictureLine: unknown) => save(question('q1', { type: 'short_answer', prompt: 'Un\nDeux', image: { src: PIXEL, width: 70 }, pictureLine }));
    const kept = at(0);
    expect(kept.success && kept.data.paper.parts[0].questions[0].pictureLine).toBe(0);
    for (const wrong of [-1, 0.5, '0', null, EXAM_PAPER_LIMITS.prompt + 1]) expect(at(wrong).success).toBe(false);
    const before = save(question('q1', { type: 'short_answer', image: { src: PIXEL, width: 70 } }));
    expect(before.success && 'pictureLine' in before.data.paper.parts[0].questions[0]).toBe(false);
  });

  it('keeps a PNG, JPEG or WebP picture and its numbered points', () => {
    const result = save(question('q1', {
      image: { src: PIXEL, width: 70 },
      labels: [{ id: 'l1', x: 12.5, y: 80, text: 'la tige' }],
    }));
    expect(result.success).toBe(true);
    const saved = result.success ? result.data.paper.parts[0].questions[0] : null;
    expect(saved?.image).toEqual({ src: PIXEL, width: 70 });
    expect(saved?.labels).toEqual([{ id: 'l1', x: 12.5, y: 80, text: 'la tige' }]);
  });

  it('takes a problem, and a question saved before pictures', () => {
    expect(save(question('q1', { type: 'problem', pairs: [{ id: 'a', left: 'Combien ?', right: '36 DH' }], lines: 5 })).success).toBe(true);
    expect(save(question('q1')).success).toBe(true);
  });

  it('refuses an SVG, a link, or what is not a picture', () => {
    for (const src of ['data:image/svg+xml;base64,PHN2Zz4=', 'https://example.com/a.png', `${PIXEL}" onerror="alert(1)`, 'javascript:alert(1)']) {
      expect(messages(save(question('q1', { image: { src, width: 70 } })))).toContain('validationMessages.examPaperImage');
    }
  });

  it('refuses a picture too large, a width out of bounds, or points off the picture', () => {
    const huge = `data:image/png;base64,${'A'.repeat(EXAM_PAPER_LIMITS.image)}`;
    expect(messages(save(question('q1', { image: { src: huge, width: 70 } })))).toContain('validationMessages.examPaperImageTooLarge');
    expect(save(question('q1', { image: { src: PIXEL, width: 5 } })).success).toBe(false);
    expect(save(question('q1', { image: { src: PIXEL, width: 70 }, labels: [{ id: 'l1', x: 120, y: 5, text: '' }] })).success).toBe(false);
    expect(save(question('q1', { labels: [{ id: 'l1', x: 1, y: 1, text: '' }, { id: 'l1', x: 2, y: 2, text: '' }] })).success).toBe(false);
  });

  it('keeps a picture on a choice and on either side of a matching row', () => {
    const result = save(
      question('q1', { type: 'mcq', choices: [{ id: 'a', text: 'ماء عذب', picture: PIXEL }, { id: 'b', text: '', picture: PIXEL }], correctChoiceId: 'a' }),
      question('q2', { type: 'matching', pairs: [{ id: 'r1', left: 'ذنب', right: '', rightPicture: PIXEL }, { id: 'r2', left: '', right: 'بساط', leftPicture: PIXEL }] }),
    );
    expect(result.success).toBe(true);
    const [mcq, matching] = result.success ? result.data.paper.parts[0].questions : [];
    expect(mcq?.choices[0]).toEqual({ id: 'a', text: 'ماء عذب', picture: PIXEL });
    expect(matching?.pairs).toEqual([
      { id: 'r1', left: 'ذنب', right: '', rightPicture: PIXEL },
      { id: 'r2', left: '', right: 'بساط', leftPicture: PIXEL },
    ]);
  });

  it('refuses a choice or matching picture that is not a small PNG, JPEG or WebP', () => {
    const huge = `data:image/png;base64,${'A'.repeat(EXAM_PAPER_LIMITS.itemPicture)}`;
    expect(messages(save(question('q1', { type: 'mcq', choices: [{ id: 'a', text: '', picture: huge }] })))).toContain('validationMessages.examPaperImageTooLarge');
    expect(messages(save(question('q1', { type: 'mcq', choices: [{ id: 'a', text: '', picture: 'data:image/svg+xml;base64,PHN2Zz4=' }] })))).toContain('validationMessages.examPaperImage');
    expect(messages(save(question('q1', { type: 'matching', pairs: [{ id: 'r', left: '', right: '', leftPicture: 'https://example.com/a.png' }] })))).toContain('validationMessages.examPaperImage');
  });

  it('refuses more choice and matching pictures than a paper takes', () => {
    const row = (index: number) => ({ id: `r${index}`, left: '', right: '', leftPicture: PIXEL, rightPicture: PIXEL });
    const rows = (count: number) => Array.from({ length: count / 2 }, (_, index) => row(index));
    // One matching question holds at most 20 rows, two pictures each: the rest go on a second one.
    const first = Math.min(EXAM_PAPER_LIMITS.pairs * 2, EXAM_PAPER_LIMITS.itemPictures);
    const full = (extra: number) => [
      question('q1', { type: 'matching', pairs: rows(first) }),
      question('q2', { type: 'matching', pairs: rows(EXAM_PAPER_LIMITS.itemPictures - first) }),
      question('q3', { type: 'mcq', choices: Array.from({ length: extra }, (_, index) => ({ id: `c${index}`, text: '', picture: PIXEL })) }),
    ];
    expect(save(...full(0)).success).toBe(true);
    expect(messages(save(...full(1)))).toContain('validationMessages.examPaperTooManyImages');
  });

  it('refuses more pictures than a paper takes', () => {
    const pictured = (count: number) => Array.from({ length: count }, (_, index) => question(`q${index}`, { image: { src: PIXEL, width: 50 } }));
    expect(save(...pictured(EXAM_PAPER_LIMITS.images)).success).toBe(true);
    expect(messages(save(...pictured(EXAM_PAPER_LIMITS.images + 1)))).toContain('validationMessages.examPaperTooManyImages');
  });

  it('keeps a picture beside a line of the prompt, "" for a line without', () => {
    const result = save(question('q1', { type: 'fill_blank', prompt: 'Complète :\n..... va à l’école.\n..... joue.', linePictures: ['', PIXEL, PIXEL] }));
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.paper.parts[0]!.questions[0]!.linePictures).toEqual(['', PIXEL, PIXEL]);
  });

  it('refuses a line picture that is not a small PNG, JPEG or WebP, and more lines than a prompt takes', () => {
    expect(messages(save(question('q1', { linePictures: ['data:image/svg+xml;base64,PHN2Zy8+'] })))).toContain('validationMessages.examPaperImage');
    expect(messages(save(question('q1', { linePictures: [PIXEL.padEnd(EXAM_PAPER_LIMITS.itemPicture + 1, 'A')] })))).toContain('validationMessages.examPaperImageTooLarge');
    expect(save(question('q1', { linePictures: new Array(EXAM_PAPER_LIMITS.linePictures + 1).fill('') })).success).toBe(false);
  });

  it('counts line pictures with the paper’s other small pictures', () => {
    const lines = (count: number) => new Array(count).fill(PIXEL);
    const half = EXAM_PAPER_LIMITS.itemPictures / 2;
    expect(save(question('q1', { linePictures: lines(half) }), question('q2', { linePictures: lines(half) })).success).toBe(true);
    expect(messages(save(question('q1', { linePictures: lines(half) }), question('q2', { linePictures: lines(half + 1) }))))
      .toContain('validationMessages.examPaperTooManyImages');
  });
});

describe('pictures in the cells of free writing’s tables', () => {
  const table = (pictures: unknown[], rest: Record<string, unknown> = {}) => ({
    id: 't', kind: 'table', partId: null, beforeQuestionId: null, rows: [['a', ''], ['', 'b']], align: ['left', 'center'], header: false, pictures, ...rest,
  });
  const picture = (rest: Record<string, unknown> = {}) => ({ row: 0, column: 1, src: PIXEL, width: 30, ratio: 1.5, ...rest });
  const saved = (...freeBlocks: unknown[]) => saveExamPaperDto.safeParse({
    paper: {
      version: 1, title: '', language: 'fr', text: { none: true, title: '', body: '' }, parts: [], freeBlocks,
      header: { kind: 'local', subject: '', level: '', session: '', duration: '', direction: '', school: '', totalPoints: 20, finalScale: 20 },
    },
  });

  it('are kept with their place, their side and their size', () => {
    const block = table([picture(), picture({ align: 'right', below: true })]);
    const result = saved(block);
    expect(result.success && result.data.paper.freeBlocks).toEqual([block] as never);
  });

  it('are refused outside the table, under a merge, too large, or from elsewhere', () => {
    const merges = [{ row: 0, column: 0, rows: 1, columns: 2 }];
    for (const block of [
      table([picture({ row: 2 })]), table([picture()], { rows: [['a', ''], ['', 'b']], merges }), table([picture({ width: 300 })]), table([picture({ width: 100, ratio: 0.5 })]),
      table([picture({ src: 'https://example.com/a.png' })]), table([picture({ src: `data:image/png;base64,${'A'.repeat(EXAM_PAPER_LIMITS.itemPicture)}` })]), table([picture({ link: 'x' })]),
    ]) expect(saved(block).success).toBe(false);
  });

  it('are counted with the paper’s other small pictures', () => {
    const many = (count: number) => table(Array.from({ length: count }, () => picture()));
    expect(saved(many(EXAM_PAPER_LIMITS.itemPictures)).success).toBe(true);
    expect(saved(many(EXAM_PAPER_LIMITS.itemPictures), { ...many(1), id: 'u' }).success).toBe(false);
  });
});
