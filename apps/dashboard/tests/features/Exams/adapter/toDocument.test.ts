import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkDocument } from 'najm-editor';
import { schoolHost } from '@/features/Exams/paper/adapter/schoolHost';
import { toDocument } from '@/features/Exams/paper/adapter/toDocument';
import { BASELINE } from '../baseline/papers';

const recorded = (name: string) => JSON.parse(readFileSync(join(import.meta.dir, `../baseline/expected/mapping/${name}.json`), 'utf8')) as { document: unknown };
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

describe('a paper as najm-editor’s document', () => {
  for (const [name, { paper }] of Object.entries(BASELINE)) {
    it(`is what the baseline recorded, and a document the installed editor accepts: ${name}`, () => {
      const document = toDocument(paper);
      expect(plain(document)).toEqual(recorded(name).document as never);
      expect(checkDocument(document, schoolHost)).toEqual([]);
    });
  }
});
