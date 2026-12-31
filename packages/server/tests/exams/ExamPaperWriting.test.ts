import 'reflect-metadata';
import { describe, expect, it } from 'bun:test';
import { EXAM_PAPER_LIMITS, FREE_IMAGE_TOP_MAX, FREE_IMAGE_WIDTH_MIN, type ExamPaper } from '@sms/contracts';
import { saveExamPaperDto, publishExamPaperDto } from '../../src/modules/exams/ExamPaperDto';
import { ExamPaperService, paperTestParts } from '../../src/modules/exams/ExamPaperService';
import { AssessmentPaperService } from '../../src/modules/assessments/AssessmentPaperService';

const opening = { kind: 'text', id: 'a', partId: null, beforeQuestionId: null, paragraphs: ['Écris.', '', 'أرتّب الأعداد\n55,34'] } as const;
const table = {
  kind: 'table', id: 'grid', partId: null, beforeQuestionId: null, header: true,
  align: ['right', 'center'], rows: [['عدد', 'Double'], ['12', '24']],
};
const original = {
  version: 1, title: '', language: 'fr',
  header: { kind: 'local', subject: '', level: '', session: '', duration: '', direction: '', school: '', totalPoints: 20, finalScale: 20 },
  text: { none: true, title: '', body: '' },
  parts: [],
};
const save = (freeBlocks: unknown) => saveExamPaperDto.safeParse({ paper: { ...original, freeBlocks } });

