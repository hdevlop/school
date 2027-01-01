/** The Ministry of Education's emblem, shared with the Massar and competency documents. */
export const MINISTRY_EMBLEM = '/images/massar/ministry.png';

/**
 * The exam's header, on its papers and on the lists printed for it (the
 * candidates' list), so both open the same way. Scoped to `.exam-paper`.
 */
export const LETTERHEAD_CSS = `/* The letterhead: the Ministry's emblem, what the paper is, the school. */
.exam-paper .lh{display:grid;grid-template-columns:38mm minmax(0,1fr) 38mm;align-items:center;gap:4mm;padding-bottom:2.5mm;border-bottom:2.4pt double #1f2937}
.exam-paper .lh-side{display:flex;flex-direction:column;align-items:center;gap:1mm;text-align:center;min-width:0}
.exam-paper .ministry{width:36mm;max-height:25mm;object-fit:contain}
.exam-paper .school-logo{max-width:30mm;max-height:20mm;object-fit:contain}
.exam-paper .lh-note{font-size:8.5pt;color:#374151;line-height:1.3;overflow-wrap:anywhere}
.exam-paper .lh-note.school{font-weight:700;color:#111}
.exam-paper .lh-title{display:flex;flex-direction:column;align-items:center;gap:1.2mm;text-align:center;min-width:0}
.exam-paper .pill{display:inline-block;white-space:nowrap;border:1pt solid #1f2937;border-radius:999px;padding:0.6mm 4mm;font-size:9.5pt;font-weight:700;background:#f3f4f6}
.exam-paper .lh-title h2{margin:0.5mm 0 0;font-size:17pt;line-height:1.2;font-weight:700;letter-spacing:0.2pt}
.exam-paper .lh-title h3{margin:0;font-size:12.5pt;font-weight:700;color:#374151}
.exam-paper .official{display:flex;flex-direction:column;font-size:13pt;line-height:1.5;font-weight:700}
.exam-paper .chips{display:flex;flex-wrap:wrap;justify-content:center;gap:1.2mm 2mm;margin-top:0.5mm}
.exam-paper .chips span{font-size:8.5pt;border-radius:1.2mm;background:#f3f4f6;padding:0.3mm 2.2mm;color:#1f2937}`;

/** The app's fonts, from the copies in public/fonts/app the print frame can reach. */
export function paperFontFaces(origin: string) {
  const fonts = `${origin}/fonts/app/`;
  return `@font-face{font-family:PaperLatin;src:url('${fonts}Lora.woff2') format('woff2');font-weight:400 700;font-display:block}
@font-face{font-family:PaperArabic;src:url('${fonts}NotoNaskhArabic-400.woff2') format('woff2');font-weight:400;font-display:block;unicode-range:U+0600-06FF,U+0750-077F,U+0870-08FF,U+FB50-FDFF,U+FE70-FEFF,U+200C-200E}
@font-face{font-family:PaperArabic;src:url('${fonts}NotoNaskhArabic-700.woff2') format('woff2');font-weight:700;font-display:block;unicode-range:U+0600-06FF,U+0750-077F,U+0870-08FF,U+FB50-FDFF,U+FE70-FEFF,U+200C-200E}
:root{--paper-font:PaperArabic,PaperLatin,serif}`;
}
