import type { WritingFont } from '@sms/contracts';

/** The fonts the app sends for free writing, from the copies in public/fonts it already serves (their licences beside them). */
const SENT = '/fonts/assessment-planning/';

/**
 * Each font a teacher can choose: the name Word gives it (the Word copy
 * writes it), the computer's own font of that name, and what draws it where
 * the computer lacks it: a font the app sends where there is one of the same
 * kind, else the browser's. Arabic words always fall back to the paper's
 * Naskh, which a Latin font lacks.
 */
export const WRITING_FONTS: Readonly<Record<WritingFont, { word: string; local?: string; sent?: string; stack: string }>> = {
  times: { word: 'Times New Roman', local: 'Times New Roman', stack: '"Times New Roman", Tinos, "Liberation Serif", Times, PaperArabic, serif' },
  arial: { word: 'Arial', local: 'Arial', sent: 'Carlito', stack: 'Arial, Arimo, "Liberation Sans", Helvetica, WritingCarlito, PaperArabic, sans-serif' },
  calibri: { word: 'Calibri', local: 'Calibri', sent: 'Carlito', stack: 'Calibri, WritingCarlito, PaperArabic, sans-serif' },
  comic: { word: 'Comic Sans MS', local: 'Comic Sans MS', sent: 'Kalam', stack: '"Comic Sans MS", WritingKalam, PaperArabic, cursive' },
  handwriting: { word: 'Kalam', sent: 'Kalam', stack: 'WritingKalam, PaperArabic, cursive' },
  traditionalArabic: { word: 'Traditional Arabic', local: 'Traditional Arabic', stack: '"Traditional Arabic", PaperArabic, serif' },
  ruqaa: { word: 'Aref Ruqaa', sent: 'Aref Ruqaa', stack: 'WritingRuqaa, PaperArabic, serif' },
};

/**
 * The fonts the app sends, for the print frame (`origin`, the print's) and
 * the screen, which also needs the paper's Naskh under the name the print
 * frame gives it (`paperArabic`).
 */
export function writingFontFaces(origin = '', paperArabic = false) {
  const at = `${origin}${SENT}`;
  const naskh = paperArabic
    ? `@font-face{font-family:PaperArabic;src:url('${origin}/fonts/app/NotoNaskhArabic-400.woff2') format('woff2');font-weight:400;font-display:swap;unicode-range:U+0600-06FF,U+0750-077F,U+0870-08FF,U+FB50-FDFF,U+FE70-FEFF,U+200C-200E}
@font-face{font-family:PaperArabic;src:url('${origin}/fonts/app/NotoNaskhArabic-700.woff2') format('woff2');font-weight:700;font-display:swap;unicode-range:U+0600-06FF,U+0750-077F,U+0870-08FF,U+FB50-FDFF,U+FE70-FEFF,U+200C-200E}
`
    : '';
  return `${naskh}@font-face{font-family:WritingCarlito;src:url('${at}Carlito-Regular.ttf') format('truetype');font-weight:400;font-display:swap}
@font-face{font-family:WritingCarlito;src:url('${at}Carlito-Bold.ttf') format('truetype');font-weight:700;font-display:swap}
@font-face{font-family:WritingKalam;src:url('${at}Kalam-Regular.ttf') format('truetype');font-weight:400;font-display:swap}
@font-face{font-family:WritingRuqaa;src:url('${at}ArefRuqaa-Regular.ttf') format('truetype');font-weight:400;font-display:swap}`;
}

/** Word's font names back to the paper's, for a Word file read: the paper's own two (the Word copy's defaults) are not a choice. */
export function writingFontOf(name: string | undefined): WritingFont | undefined {
  if (!name) return undefined;
  // Word's headings are in Calibri's light weight, which the paper draws as Calibri.
  const wanted = name.trim().toLowerCase().replace(/^calibri light$/u, 'calibri');
  return (Object.keys(WRITING_FONTS) as WritingFont[]).find((font) => WRITING_FONTS[font].word.toLowerCase() === wanted && font !== 'times');
}

const SAMPLE = { latin: 'mmmmmmmmmmlli WQ', arabic: 'بسم الله الرحمن' } as const;

/**
 * Whether this computer has the font itself: its words drawn in it are not as
 * wide as in each of two fallbacks. A font the app sends needs no check;
 * one the computer lacks says what draws it here instead.
 */
export function localFontMissing(font: WritingFont): boolean {
  const { local } = WRITING_FONTS[font];
  if (!local || typeof document === 'undefined') return false;
  const context = document.createElement('canvas').getContext('2d');
  if (!context) return false;
  const sample = font === 'traditionalArabic' ? SAMPLE.arabic : SAMPLE.latin;
  return ['monospace', 'serif'].every((fallback) => {
    context.font = `40px ${fallback}`;
    const plain = context.measureText(sample).width;
    context.font = `40px "${local}", ${fallback}`;
    return context.measureText(sample).width === plain;
  });
}
