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

  it('refuses more pictures than a paper takes', () => {
    const pictured = (count: number) => Array.from({ length: count }, (_, index) => question(`q${index}`, { image: { src: PIXEL, width: 50 } }));
    expect(save(...pictured(EXAM_PAPER_LIMITS.images)).success).toBe(true);
    expect(messages(save(...pictured(EXAM_PAPER_LIMITS.images + 1)))).toContain('validationMessages.examPaperTooManyImages');
  });
});
