import { describe, expect, it } from 'bun:test';
import { FREE_IMAGE_WIDTH_MIN, freeImageMaxWidth, type ExamPaper } from '@sms/contracts';
import type { Block, EditorDocument } from 'najm-editor';
import { alike } from '@/features/Exams/paper/adapter/alike';
import { applyDocumentChange } from '@/features/Exams/paper/adapter/applyDocumentChange';
import { toDocument } from '@/features/Exams/paper/adapter/toDocument';
import { documentKept, documentShown, firstPlace } from '@/features/Exams/paper/adapter/usePaperDocument';
import { BASELINE } from '../baseline/papers';

const paper = BASELINE.mixed.paper;
const owner = 'exams:one';
/** The document as the editor gives it back, taken by the paper. */
function taken(document: EditorDocument, from: ExamPaper = paper) {
  const result = applyDocumentChange({ owner, paper: from }, { document, from: { owner, paper: from } });
  if (result.status === 'refused') throw new Error(result.reason);
  return result.paper;
}
const inserted = (document: EditorDocument, at: number, block: Block): EditorDocument => ({ ...document, blocks: [...document.blocks.slice(0, at), block, ...document.blocks.slice(at)] });

describe('whether two things say the same', () => {
  it('takes no notice of the order of fields, nor of one not set', () => {
    expect(alike({ a: 1, b: [{ c: 2 }] }, { b: [{ c: 2, d: undefined }], a: 1 })).toBe(true);
    expect(alike({ a: undefined }, {})).toBe(true);
  });
  it('tells apart values, orders of a list, and what is missing', () => {
    expect(alike({ a: 1 }, { a: 2 })).toBe(false);
    expect(alike([1, 2], [2, 1])).toBe(false);
    expect(alike([1], [1, undefined])).toBe(false);
    expect(alike({ a: null }, {})).toBe(false);
    expect(alike([], {})).toBe(false);
    expect(alike({ a: 1 }, { b: 1 })).toBe(false);
  });
});

describe('what stays on the sheet', () => {
  it('is the editor’s own document, an empty paragraph just begun included', () => {
    const document = toDocument(paper);
    const at = document.blocks.findIndex((block) => block.kind === 'text');
    const begun = inserted(document, at, { id: 'free:begun', kind: 'text', paragraphs: [''] });
    expect(documentKept(begun, taken(begun))).toBe(begun);
  });
  it('is the paper’s where the paper says otherwise', () => {
    const document = toDocument(paper);
    const other = { ...paper, freeBlocks: [] };
    expect(documentKept(document, other)).toEqual(toDocument(other));
  });
  it('is the same document while the paper’s own words are the same, another once they change', () => {
    const shown = { paper, document: toDocument(paper) };
    expect(documentShown(shown, paper)).toBe(shown.document);
    expect(documentShown(shown, structuredClone(paper))).toBe(shown.document);
    const other = { ...paper, freeBlocks: [] };
    expect(documentShown(shown, other)).toEqual(toDocument(other));
  });
});

describe('where writing begins', () => {
  it('is after the header and the reading text, whatever stands there', () => {
    for (const [name, { paper: one }] of Object.entries(BASELINE)) {
      const document = toDocument(one);
      const place = firstPlace(document);
      const id = 'blockId' in place ? place.blockId : 'before' in place ? place.before : undefined;
      const first = document.blocks.find((block) => block.id === id);
      expect([name, first?.kind === 'extension' && ['school.header', 'school.text'].includes(first.type)]).toEqual([name, false]);
      if (first?.kind === 'text') expect(place).toEqual({ blockId: first.id, start: 0, end: 0 });
    }
  });
  it('is the end of a paper with nothing else', () => {
    const document = toDocument(paper);
    expect(firstPlace({ ...document, blocks: document.blocks.slice(0, 1) })).toEqual({ before: null });
  });
});

describe('a picture’s width', () => {
  const widthOf = (width: number, ratio: number) => {
    const document = toDocument(paper);
    const at = document.blocks.findIndex((block) => block.kind === 'text');
    const next = taken(inserted(document, at, { id: 'free:pic', kind: 'image', src: 'data:image/png;base64,iVBORw0KGgo=', width, ratio, align: 'center' } as Block));
    const image = next.freeBlocks?.find((block) => block.id === 'pic');
    return image?.kind === 'image' ? image.width : null;
  };
  it('is a whole one, no taller than a page and no smaller than the paper takes', () => {
    expect(widthOf(41.7, 1)).toBe(42);
    expect(widthOf(100, 2)).toBe(100);
    expect(widthOf(100, 0.5)).toBe(freeImageMaxWidth(0.5));
    expect(freeImageMaxWidth(0.5)).toBeLessThan(100);
    expect(widthOf(2, 1)).toBe(FREE_IMAGE_WIDTH_MIN);
    expect(widthOf(8, 1)).toBe(8);
  });
  it('comes with where it stands on the page', () => {
    const document = toDocument(paper);
    const at = document.blocks.findIndex((block) => block.kind === 'text');
    const shape = { id: 'free:pic', kind: 'image', src: 'data:image/png;base64,iVBORw0KGgo=', width: 20, ratio: 1, align: 'center', inset: { left: 30.25, top: 41.5 } } as Block;
    const next = taken(inserted(document, at, shape));
    expect(next.freeBlocks?.find((block) => block.id === 'pic')).toMatchObject({ inset: { left: 30.25, top: 41.5 } });
    expect(toDocument(next).blocks.find((block) => block.id === 'free:pic')).toEqual(shape);
  });
});