describe('paper writing', () => {
  it('keeps old papers and validates the new data without flattening or trimming', () => {
    expect(saveExamPaperDto.safeParse({ paper: original }).success).toBe(true);
    expect(save([opening]).success).toBe(true);
    expect(publishExamPaperDto.safeParse({ supportsFreeText: true }).success).toBe(true);
    expect(publishExamPaperDto.safeParse({ supportsFreeText: 'yes' }).success).toBe(false);
    expect(save([opening, opening]).success).toBe(false);
    for (const patch of [
      { kind: 'html' }, { id: 'a@0-3' }, { html: '<b>test</b>' }, { partId: 'unknown' }, { beforeQuestionId: 'q' },
      { paragraphs: [] }, { paragraphs: ['x'.repeat(EXAM_PAPER_LIMITS.freeCharacters + 1)] },
      { paragraphs: ['\n'.repeat(EXAM_PAPER_LIMITS.freeLines)] },
    ]) expect(save([{ ...opening, ...patch }]).success).toBe(false);

    const question = { id: 'q', type: 'short_answer', prompt: 'Test', points: 1, choices: [], correctChoiceId: null, answer: null, expected: '', lines: 1, sentences: [] };
    const parts = [{ id: 'p', title: '', planned: 0, questions: [question] }, { id: 'p2', title: '', planned: 0, questions: [] }];
    const mixed = (partId: string) => saveExamPaperDto.safeParse({ paper: {
      ...original, parts, freeBlocks: [{ ...opening, partId, beforeQuestionId: 'q' }],
    } });
    expect(mixed('p').success).toBe(true);
    expect(mixed('p2').success).toBe(false);
  });

  it('keeps a font, an exact size, a colour, a highlight, an indent and room, and refuses any other value', () => {
    const runs = [{ start: 0, end: 4, pt: 14.5, font: 'comic', color: 'c00000', highlight: 'yellow' }];
    const layout = [{ index: 0, indent: 2, before: 12, after: 6 }];
    const kept = save([{ ...opening, runs, layout }]);
    expect(kept.success).toBe(true);
    expect(kept.data?.paper.freeBlocks?.[0]).toMatchObject({ runs, layout });
    for (const run of [{ pt: 5 }, { pt: 73 }, { pt: 12.3 }, { font: 'Papyrus' }, { color: 'red' }, { color: 'C00000' }, { highlight: 'orange' }]) {
      expect(save([{ ...opening, runs: [{ start: 0, end: 4, ...run }] }]).success).toBe(false);
    }
    for (const item of [{ indent: 0 }, { indent: 7 }, { indent: 1.5 }, { before: -1 }, { after: 73 }]) {
      expect(save([{ ...opening, layout: [{ index: 0, ...item }] }]).success).toBe(false);
    }
  });

  it('keeps what najm-editor writes: exact line spacing and indents, tab stops, words struck or raised; in a cell too; and refuses any other value', () => {
    const runs = [{ start: 0, end: 2, strike: true }, { start: 2, end: 4, script: 'super' }];
    const layout = [{ index: 0, lineSpacing: { pt: 20 }, indentStart: 35.45, indentEnd: 14.2, firstLine: -17.7, tabs: [{ at: 72, kind: 'start', leader: 'dot' }, { at: 300, kind: 'decimal' }, { at: 400, kind: 'bar' }] }, { index: 1, lineSpacing: { lines: 1.15 } }];
    const kept = save([{ ...opening, runs, layout }]);
    expect(kept.success).toBe(true);
    expect(kept.data?.paper.freeBlocks?.[0]).toMatchObject({ runs, layout });
    const grid = { ...table, formats: [{ row: 0, column: 0, runs: [{ start: 0, end: 1, script: 'sub' }], layout: [{ index: 0, indentStart: 18, tabs: [{ at: 36, kind: 'center' }] }] }] };
    expect(save([grid]).success).toBe(true);
    for (const run of [{ strike: false }, { script: 'middle' }]) expect(save([{ ...opening, runs: [{ start: 0, end: 4, ...run }] }]).success).toBe(false);
    for (const item of [
      { lineSpacing: { lines: 0.4 } }, { lineSpacing: { lines: 1.155 } }, { lineSpacing: { pt: 401 } }, { lineSpacing: { pt: 20, lines: 1 } }, { lineSpacing: 1.5 },
      { indentStart: 1585 }, { firstLine: -1585 }, { indentEnd: 0.01 },
      { tabs: [{ at: 72, kind: 'left' }] }, { tabs: [{ at: 72, kind: 'start', leader: 'stars' }] }, { tabs: [{ at: 72, kind: 'start' }, { at: 72, kind: 'end' }] },
      { tabs: [{ at: 100, kind: 'start' }, { at: 50, kind: 'start' }] }, { tabs: Array.from({ length: 65 }, (_, at) => ({ at, kind: 'start' })) }, { tabs: [{ at: 1, kind: 'start', place: 2 }] },
    ]) expect(save([{ ...opening, layout: [{ index: 0, ...item }] }]).success, JSON.stringify(item)).toBe(false);
  });

  it('accepts structured styling and rejects invalid, overlapping or out-of-bounds formatting', () => {
    const runs = [{ start: 0, end: 4, bold: true, size: 'large' }];
    const layout = [{ index: 2, direction: 'rtl', list: 'bullet', align: 'right', spacing: 'airy' }];
    expect(save([{ ...opening, runs, layout }]).success).toBe(true);
    for (const patch of [
      { runs: [...runs, { start: 3, end: 5, italic: true }] }, { runs: [{ start: 0, end: 5000 }] },
      { runs: [{ start: 1, end: 1 }] }, { runs: [{ start: 0, end: 2, size: '150px' }] },
      { layout: [...layout, ...layout] }, { layout: [{ index: 3 }] }, { layout: [{ index: 0, css: 'color: red' }] },
      { layout: [{ index: 0, direction: 'sideways' }] },
    ]) expect(save([{ ...opening, ...patch }]).success).toBe(false);
  });

  it('keeps a table’s merges, sizes, lines and colours, and refuses what does not fit its cells', () => {
    const grid = {
      kind: 'table', id: 'grid', partId: null, beforeQuestionId: null, header: true, align: ['left', 'center', 'right'],
      rows: [['Titre', '', ''], ['a', 'b', 'c'], ['', 'd', 'e']], widths: [50, 30, 20], heights: [null, 20.5, null], borders: 'outside',
      merges: [{ row: 0, column: 0, rows: 1, columns: 3 }, { row: 1, column: 0, rows: 2, columns: 1 }], shading: [{ row: 0, column: 0, color: 'fde68a' }],
    };
    const saved = save([grid]);
    expect(saved.success && saved.data.paper.freeBlocks).toEqual([grid] as never);
    for (const bad of [
      { widths: [50, 50] }, { widths: [50, 30, 30] }, { heights: [null] }, { heights: [null, 2, null] }, { borders: 'dotted' },
      { merges: [{ row: 0, column: 0, rows: 2, columns: 1 }] }, { merges: [{ row: 1, column: 1, rows: 1, columns: 2 }] }, { merges: [{ row: 0, column: 2, rows: 1, columns: 2 }] },
      { shading: [{ row: 9, column: 0, color: 'fde68a' }] }, { shading: [{ row: 0, column: 0, color: 'red' }] },
    ]) expect(save([{ ...grid, ...bad }]).success).toBe(false);
  });

  it('keeps how a Word table is drawn, and refuses a line, a room or a cell that cannot be', () => {
    const line = { width: 1, color: '8ea9c1' };
    const look = { outside: line, inside: { width: 0.5, color: '000000' }, padding: { top: 1.06, end: 2.47, bottom: 1.06, start: 2.47 }, vertical: 'middle' };
    const cellLooks = [{ row: 0, column: 0, lines: { top: null, end: line }, vertical: 'bottom' }];
    const saved = save([{ ...table, look, cellLooks }]);
    expect(saved.success && saved.data.paper.freeBlocks).toMatchObject([{ look, cellLooks }]);
    for (const bad of [
      { look: { outside: { width: 0, color: '000000' } } }, { look: { inside: { width: 1, color: 'red' } } }, { look: { padding: { top: 1 } } }, { look: { vertical: 'top' } },
      { look: { padding: { ...look.padding, end: 60 } } }, { cellLooks: [{ row: 90, column: 0 }] }, { cellLooks: [cellLooks[0], cellLooks[0]] }, { cellLooks: [{ row: 0, column: 0, lines: { left: null } }] },
    ]) expect(save([{ ...table, ...bad }]).success).toBe(false);
  });

  it('keeps where a narrower table stands and its boxes, and refuses one past the page', () => {
    const placed = (placement: object) => save([{ ...table, placement }]);
    const placement = { left: 34.1, width: 18.8, padding: 0, color: '222222', boxes: 'round', middle: true };
    const saved = placed(placement);
    expect(saved.success && saved.data.paper.freeBlocks).toEqual([{ ...table, placement }] as never);
    for (const bad of [{ left: 90 }, { left: -1 }, { width: 0 }, { padding: 11 }, { color: 'red' }, { boxes: 'star' }, { top: 3 }]) expect(placed({ ...placement, ...bad }).success).toBe(false);
  });

  it('keeps the formatting of a cell’s words and paragraphs, and refuses what is not theirs', () => {
    const formats = [
      { row: 0, column: 0, runs: [{ start: 0, end: 3, color: 'c00000', font: 'arial', pt: 14 }] },
      { row: 1, column: 1, runs: [{ start: 0, end: 2, bold: true, underline: true, highlight: 'yellow' }], layout: [{ index: 0, align: 'right', direction: 'rtl' }, { index: 1, list: 'bullet' }] },
    ];
    const grid = { ...table, rows: [['عدد', 'Double'], ['12', '24\nfin']], formats };
    const saved = save([grid]);
    expect(saved.success && saved.data.paper.freeBlocks).toEqual([grid] as never);
    const own = (format: object) => save([{ ...grid, formats: [{ row: 1, column: 0, ...format }] }]).success;
    expect(own({ runs: [{ start: 0, end: 2, italic: true }] })).toBe(true);
    for (const bad of [
      { row: 7 }, { column: 5 }, { runs: [{ start: 0, end: 3, bold: true }] }, { runs: [{ start: 0, end: 2, color: 'url(x)' }] }, { runs: [{ start: 0, end: 2, bold: true, html: 'x' }] },
      { layout: [{ index: 1, align: 'left' }] }, { layout: [{ index: 0, points: 2 }] }, { layout: [{ index: 0, pageBreak: true }] }, { words: 'x' },
    ]) expect(own({ runs: [{ start: 0, end: 1, bold: true }], ...bad })).toBe(false);
    expect(save([{ ...grid, formats: [formats[0], formats[0]] }]).success).toBe(false);
  });

  it('keeps a picture’s crop and the text beside it, and refuses a crop that leaves nothing or a picture too wide for text', () => {
    const picture = { kind: 'image', id: 'pic', partId: null, beforeQuestionId: null, src: 'data:image/png;base64,AAAA', width: 40, ratio: 1.5, align: 'right', wrap: true, crop: { left: 10, top: 0, right: 12.5, bottom: 0 } };
    const saved = save([picture, opening]);
    expect(saved.success && saved.data.paper.freeBlocks?.[0]).toEqual(picture as never);
    for (const bad of [
      { align: 'center' }, { width: 70 }, { wrap: false }, { crop: { left: 60, top: 0, right: 40, bottom: 0 } }, { crop: { left: -1, top: 0, right: 0, bottom: 0 } },
      { crop: { left: 0, top: 0, right: 0, bottom: 0 } }, { crop: { left: 10 } },
      // A strip 384 mm tall: taller than a page.
      { ratio: 0.1, width: 20, crop: { left: 45, top: 0, right: 45, bottom: 0 } },
    ]) expect(save([{ ...picture, ...bad }, opening]).success).toBe(false);
    expect(save([{ ...picture, ratio: 0.1, width: 6.25, crop: { left: 45, top: 0, right: 45, bottom: 0 } }, opening]).success).toBe(true);
  });

  it('preserves tables and rejects malformed, oversized and misanchored grids', () => {
    expect(save([opening, table]).success).toBe(true);
    for (const patch of [
      { rows: [] }, { rows: [['1'], ['2', '3']] }, { align: ['left'] }, { align: ['auto', 'center'] },
      { rows: [['a'.repeat(241), '']] }, { rows: [[Array(9).fill('x').join('\n'), '']] }, { rows: [['\0', '']] },
      { rows: Array(EXAM_PAPER_LIMITS.freeTableRows + 1).fill(['1', '2']) },
      { header: 'yes' }, { partId: 'missing' }, { id: opening.id }, { html: '<table>' },
    ]) expect(save([opening, { ...table, ...patch }]).success).toBe(false);
  });

  for (const owner of ['exam', 'assessment']) {
    it('saves and publishes ungraded text and tables for an ' + owner + ' across its targets and refuses incompatible clients', async () => {
      const stored = { id: 'a', paper: null as ExamPaper | null, publishedPaper: null as ExamPaper | null };
      const targets = [stored, { ...stored, id: 'b' }];
      const expected = owner === 'exam' ? ['a', 'b'] : 'a';
      const repo = {
        lockPaperSaves: async (ids: unknown) => { expect(ids).toEqual(expected); return []; },
        savePaper: async (ids: unknown, paper: ExamPaper, by: unknown) => {
          expect(ids).toEqual(expected);
          expect(by).toMatchObject({ by: 'moi', since: 'début' });
          stored.paper = paper;
        },
        publishPaper: async (ids: unknown, paper: ExamPaper, parts: unknown) => {
          expect(ids).toEqual(expected);
          expect(parts).toBeUndefined();
          stored.publishedPaper = paper;
        },
      };
      // Its history (PaperVersionService): told of each save, and of what is published.
      const kept: unknown[] = [];
      const replaced: unknown[] = [];
      const versions = {
        beforeSave: async (of: string, _held: unknown, writer: string) => { expect([of, writer]).toEqual([owner, 'moi']); return 'début'; },
        keepPublished: async (of: string, held: { publishedPaper: ExamPaper | null }[]) => { expect(of).toBe(owner); replaced.push(held[0].publishedPaper); },
        keep: async (holders: unknown, copy: { reason: string; published: boolean; authorId: string }) => { kept.push([holders, copy.reason, copy.published, copy.authorId]); },
      };
      const service = owner === 'exam'
        ? new ExamPaperService(repo as never, null!, null!, versions as never)
        : new AssessmentPaperService(repo as never, null!, null!, versions as never);
      const facts = { title: 'Test', subject: null, className: null, date: '2026-12-01', duration: 60, totalMarks: 40, control: null, planned: false };
      Object.assign(service, {
        context: async () => ({ targets, stored, source: stored, facts }),
        get: async () => stored, et: (key: string) => key, at: (key: string) => key,
      });
      const formatted = { ...opening, runs: [{ start: 0, end: 4, bold: true }], layout: [{ index: 2, direction: 'rtl' }] };
      const draft = saveExamPaperDto.parse({ paper: { ...original, freeBlocks: [formatted, table] } }).paper as ExamPaper;
      expect(paperTestParts(draft)).toBeUndefined();
      await service.save('a', draft, 'moi');
      expect(stored.paper?.freeBlocks).toEqual([formatted, table]);
      expect(stored.publishedPaper).toBeNull();
      await expect(service.save('a', { ...draft, freeBlocks: undefined }, 'moi')).rejects.toThrow();
      await expect(service.publish('a', 'moi')).rejects.toThrow();
      expect(kept).toEqual([]);
      await service.publish('a', 'moi', true);
      expect(kept).toEqual([[{ owner, ids: owner === 'exam' ? ['a', 'b'] : ['a'] }, 'publish', true, 'moi']]);
      expect(stored.publishedPaper?.freeBlocks).toEqual([formatted, table]);
      expect(stored.publishedPaper?.header.totalPoints).toBe(40);
      // Asked before it is written over: what was published until then.
      expect(replaced).toEqual([null]);
      await service.save('a', { ...draft, freeBlocks: [] }, 'moi');
      expect(stored.paper?.freeBlocks).toEqual([]);
      expect(stored.publishedPaper?.freeBlocks).toEqual([formatted, table]);
    });
  }
});

