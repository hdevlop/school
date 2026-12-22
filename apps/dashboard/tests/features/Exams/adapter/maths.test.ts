import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { leftToRight as theirLeftToRight, mathExpressions as theirExpressions, mathTokens as theirTokens } from 'najm-editor';
import { leftToRight, mathExpressions, mathTokens } from '@/features/Exams/paper/config/writingMath';
import { EXPRESSIONS } from '../baseline/papers';

/**
 * Step E10b of the reusable editor plan begins here: before any caller of
 * School's maths is sent to `najm-editor`, the installed package must read
 * every recorded expression with the same tokens and offsets as School's own.
 */
const recorded = JSON.parse(readFileSync(join(import.meta.dir, '../baseline/expected/maths.json'), 'utf8')) as { text: string }[];
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

describe('najm-editor reads School’s maths as School does', () => {
  it('has every recorded expression', () => {
    expect(recorded.map((item) => item.text)).toEqual([...EXPRESSIONS]);
  });

  for (const text of EXPRESSIONS) {
    it(`the same tokens, expressions and left-to-right runs: ${JSON.stringify(text)}`, () => {
      const ours = { text, tokens: mathTokens(text), expressions: mathExpressions(text), leftToRight: leftToRight(text) };
      const theirs = { text, tokens: theirTokens(text), expressions: theirExpressions(text), leftToRight: theirLeftToRight(text) };
      expect(plain(theirs)).toEqual(plain(ours));
      expect(plain(theirs) as unknown).toEqual(recorded.find((item) => item.text === text));
    });
  }
});
