import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkDocument } from 'najm-editor';
import { documentBlockId, paperBlockId, schoolHost } from '@/features/Exams/paper/adapter/schoolHost';
import { applyDocumentChange } from '@/features/Exams/paper/adapter/applyDocumentChange';
import { selectionOf, spanOf, wholeBlock } from '@/features/Exams/paper/adapter/places';
import { toDocument } from '@/features/Exams/paper/adapter/toDocument';
import { BASELINE } from '../baseline/papers';

const recorded = (name: string) => JSON.parse(readFileSync(join(import.meta.dir, `../baseline/expected/mapping/${name}.json`), 'utf8')) as { document: unknown };
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

describe('a paper as najm-editor’s document', () => {
  it('keeps original IDs through selection, navigation and editing when block names need encoding', () => {
    const paper = structuredClone(BASELINE.old.paper);
    const part = paper.parts[0];
    part.id = 'أ'.repeat(24);
    part.questions[0].id = 'مرحبا';
    part.questions[1].id = 'épreuve 2';
    const document = toDocument(paper);
    expect(checkDocument(document, schoolHost)).toEqual([]);
    const id = documentBlockId('q:مرحبا');
    expect(paperBlockId(id)).toBe('q:مرحبا');
    expect(document.blocks.some((item) => item.id === id)).toBe(true);
    expect(spanOf(document, paper, wholeBlock(id))?.anchor.key).toBe('q:مرحبا');
    expect(selectionOf(document, paper, { partId: part.id, beforeQuestionId: 'مرحبا', start: 0, end: 0 })).toEqual({ before: id });
    expect(selectionOf(document, paper, { partId: null, beforeQuestionId: null, start: 0, end: 0 })).toEqual({ before: documentBlockId(`part:${part.id}`) });
    const from = { paper, owner: 'exams:old' };
    const result = applyDocumentChange(from, { from, document: { ...document, page: { ...document.page, orientation: 'landscape' } } });
    expect(result.status).toBe('done');
    if (result.status === 'done') expect(result.paper.parts).toEqual(paper.parts);
  });

  for (const [name, { paper }] of Object.entries(BASELINE)) {
    it(`is what the baseline recorded, and a document the installed editor accepts: ${name}`, () => {
      const document = toDocument(paper);
      expect(plain(document)).toEqual(recorded(name).document as never);
      expect(checkDocument(document, schoolHost)).toEqual([]);
    });
  }
});