describe('ordinary pictures in the paper', () => {
  const src = 'data:image/png;base64,iVBORw0KGgo=';
  const picture = { kind: 'image', id: 'pic', partId: null, beforeQuestionId: null, src, width: 70, ratio: 1.5, align: 'center' };

  it('accepts a PNG, JPEG or WebP picture in the flow and refuses anything else', () => {
    expect(save([opening, picture]).success).toBe(true);
    for (const patch of [
      { src: 'data:image/svg+xml;base64,PHN2Zz4=' }, { src: 'https://example.com/a.png' }, { src: 'data:image/png;base64,' + 'A'.repeat(EXAM_PAPER_LIMITS.image) },
      { width: FREE_IMAGE_WIDTH_MIN - 1 }, { width: 101 }, { width: 70.5 }, { ratio: 0 }, { ratio: 50 },
      { align: 'justify' }, { html: '<img>' }, { partId: 'unknown' },
    ]) expect(save([{ ...picture, ...patch }]).success).toBe(false);
  });

  it('keeps where a drawn shape stands, however small, on the page only', () => {
    expect(save([{ ...picture, width: FREE_IMAGE_WIDTH_MIN, inset: { left: 12.5, top: 80.4 } }]).success).toBe(true);
    for (const inset of [{ left: -1, top: 0 }, { left: 101, top: 0 }, { left: 0, top: FREE_IMAGE_TOP_MAX + 1 }, { left: 0 }, { left: 0, top: 0, right: 0 }]) expect(save([{ ...picture, inset }]).success).toBe(false);
  });

  it('keeps a picture over the words or behind them, where it was put, even above them', () => {
    const over = { ...picture, width: 30.25, inset: { left: 10, top: -12.5 }, over: 'front' };
    expect(save([opening, over, { ...over, id: 'other', over: 'behind' }]).success).toBe(true);
    for (const wrong of [{ over: 'beside' }, { inset: undefined }, { foot: true }, { wrap: true, align: 'left' }, { over: undefined, width: 30 }, { inset: { left: 10, top: -FREE_IMAGE_TOP_MAX - 1 } }]) expect(save([{ ...over, ...wrong }]).success).toBe(false);
  });

  it('keeps a picture at the foot of its page and its frame, never with text beside it', () => {
    const border = { width: 3, color: '1f2937', shadow: true };
    expect(save([{ ...picture, foot: true, border }]).success).toBe(true);
    expect(save([{ ...picture, foot: true, wrap: true, align: 'left', width: 40 }]).success).toBe(false);
    expect(save([{ ...picture, wrap: true, align: 'left', width: 40 }]).success).toBe(true);
    for (const wrong of [{ width: 0, color: '000000' }, { width: 13, color: '000000' }, { width: 1, color: 'red' }, { width: 1 }]) expect(save([{ ...picture, border: wrong }]).success).toBe(false);
  });

  it('refuses a picture wider than its shape allows, so it never prints taller than a page', () => {
    expect(save([{ ...picture, ratio: 0.3, width: 39 }]).success).toBe(true);
    expect(save([{ ...picture, ratio: 0.3, width: 70 }]).success).toBe(false);
  });

  it('counts ordinary and question pictures in one budget', () => {
    const many = (count: number) => Array.from({ length: count }, (_, index) => ({ ...picture, id: 'pic' + index }));
    expect(save(many(EXAM_PAPER_LIMITS.images)).success).toBe(true);
    expect(save(many(EXAM_PAPER_LIMITS.images + 1)).success).toBe(false);
    const question = {
      id: 'q', type: 'short_answer', prompt: 'Test', points: 1, choices: [], correctChoiceId: null, answer: null, expected: '', lines: 1, sentences: [],
      image: { src, width: 70 },
    };
    const mixed = (count: number) => saveExamPaperDto.safeParse({ paper: {
      ...original, parts: [{ id: 'p', title: '', planned: 0, questions: [question] }], freeBlocks: many(count),
    } }).success;
    expect(mixed(EXAM_PAPER_LIMITS.images - 1)).toBe(true);
    expect(mixed(EXAM_PAPER_LIMITS.images)).toBe(false);
  });
});

