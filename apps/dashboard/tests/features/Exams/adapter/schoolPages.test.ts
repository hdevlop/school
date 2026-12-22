import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SchoolBlocks, schoolPages } from '../../../../src/features/Exams/paper/adapter/schoolExtensions';
import { toOutput, type OutputAudience } from '../../../../src/features/Exams/paper/adapter/toOutput';
import { BASELINE } from '../baseline/papers';

const LABELS = { header: 'h', text: 't', part: 'p', question: 'q', answerArea: 'a' };
const { paper } = BASELINE.old;
function copy(audience: OutputAudience) {
  const output = toOutput(paper, audience, { canSeeKey: true });
  if (output.status !== 'done') throw new Error('refused');
  return { output, pages: schoolPages(output, LABELS) };
}

describe('one copy of a paper is drawn from its own output alone', () => {
  // scripts/test-exam-print.mjs prints both in a browser, the other copy chosen meanwhile.
  test('whatever paper the page around it shows', () => {
    const [pupil, key] = [copy('pupil'), copy('key')];
    const drawn = (one: typeof pupil, around: typeof pupil) => {
      const block = one.pages.value.blocks.find((item) => item.id === 'q:o-short')!;
      if (block.kind !== 'extension') throw new Error('not a School block');
      const { render } = one.pages.extensions.find((extension) => extension.type === block.type)!;
      return renderToStaticMarkup(createElement(SchoolBlocks, { value: around.output, children: render!({ block, data: block.data, mode: 'print', selected: false, update: () => false, language: 'fr' }) }));
    };
    expect(drawn(pupil, key)).not.toContain('secret-ancien');
    expect(drawn(pupil, key)).toBe(drawn(pupil, pupil));
    expect(drawn(key, pupil)).toContain('secret-ancien');
  });
});
