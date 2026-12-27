import { describe, expect, it } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { EXAM_PAPER_LIMITS, EXAM_PAPER_TEXT_SCALE, EXAM_PAPER_TEXT_SIZE_VALUES, type ExamPaper, type ExamPaperQuestion } from '@sms/contracts';
import { createPart, createQuestion, emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { PAPER_CSS } from '@/features/Exams/paper/config/paperDocument';
import {
  lineItemCount, paperSpacingStep, paperTextSizeStep, perLineChange, perLineChoice, questionTextSize, spaceAfterStep, takesPerLine, textSizeStep,
} from '@/features/Exams/paper/config/paperLayout';
import { PaperPreview } from '@/features/Exams/paper/components/PaperPreview';

const paperWith = (header: Partial<ExamPaper['header']>, ...questions: ExamPaperQuestion[]): ExamPaper => {
  const paper = emptyPaper();
  return { ...paper, header: { ...paper.header, ...header }, parts: [createPart('I', 0, questions)] };
};

const render = (paper: ExamPaper) => renderToStaticMarkup(createElement(PaperPreview, {
  paper, numbers: new Map(paper.parts.flatMap((part) => part.questions).map((question, index) => [question.id, index + 1])),
  activeQuestionId: null, showKey: false, emptyText: '',
}));

describe('a question’s text size', () => {
  it('is the paper’s until it has its own', () => {
    const question = createQuestion('writing');
    expect(questionTextSize(question, {})).toBe('normal');
    expect(questionTextSize(question, { textSize: 'large' })).toBe('large');
    expect(questionTextSize({ ...question, textSize: 'small' }, { textSize: 'large' })).toBe('small');
  });

  it('steps from the paper’s size, and keeps none of its own back at it', () => {
    const question = createQuestion('writing');
    expect(textSizeStep(question, { textSize: 'large' }, 1)).toEqual({ textSize: 'xlarge' });
    expect(textSizeStep(question, { textSize: 'large' }, -1)).toEqual({ textSize: 'normal' });
    // Back at the paper's size: it follows the paper again.
    expect(textSizeStep({ ...question, textSize: 'xlarge' }, { textSize: 'large' }, -1)).toEqual({ textSize: undefined });
  });

  it('stops at either end of the scale', () => {
    const question = createQuestion('writing');
    expect(textSizeStep({ ...question, textSize: 'small' }, {}, -1)).toBeNull();
    expect(textSizeStep(question, { textSize: 'xxlarge' }, 1)).toBeNull();
  });
});

describe('the room after a question', () => {
  it('grows and shrinks a writing line at a time, none kept as none', () => {
    const question = createQuestion('writing');
    expect(spaceAfterStep(question, 1)).toEqual({ spaceAfter: 1 });
    expect(spaceAfterStep({ ...question, spaceAfter: 1 }, -1)).toEqual({ spaceAfter: undefined });
    expect(spaceAfterStep(question, -1)).toBeNull();
    expect(spaceAfterStep({ ...question, spaceAfter: EXAM_PAPER_LIMITS.spaceAfter }, 1)).toBeNull();
  });
});

describe('the whole paper’s size and spacing, from the bar', () => {
  it('steps the text size along the scale and stops at its ends', () => {
    expect(paperTextSizeStep({}, 1)).toEqual({ textSize: 'large' });
    expect(paperTextSizeStep({ textSize: 'large' }, -1)).toEqual({ textSize: 'normal' });
    expect(paperTextSizeStep({ textSize: 'small' }, -1)).toBeNull();
    expect(paperTextSizeStep({ textSize: 'xxlarge' }, 1)).toBeNull();
  });

  it('steps the spacing from normal, and stops at compact and airy', () => {
    expect(paperSpacingStep({}, 1)).toEqual({ spacing: 'airy' });
    expect(paperSpacingStep({}, -1)).toEqual({ spacing: 'compact' });
    expect(paperSpacingStep({ spacing: 'compact' }, -1)).toBeNull();
    expect(paperSpacingStep({ spacing: 'airy' }, 1)).toBeNull();
  });
});

describe('the printed paper’s size and spacing', () => {
  it('has a scale for every size, normal included, so a normal question on a large paper prints normal', () => {
    for (const size of EXAM_PAPER_TEXT_SIZE_VALUES) {
      expect(PAPER_CSS).toContain(`.exam-paper .q[data-size="${size}"]{--k:${EXAM_PAPER_TEXT_SCALE[size]}}`);
    }
    expect(PAPER_CSS).toContain('.exam-paper .q[data-size]{font-size:calc(var(--fs) * var(--k))}');
    expect(PAPER_CSS).toContain('.exam-paper[data-spacing="airy"]');
    expect(PAPER_CSS).toContain('.exam-paper[data-spacing="compact"]');
  });

  it('marks each sheet with the paper’s size and spacing, and nothing for normal', () => {
    const question = createQuestion('writing', { prompt: 'Écris une phrase.' });
    expect(render(paperWith({}, question))).not.toMatch(/data-size|data-spacing/);
    const html = render(paperWith({ textSize: 'xlarge', spacing: 'airy' }, question));
    expect(html).toMatch(/class="exam-paper[^"]*"[^>]*data-size="xlarge"/);
    expect(html).toMatch(/class="exam-paper[^"]*"[^>]*data-spacing="airy"/);
  });

  it('marks a question with its own size and the room left after it', () => {
    const html = render(paperWith({}, createQuestion('writing', { prompt: 'Écris.', textSize: 'large', spaceAfter: 2 })));
    expect(html).toMatch(/class="q"[^>]*data-size="large"/);
    expect(html).toContain('--q-after:15mm');
  });
});

describe('a question’s items per line', () => {
  const fill = createQuestion('fill_blank', { prompt: 'Complète avec : ماهران / نشيطتان\nالمعلمتان .....\nالمهندسان .....\nالبنتان .....' });

  it('counts the items that can share a line, the instruction apart, and none for a type laid out its own way', () => {
    expect(lineItemCount(fill)).toBe(3);
    expect(lineItemCount(createQuestion('reorder', { sentences: ['Il se lève.', '', 'Il part.'] }))).toBe(2);
    expect(lineItemCount(createQuestion('matching'))).toBe(0);
    expect(takesPerLine(createQuestion('fill_blank', { prompt: 'Complète : Le chat .....' }))).toBe(false);
    expect(takesPerLine(fill)).toBe(true);
  });

  it('keeps none for auto, and only a count the paper takes', () => {
    expect(perLineChange('2')).toEqual({ perLine: 2 });
    expect(perLineChange('auto')).toEqual({ perLine: undefined });
    expect(perLineChange(String(EXAM_PAPER_LIMITS.perLine + 1))).toEqual({ perLine: undefined });
    expect(perLineChoice({})).toBe('auto');
    expect(perLineChoice({ perLine: 3 })).toBe('3');
  });

  it('prints the instruction on its line and the fill-in lines under it in columns', () => {
    const html = render(paperWith({}, { ...fill, perLine: 2 }));
    expect(html).toMatch(/<span class="pl">Complète avec[^]*?<\/span><span class="pl-items cols" style="--cols:2">/);
    expect(render(paperWith({}, fill))).not.toContain('pl-items');
  });

  it('sets answers, statements, sentences and rows in columns, and leaves them as they were without a choice', () => {
    const mcq = createQuestion('mcq', { prompt: 'Coche :', choices: [{ id: 'a', text: 'un' }, { id: 'b', text: 'deux' }, { id: 'c', text: 'trois' }] });
    expect(render(paperWith({}, mcq))).toContain('class="choices"');
    expect(render(paperWith({}, { ...mcq, perLine: 1 }))).toContain('class="choices cols" style="--cols:1"');
    const statements = createQuestion('true_false', { prompt: 'Vrai ou faux :', pairs: [{ id: 'a', left: 'Le ciel est bleu.', right: '' }, { id: 'b', left: 'La neige est noire.', right: '' }] });
    expect(render(paperWith({}, { ...statements, perLine: 2 }))).toContain('class="tf-list cols" style="--cols:2"');
    // One to a line is the list's own layout, its boxes just after the longest statement.
    expect(render(paperWith({}, { ...statements, perLine: 1 }))).toContain('class="tf-list"');
    const sentences = createQuestion('reorder', { prompt: 'Range :', sentences: ['Il se lève.', 'Il part.'] });
    expect(render(paperWith({}, { ...sentences, perLine: 2 }))).toContain('class="sentences numbered cols" style="--cols:2"');
    // Long rows go one to a line by themselves; a choice of two keeps them two to a line.
    const rows = createQuestion('transform', { prompt: 'Réécris :', pairs: [{ id: 'a', left: 'Le chat mange la souris grise.', right: '' }, { id: 'b', left: 'Les enfants jouent dans la cour.', right: '' }] });
    expect(render(paperWith({}, rows))).toContain('class="transform wide"');
    expect(render(paperWith({}, { ...rows, perLine: 2 }))).toContain('class="transform cols" style="--cols:2"');
  });

  it('lays the columns out in the paper’s CSS', () => {
    expect(PAPER_CSS).toContain('.exam-paper .cols{display:grid;grid-template-columns:repeat(var(--cols),minmax(0,1fr))');
  });
});

describe('Seyès answer lines', () => {
  const count = (html: string, pattern: RegExp) => html.match(pattern)?.length ?? 0;
  const copying = createQuestion('writing', { prompt: 'النقل :', lines: 4 });

  it('draw each answer line as a Seyès row the pages may break between, the first closed on top', () => {
    const html = render(paperWith({}, { ...copying, ruling: 'seyes' }));
    // Laid out twice: the sheet, and the hidden flow measured for the pages.
    expect(count(html, /class="seyes"/g)).toBe(2);
    expect(count(html, /class="srow" data-row="true"/g)).toBe(2 * 4);
    // A heavy line under each row, and one over the first.
    expect(count(html, /class="sh"/g)).toBe(2 * (4 + 1));
    // Three fine lines in each row, 2 mm apart.
    expect(count(html, /class="sf"/g)).toBe(2 * 4 * 3);
    expect(html).toContain('y1="2mm"');
    expect(count(html, /class="sm"/g)).toBe(2 * 4);
  });

  it('are 12 mm a line when large, and dotted as before without a choice', () => {
    const large = render(paperWith({}, { ...copying, ruling: 'seyes_large' }));
    expect(large).toContain('class="seyes large"');
    expect(large).toContain('height="12mm"');
    const dotted = render(paperWith({}, copying));
    expect(dotted).not.toContain('seyes');
    expect(count(dotted, /class="line"/g)).toBe(2 * 4);
  });

  it('write the answer key on the first line, past the margin', () => {
    const answer = createQuestion('short_answer', { prompt: 'Recopie :', lines: 2, expected: 'Le chat dort.', ruling: 'seyes' });
    const key = renderToStaticMarkup(createElement(PaperPreview, {
      paper: paperWith({}, answer), numbers: new Map([[answer.id, 1]]), activeQuestionId: null, showKey: true, emptyText: '',
    }));
    expect(key).toContain('<span class="srow-text" dir="auto">Le chat dort.</span>');
  });

  it('mirror in a right-to-left question, its margin on the right', () => {
    expect(PAPER_CSS).toContain('.exam-paper .q[dir="rtl"] .srow-lines{transform:scaleX(-1)}');
  });
});