describe('answer lines in the paper', () => {
  const lines = { kind: 'lines', id: 'ans', partId: null, beforeQuestionId: null, count: 3, ruling: 'dotted' };

  it('accepts 1 to 30 lines in each ruling or an empty box, under an instruction or alone', () => {
    expect(save([opening, lines]).success).toBe(true);
    expect(save([lines]).success).toBe(true);
    for (const ruling of ['dotted', 'seyes', 'seyes_large', 'box']) expect(save([{ ...lines, ruling, count: 30 }]).success).toBe(true);
  });

  it('refuses a count out of range, another ruling, points, a number or a stray field', () => {
    for (const patch of [
      { count: 0 }, { count: 31 }, { count: 2.5 }, { count: '3' }, { ruling: 'grid' }, { ruling: undefined },
      { points: 2 }, { number: 1 }, { paragraphs: ['x'] }, { partId: 'unknown' },
    ]) expect(save([{ ...lines, ...patch }]).success).toBe(false);
  });

  it('counts its lines in the paper\'s line budget', () => {
    const many = (count: number) => Array.from({ length: count }, (_, index) => ({ ...lines, id: 'ans' + index, count: 30 }));
    const fit = Math.floor(EXAM_PAPER_LIMITS.freeLines / 30);
    expect(save(many(Math.min(fit, EXAM_PAPER_LIMITS.freeBlocks))).success).toBe(true);
    expect(save(many(fit + 1)).success).toBe(false);
  });
});

