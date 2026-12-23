import { describe, expect, it } from 'bun:test';
import { distinctNames } from '../../src/shared/fileNames';

describe('file names', () => {
  it('adds what sets files apart only to those sharing a name', () => {
    expect(distinctNames([
      { title: 'Dictée', distinction: '12/11/2026' }, { title: 'Lecture', distinction: '12/11/2026' }, { title: 'Dictée', distinction: '05/01/2027' },
    ])).toEqual(['Dictée (12/11/2026)', 'Lecture', 'Dictée (05/01/2027)']);
    expect(distinctNames([{ title: 'Dictée' }, { title: 'Dictée' }])).toEqual(['Dictée', 'Dictée']);
  });
});
