import { describe, expect, it } from 'bun:test';
import { copyQuestion, createPart, createQuestion, emptyPaper, updateQuestion } from '@/features/Exams/paper/config/examPaperModel';
import { withoutImage, withPrompt } from '@/features/Exams/paper/config/paperEdits';
import { lineAtCaret, movedPictureLine, pictureMoved, pictureUnder, withPictureLine } from '@/features/Exams/paper/config/pictureLine';
import { pictureShape } from '@/features/Exams/paper/config/pictureSize';
import { nativeCss, nativePictures, toNativeDocument } from '@/features/Exams/paper/adapter/nativePrompts';
import { foldNative } from '@/features/Exams/paper/adapter/nativeWords';
import type { ExamPaperQuestion } from '@sms/contracts';

const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/58BAwAI/AL+hc2rNAAAAABJRU5ErkJggg==';
const paperOf = (...questions: ExamPaperQuestion[]) => ({ ...emptyPaper({ language: 'fr' }), parts: [{ ...createPart('Partie', 10, questions), id: 'p' }] });
const image = { src: PIXEL, width: 40 };
const asked = (more = {}) => createQuestion('short_answer', { id: 'q', prompt: 'Un\nDeux\nTrois', image, pictureLine: 0, ...more });
const typed = (question: ReturnType<typeof asked>, prompt: string) => updateQuestion(paperOf(question), 'q', withPrompt(prompt)).parts[0].questions[0];

describe('a picture between two paragraphs of a question', () => {
  it('prints under its paragraph, and where a picture is by itself when it says nothing of use', () => {
    expect(pictureUnder(asked())).toBe(0);
    expect(pictureUnder(asked({ pictureLine: 1 }))).toBe(1);
    // Under the last paragraph, past it, after the answer, with no picture, or among a « label » question's points.
    for (const more of [{ pictureLine: undefined }, { pictureLine: 2 }, { pictureLine: 9 }, { mediaPlace: 'after' as const }, { image: undefined }, { type: 'label' as const }]) expect(pictureUnder(asked(more))).toBeNull();
  });

  it('follows its words, whichever paragraph is typed, added or taken away', () => {
    const at = (after: string, caret?: number) => movedPictureLine('Un\nDeux\nTrois', after, 1, caret);
    expect(at('Un\nDeux mots\nTrois')).toBe(1);
    expect(at('Un\nDeux\nTrois mots')).toBe(1);
    expect(at('Zéro\nUn\nDeux\nTrois')).toBe(2);
    expect(at('Un\nDeux\nTrois\nQuatre')).toBe(1);
    // Enter at the end of the paragraph over it, or in it: over the picture, as in Word. At the start of the one after it: under it.
    expect(at('Un\nDeux\n\nTrois', 7)).toBe(2);
    expect(at('Un\nDe\nux\nTrois', 5)).toBe(2);
    expect(at('Un\nDeux\n\nTrois', 8)).toBe(1);
    // Its paragraph gone, or joined to another.
    expect(at('Un\nTrois')).toBe(0);
    expect(at('UnDeux\nTrois')).toBe(0);
    expect(at('Un\nDeuxTrois')).toBe(1);
    expect(movedPictureLine('Un\nDeux\nTrois', 'Deux\nTrois', 0)).toBe(0);
  });

  it('is put where the caret is, as in Word', () => {
    const at = (caret: number) => lineAtCaret('Un\nDeux\n\nTrois', caret);
    // In a paragraph, under it; at its very start, before it; in an empty one, under that.
    expect([0, 2, 3, 4, 7, 8, 9, 10].map(at)).toEqual([0, 0, 0, 1, 1, 2, 2, 3]);
  });

  it('stays with the question that is typed, copied, or loses it', () => {
    expect(typed(asked(), 'Zéro\nUn\nDeux\nTrois').pictureLine).toBe(1);
    expect(typed(asked({ pictureLine: 1 }), 'Un\nDeuxTrois')).not.toHaveProperty('pictureLine');
    expect(copyQuestion(asked()).pictureLine).toBe(0);
    expect(withoutImage(asked())).not.toHaveProperty('pictureLine');
    const paper = paperOf(asked());
    expect(updateQuestion(paper, 'q', { image: undefined }).parts[0].questions[0]).not.toHaveProperty('pictureLine');
  });

  it('goes up and down a paragraph at a time, to under them all', () => {
    const down = pictureMoved(asked(), 1)!;
    expect(down.pictureLine).toBe(1);
    const last = pictureMoved(down, 1)!;
    expect(last).not.toHaveProperty('pictureLine');
    expect(pictureMoved(last, 1)).toBeNull();
    expect(pictureMoved(last, -1)!.pictureLine).toBe(1);
    expect(pictureMoved(asked(), -1)).toBeNull();
    expect(pictureMoved(asked({ prompt: 'Seul', pictureLine: undefined }), -1)).toBeNull();
    // Placed among the words, it is no longer after the answer.
    expect(withPictureLine(asked({ mediaPlace: 'after' }), 1)).toMatchObject({ pictureLine: 1 });
    expect(withPictureLine(asked({ mediaPlace: 'after' }), 1)).not.toHaveProperty('mediaPlace');
  });

  it('has its room on the sheet, and is no part of the words read back', () => {
    const paper = paperOf(asked({ pictureLine: 1 }));
    expect(nativeCss(paper)).toContain('[data-paragraph="3"]{padding-bottom:calc(min(40%');
    expect(nativePictures(paper)).toContain(PIXEL);
    const { words, document } = foldNative(toNativeDocument(paper));
    expect(words.get('q')).toEqual({ prompt: 'Un\nDeux\nTrois', runs: [], unkept: [] });
    expect(JSON.stringify(document)).not.toContain('school.picture');
    const under = paperOf(asked({ pictureLine: undefined }));
    expect(nativePictures(under)).toBe('');
    expect(nativeCss(under)).not.toContain('--q-pic');
  });

  it('reads a picture’s shape from the start of its file', () => {
    const url = (type: string, bytes: number[]) => `data:image/${type};base64,${Buffer.from(bytes).toString('base64')}`;
    const words = (text: string) => Array.from(text, (letter) => letter.charCodeAt(0));
    expect(pictureShape(url('png', [0x89, ...words('PNG'), 13, 10, 26, 10, 0, 0, 0, 13, ...words('IHDR'), 0, 0, 1, 0, 0, 0, 0, 0x80]))).toBe(2);
    expect(pictureShape(url('jpeg', [0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xc0, 0, 11, 8, 0, 100, 0, 50, 1, 1, 0x11, 0]))).toBe(0.5);
    expect(pictureShape(url('webp', [...words('RIFF'), 0, 0, 0, 0, ...words('WEBPVP8X'), 10, 0, 0, 0, 0, 0, 0, 0, 0x2b, 1, 0, 0x63, 0, 0, 0, 0]))).toBe(3);
    expect(pictureShape('data:image/png;base64,AAAA')).toBeNull();
  });
});