describe('points on a free-writing instruction', () => {
  const instruction = (points: unknown) => ({ ...opening, layout: [{ index: 1, points }] });

  it('accepts quarter points above 0 on a paragraph, and none', () => {
    for (const points of [0.25, 0.5, 2, 2.5, EXAM_PAPER_LIMITS.points]) expect(save([instruction(points)]).success).toBe(true);
    expect(save([opening]).success).toBe(true);
  });

  it('refuses no points, negative, finer, oversized or written points', () => {
    for (const points of [0, -1, 0.3, EXAM_PAPER_LIMITS.points + 1, '2', null]) expect(save([instruction(points)]).success).toBe(false);
  });
});

describe('page layout in free writing', () => {
  const lines = { kind: 'lines', id: 'ans', partId: null, beforeQuestionId: null, count: 3, ruling: 'dotted' };

  it('accepts a paragraph that begins a page, and an answer area kept whole', () => {
    expect(save([{ ...opening, layout: [{ index: 2, pageBreak: true }] }]).success).toBe(true);
    expect(save([opening, { ...lines, keep: true }]).success).toBe(true);
  });

  it('refuses any other value for either', () => {
    for (const pageBreak of [false, 'yes', 1]) expect(save([{ ...opening, layout: [{ index: 0, pageBreak }] }]).success).toBe(false);
    for (const keep of [false, 'yes', 1]) expect(save([opening, { ...lines, keep }]).success).toBe(false);
  });
});
