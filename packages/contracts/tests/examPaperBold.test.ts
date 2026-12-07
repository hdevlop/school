import { describe, expect, it } from 'bun:test';
import { boldPieces, graphemeBounds, tidyBold } from '../src/examPaperBold';

// "كَتَبَ" : each letter carries a fatha (U+064E), a combining mark on the letter before it.
const KATABA = 'كَتَبَ';

describe('graphemeBounds', () => {
  it('keeps an Arabic letter and its diacritics together', () => {
    expect(graphemeBounds(KATABA)).toEqual([0, 2, 4, 6]);
    // Shadda then fatha on one letter, and the superscript alef (U+0670).
    expect(graphemeBounds('رَّهٰ')).toEqual([0, 3, 5]);
  });
});

describe('tidyBold', () => {
  it('moves an edge that falls between a letter and its diacritic onto the whole letter', () => {
    // Start after "ك" but before its fatha: back to the letter. End after "ت": past its fatha.
    expect(tidyBold(KATABA, [{ start: 1, end: 3 }])).toEqual([{ start: 0, end: 4 }]);
  });

  it('keeps runs inside the text, in order, merges overlapping and touching ones, drops empty ones', () => {
    expect(tidyBold('abcdefghij', [
      { start: 8, end: 40 }, { start: 0, end: 2 }, { start: 1, end: 3 }, { start: 3, end: 4 }, { start: 5, end: 5 }, { start: -4, end: 0 },
    ])).toEqual([{ start: 0, end: 4 }, { start: 8, end: 10 }]);
  });

  it('has no runs for an empty text or none given', () => {
    expect(tidyBold('', [{ start: 0, end: 3 }])).toEqual([]);
    expect(tidyBold('abc', undefined)).toEqual([]);
  });

  it('never changes the text', () => {
    const text = 'الرَّبِيعِ';
    expect(text.normalize('NFC')).not.toBe(text);
    const pieces = boldPieces(text, [{ start: 0, end: 4 }]);
    expect(pieces.map((piece) => piece.text).join('')).toBe(text);
  });
});

describe('boldPieces', () => {
  it('cuts the text into its plain and bold pieces', () => {
    expect(boldPieces('un mot gras ici', [{ start: 3, end: 11 }])).toEqual([
      { text: 'un ', bold: false }, { text: 'mot gras', bold: true }, { text: ' ici', bold: false },
    ]);
  });

  it('is one plain piece without runs', () => {
    expect(boldPieces('texte', [])).toEqual([{ text: 'texte', bold: false }]);
  });
});
