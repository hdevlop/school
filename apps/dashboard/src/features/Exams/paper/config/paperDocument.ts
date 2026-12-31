import { EXAM_PAPER_TEXT_SCALE, EXAM_PAPER_TEXT_SIZE_VALUES, type ExamPaperLanguage } from '@sms/contracts';
import { escapePrintHtml } from '@/shared/schoolPrintDocument';
import { LETTERHEAD_CSS, paperFontFaces } from './paperLetterhead';
import { RUNNING_MM } from './paperPage';
import { writingFontFaces } from './writingFonts';
import { BESIDE_ROOM_MM, EXERCISE_NAME, INSTRUCTION, NUMBER_GAP, numberDisc, PLAIN_GAP, PLAIN_INSTRUCTION, PLAIN_LINE_MM, PLAIN_NUMBER, PLAIN_TIGHT, PLAIN_TOP, POINTS_GAP, QUESTION_TOP, SUB_LETTER, subIndent } from './questionHead';

export { MINISTRY_EMBLEM } from './paperLetterhead';

/**
 * The pupil's paper, styled once for the live preview and the print frame:
 * what the teacher sees is what prints. Scoped to `.exam-paper` so it never
 * reaches the rest of the page.
 */

/**
 * A text size as the sheet (`data-size` on `.exam-paper`) or one question
 * (on `.q`) sets it: `--k` scales every size of the questions' words, their
 * numbers, boxes and tables. The letterhead keeps its own sizes. A question
 * set to normal on a larger paper prints at normal size.
 */
const TEXT_SIZE_CSS = EXAM_PAPER_TEXT_SIZE_VALUES
  .map((size) => `.exam-paper[data-size="${size}"],.exam-paper .q[data-size="${size}"]{--k:${EXAM_PAPER_TEXT_SCALE[size]}}`)
  .join('\n');

export const PAPER_CSS = `
.exam-paper{--k:1;--fs:11.5pt;--q-gap:1.5mm;position:relative;width:var(--page-w,210mm);min-height:var(--page-h,297mm);padding:var(--page-top,10mm) var(--page-right,9mm) var(--page-bottom,11mm) var(--page-left,9mm);background:#fff;color:#111;font-family:var(--paper-font,serif);font-size:calc(var(--fs) * var(--k));line-height:1.5;box-sizing:border-box;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.exam-paper[dir="rtl"]{--fs:12.5pt}
/* A mixed paper: an Arabic part reads at the Arabic size on a French paper, and the other way round. */
.exam-paper[dir="ltr"] .part[lang="ar"]{--fs:12.5pt;font-size:calc(var(--fs) * var(--k))}
.exam-paper[dir="rtl"] .part[lang="fr"]{--fs:11.5pt;font-size:calc(var(--fs) * var(--k))}
${TEXT_SIZE_CSS}
/* A question of its own size: its part's normal size (--fs), scaled by its own --k. */
.exam-paper .q[data-size]{font-size:calc(var(--fs) * var(--k))}
/* Spacing: the room between one question and the next, and between lines. */
.exam-paper[data-spacing="compact"]{--q-gap:0.5mm;line-height:1.4}
.exam-paper[data-spacing="airy"]{--q-gap:6mm;line-height:1.7}
.exam-paper *{box-sizing:border-box}
.exam-paper .frame,.exam-page-frame{position:absolute;box-sizing:border-box;inset:5mm;border:2.5pt double #1f2937;border-radius:2mm;pointer-events:none}
/* A thick line reaches no further in than the double one: a page's number stands just past it. */
:is(.exam-paper .frame,.exam-page-frame)[data-frame="thick"]{inset:4.7mm;border:3pt solid #111827;border-radius:0}
:is(.exam-paper .frame,.exam-page-frame)[data-frame="none"]{display:none}

${LETTERHEAD_CSS}

/* Where the pupil writes their name, and the mark. */
.exam-paper .id-strip{display:flex;align-items:stretch;gap:3mm;margin:3mm 0 1mm}
.exam-paper .id-fields{flex:1;display:flex;flex-wrap:wrap;align-items:stretch;gap:2mm 0;border:1pt solid #9ca3af;border-radius:2mm;padding:2.2mm 3.5mm}
.exam-paper .slot{display:flex;align-items:flex-end;gap:1.5mm;flex:1 1 30mm;min-width:0;font-size:10pt}
.exam-paper .slot.wide{flex-basis:70mm;flex-grow:2}
/* Room for the teacher to write the mark. */
.exam-paper .slot + .slot{border-inline-start:1pt solid #9ca3af;margin-inline-start:3mm;padding-inline-start:3mm}
.exam-paper .slot b{white-space:nowrap}
.exam-paper .write{flex:1;border-bottom:0.9pt dotted #374151;min-height:5mm}
.exam-paper .score{display:flex;flex-direction:row;align-items:center;justify-content:center;gap:2.5mm;min-width:46mm;border:1.4pt solid #1f2937;border-radius:2mm;padding:1.2mm 3mm;text-align:center}
.exam-paper .score-label{font-size:10pt;font-weight:700;text-transform:uppercase;letter-spacing:0.4pt;color:#374151}
.exam-paper[dir=rtl] .score-label{letter-spacing:0}
.exam-paper .score-value{display:flex;align-items:flex-end;gap:1.5mm;font-size:11pt;font-weight:700;white-space:nowrap}
.exam-paper .score-value .write{flex:none;width:18mm}

.exam-paper .instruction{font-style:italic;margin:3mm 0 2mm;font-size:calc(10.5pt * var(--k));color:#374151}
.exam-paper .text{border:1pt solid #6b7280;border-radius:2mm;padding:2.5mm 3.5mm;margin-bottom:3mm;background:#fafafa}
.exam-paper .text p{margin:0;text-align:justify;white-space:pre-wrap;line-height:1.65}
.exam-paper b{font-weight:700}
.exam-paper u{text-decoration-thickness:0.9pt;text-underline-offset:2pt}
/* Every fifth line numbered in the margin: blocks five lines (of 1.65 at the text's size) high, the number on the last. */
.exam-paper .text.numbered{position:relative;padding-inline-start:9mm}
.exam-paper .text .line-nos{position:absolute;top:2.5mm;bottom:2.5mm;inset-inline-start:0;width:8mm;overflow:hidden;text-align:center;font-size:0.75em;line-height:2.2em;color:#6b7280}
.exam-paper .text .line-nos span{display:block;box-sizing:border-box;height:11em;padding-top:8.8em}
/* A « mark » question's words on the answer key: underlined or circled, in green. */
.exam-paper .marked{color:#15803d;font-weight:700}
.exam-paper .marked.under{text-decoration:underline;text-decoration-color:#15803d;text-decoration-thickness:1.4pt;text-underline-offset:2.5pt}
.exam-paper .marked.circle{border:1.2pt solid #15803d;border-radius:999px;padding:0 1.2mm;-webkit-box-decoration-break:clone;box-decoration-break:clone}
/* A « classify » question's words, each in its box, above the columns. */
.exam-paper .bank{display:flex;flex-wrap:wrap;justify-content:center;gap:1.5mm 2.5mm;margin:1.5mm 0 0}
.exam-paper .bank span{border:0.9pt solid #374151;border-radius:1mm;padding:0.4mm 2.5mm}

.exam-paper .free-table{margin-bottom:var(--q-gap)}
.exam-paper .free-image{margin:0 0 var(--q-gap);line-height:0}
.exam-paper .free-pic{position:relative;display:inline-block;max-width:100%;vertical-align:top}
.exam-paper .free-pic img{display:block;width:100%;height:auto;max-height:var(--picture-h,250mm);object-fit:contain}
.exam-paper .free-crop{display:block;position:relative;width:100%;overflow:hidden}
/* A picture with the text after it beside it: that text alone, which is at least as tall. */
.exam-paper .free-image[data-over]{float:left;position:relative;z-index:1;width:100%;height:0;margin:0}
/* Behind the words, and still over the page they are on. */
.exam-paper .free-image[data-over=behind]{z-index:-1}
.exam-paper:has(.free-image[data-over=behind]){isolation:isolate}
.exam-paper .free-image[data-wrap]{position:relative;z-index:1;width:var(--wrap-w);margin-bottom:1mm}
.exam-paper .free-image[data-wrap=left]{float:left;margin-right:4mm}
.exam-paper .free-image[data-wrap=right]{float:right;margin-left:4mm}
.exam-paper .free-writing[data-wraps]{min-height:calc(var(--wrap-h) + 1mm)}
.exam-paper .free-writing[data-beside] :is([data-list],[data-points]){display:flow-root}
.exam-paper .free-table table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:10.5pt;line-height:1.4}
.exam-paper .free-table :is(td,th){position:relative;vertical-align:top;padding:1.5mm;height:9mm;border:1px solid #475569;white-space:pre-wrap;overflow-wrap:anywhere}
.exam-paper .free-table th{background:#f1f5f9;font-weight:700}
.exam-paper .free-table [data-continued]{cursor:text}
/* A cell's pictures, over its words or under them, side by side when they fit; a cell of pictures alone is no taller than they are. */
.exam-paper .free-table .cell-pics{line-height:0}
.exam-paper .free-table .cell-pics img{display:inline-block;vertical-align:bottom;max-width:100%;height:auto;margin:0 0.5mm 1mm}
.exam-paper .free-table .cell-words{position:relative}
.exam-paper .free-table .cell-words[data-empty]{height:0;overflow:hidden}
/* A row given a height has it, below the usual one too. */
.exam-paper .free-table tr[data-height] :is(td,th){height:auto}
/* One set at its own place, as Word had it: its rows as its words need, its boxes apart. The same as najm-editor's. */
.exam-paper .free-table[data-placed] table{line-height:1.15}
.exam-paper .free-table[data-placed] :is(td,th){height:auto;border-color:var(--rule);padding:var(--pad) 1.4mm;vertical-align:var(--valign)}
.exam-paper .free-table[data-placed] th{background:transparent}
.exam-paper .free-table[data-boxes]{padding-block:1mm}
.exam-paper .free-table[data-boxes] table{border-collapse:separate;border-spacing:0}
.exam-paper .free-table[data-boxes] td{border:0;position:relative;text-align:center;vertical-align:middle}
.exam-paper .free-table[data-boxes] td::before{content:"";position:absolute;inset:0 13%;border:1px solid #222;border-radius:1.4mm;pointer-events:none}
.exam-paper .free-table[data-boxes=bubble] td::before{inset:0 40%;border-radius:50%}
.exam-paper .free-table[data-boxes=bubble] td::after{content:"";position:absolute;bottom:-1mm;left:44%;width:1.5mm;height:2mm;border-left:1px solid;border-bottom:1px solid;transform:skew(-30deg);background:#fff;pointer-events:none}
/* The lines a table draws: its outside only, those between rows only, or none. */
.exam-paper .free-table table[data-borders=outside]{border:1px solid #475569}
.exam-paper .free-table table:is([data-borders=outside],[data-borders=none]) :is(td,th){border:0}
.exam-paper .free-table table[data-borders=rows] :is(td,th){border-inline:0}
.exam-paper .free-table :is(td,th)[data-selected]{box-shadow:inset 0 0 0 9999px rgb(70 117 169 / 0.16)}
.exam-paper .free-writing{position:relative;margin:0 0 var(--q-gap);min-height:1lh}
.exam-paper .free-copy,.exam-paper [data-writing]{font:inherit;text-align:start;white-space:pre-wrap;overflow-wrap:anywhere;tab-size:4}
.exam-paper [data-paragraph]{position:relative;min-height:1lh}
.exam-paper [data-list]{padding-inline-start:2.8em}
.exam-paper [data-marker]::before{content:attr(data-marker);position:absolute;inset-inline-start:0;text-align:end;width:2.25em;font-variant-numeric:tabular-nums;user-select:none}
.exam-paper [data-paragraph] span{white-space:inherit}
/* A cell's words stand as its column does, and its lists take less room. */
.exam-paper .free-table [data-writing]{text-align:inherit}
.exam-paper .free-table [data-list]{padding-inline-start:1.9em}
.exam-paper .free-table [data-marker]::before{width:1.4em}
/* Words in the middle, or at the line's end: the bullet or the number stays beside them, as Word's does. */
.exam-paper :is([data-list][data-align=center],[data-align=center] [data-list]:not([data-align])){padding-inline-start:0}
.exam-paper :is([data-list][data-align=center],[data-align=center] [data-list]:not([data-align]))[data-marker]::before{position:static;width:auto;margin-inline-end:.5em}
.exam-paper :is([data-list][data-align=right],[data-align=right] [data-list]:not([data-align])):dir(ltr){padding-inline-start:0}
.exam-paper :is([data-list][data-align=right],[data-align=right] [data-list]:not([data-align]))[data-marker]:dir(ltr)::before{position:static;width:auto;margin-inline-end:.5em}
.exam-paper :is([data-list][data-align=left],[data-align=left] [data-list]:not([data-align])):dir(rtl){padding-inline-start:0}
.exam-paper :is([data-list][data-align=left],[data-align=left] [data-list]:not([data-align]))[data-marker]:dir(rtl)::before{position:static;width:auto;margin-inline-end:.5em}
.exam-paper .part{margin-top:3.5mm}
.exam-paper .part h4{margin:0 0 2mm;background:#f3f4f6;border-inline-start:3pt solid #1f2937;border-radius:1mm;padding:1mm 3mm;font-size:calc(11.5pt * var(--k))}
.exam-paper .part h4.topic{background:none;border:0;padding:0;text-align:center;text-decoration:underline;font-size:calc(13pt * var(--k));margin:2mm 0}

/* --q-after: the room a question leaves after it, set on it. */
.exam-paper .q{padding:${QUESTION_TOP} 1.5mm;margin:0 -1.5mm calc(var(--q-gap) + var(--q-after,0mm));border-radius:1.5mm;break-inside:avoid;cursor:pointer;transition:background-color .15s}
.exam-paper .q:hover{background:#f8f1f1}
.exam-paper .q.is-active{background:#fde3e3}
.exam-paper .q-head{display:flex;gap:${NUMBER_GAP};align-items:flex-start}
.exam-paper .num{flex-shrink:0;display:inline-flex;${numberDisc('var(--k)')}}
.exam-paper .prompt{white-space:pre-wrap;flex:1;min-width:0;overflow-wrap:anywhere}
.exam-paper .q-head .prompt::first-line{${INSTRUCTION}}
/* « Exercice 2 : » in place of the number: a line of its own, underlined, the question's words under it. */
.exam-paper .q-head.named{flex-wrap:wrap;row-gap:0}
.exam-paper .num.name{flex:0 0 100%;justify-content:flex-start;min-width:0;height:auto;padding:0;margin:0;background:none;color:inherit;font-size:inherit;${EXERCISE_NAME}}
/* Its title erased: the points, and on screen the place to write one again, stand beside the name; nothing under it. */
.exam-paper .q-head.named.untitled{align-items:baseline;column-gap:0}
.exam-paper .q-head.untitled .num.name{flex:0 0 auto}
/* A sub-question: under its head, set in by the number's width, its letter in place of the number. */
.exam-paper .q.sub{margin-inline-start:calc(${subIndent('var(--k)')} - 1.5mm)}
.exam-paper .num.letter{min-width:0;padding:0;background:none;color:inherit;font-size:inherit;margin-top:0;${SUB_LETTER}}
/* A sub-question's is plain, and so is one under its exercise's name, underlined in its place: the teacher underlines the words they choose. */
.exam-paper.class-test .q:not(.sub) .q-head:not(.named) .prompt::first-line{${PLAIN_INSTRUCTION}}
/* A paper numbered as typed: « 1) », its exercises' names underlined on no band, its instructions as light or bold as they were written, its lines as close as the writing's. */
.exam-paper[data-numbers="plain"] .part{margin-top:2mm}
.exam-paper[data-numbers="plain"] .part h4{margin:0 0 .5mm;padding:0;background:none;border:0;border-radius:0;text-align:start;font-weight:700;text-decoration:underline;font-size:inherit}
/* Inline-block: its marks are not underlined with it. */
.exam-paper[data-numbers="plain"] .part h4 [data-part-points]{display:inline-block}
.exam-paper[data-numbers="plain"] .q{padding-block:${PLAIN_TOP} 0}
/* No more room between questions than between two lines of the writing they were, unless the paper is set airy. */
.exam-paper[data-numbers="plain"]:not([data-spacing="airy"]) .q{margin-bottom:calc(0.5mm + var(--q-after,0mm))}
.exam-paper[data-numbers="plain"] .q-head{gap:${PLAIN_GAP}}
.exam-paper[data-numbers="plain"] .num:not(.letter){display:block;min-width:0;height:auto;margin:0;padding:0;background:none;color:inherit;font-size:inherit;line-height:inherit;${PLAIN_NUMBER}}
.exam-paper[data-numbers="plain"] .q:not(.sub) .q-head .prompt::first-line,.exam-paper[data-numbers="plain"] .q-head .prompt::first-line{font-weight:inherit;text-decoration:none}
.exam-paper[data-numbers="plain"] .lines{margin-top:0;padding-inline-start:0}
.exam-paper[data-numbers="plain"] .line{height:${PLAIN_LINE_MM}mm;padding-bottom:0}
/* The first line to answer on, from the last word to the end of its line: dots that take no room, cut there (linesBeside). */
.exam-paper .pl.beside{overflow-x:clip;padding-top:${BESIDE_ROOM_MM}mm}
/* The number too, where that line is the first: level with its words. */
.exam-paper .q-head:not(.named):has(.pl.beside:first-child)>.num{translate:0 ${BESIDE_ROOM_MM}mm}
.exam-paper[data-numbers="plain"][data-spacing="compact"] :is(.q,.part h4){line-height:${PLAIN_TIGHT.line}}
.exam-paper[data-numbers="plain"][data-spacing="compact"] .pl.beside{padding-top:${PLAIN_TIGHT.besideRoom}mm}
.exam-paper[data-numbers="plain"][data-spacing="compact"] .q-head:not(.named):has(.pl.beside:first-child)>.num{translate:0 ${PLAIN_TIGHT.besideRoom}mm}
.exam-paper .beside-dots{display:inline-block;width:0;margin-inline-start:1.5mm;font-weight:400;white-space:nowrap;text-decoration:none;color:#555;user-select:none}
/* Inline-block: a class test's underlined first line leaves its points plain. */
.exam-paper .pts{display:inline-block;margin-inline-start:${POINTS_GAP};font-weight:700;white-space:nowrap}

.exam-paper .choices{display:flex;flex-wrap:wrap;gap:1.5mm 7mm;margin:1.2mm 0 0;padding-inline-start:7.6mm}
.exam-paper .box{display:inline-flex;align-items:center;justify-content:center;width:calc(3.8mm * var(--k));height:calc(3.8mm * var(--k));border:0.9pt solid #111;border-radius:0.6mm;margin-inline-end:1.5mm;vertical-align:-0.6mm;font-size:calc(8.5pt * var(--k));line-height:1}
.exam-paper .box.ok{border-color:#15803d;color:#15803d;font-weight:700}
.exam-paper .lines{margin-top:0.5mm;padding-inline-start:7.6mm}
.exam-paper .line{height:7.5mm;border-bottom:0.9pt dotted #555;color:#15803d;font-weight:700;display:flex;align-items:flex-end;padding-bottom:0.5mm}
/* Seyès ruling, in the colours of the school's exercise books: a blue heavy line to write on, three fine green ones, blue squares, a red margin. */
.exam-paper .seyes{margin-top:1.5mm;padding-inline-start:7.6mm}
.exam-paper .srow{position:relative}
.exam-paper .srow-lines{display:block}
.exam-paper .q[dir="rtl"] .srow-lines{transform:scaleX(-1)}
/* An answer area under free writing: the writing's width, no question number to stand past; mirrored on an Arabic paper. */
.exam-paper .free-lines{margin:0 0 var(--q-gap)}
/* An instruction worth points: its points at the line's end, as a question's, outside the typed text. */
.exam-paper [data-points]{position:relative;padding-inline-end:14mm}
.exam-paper [data-points]::after{content:attr(data-points);position:absolute;top:0;inset-inline-end:0;font-weight:700;font-style:normal;white-space:nowrap}
.exam-paper .free-lines .lines,.exam-paper .free-lines .seyes{padding-inline-start:0}
.exam-paper[dir="rtl"] .free-lines .srow-lines{transform:scaleX(-1)}
.exam-paper .free-box{box-sizing:border-box;margin-top:1.5mm;border:0.9pt solid #374151;border-radius:1.5mm}
.exam-paper .srow-lines .sf{stroke:#7ccf95;stroke-width:0.3pt}
.exam-paper .srow-lines .sv{stroke:#7f9be0;stroke-width:0.4pt}
.exam-paper .srow-lines .sh{stroke:#2f62c8;stroke-width:0.7pt}
.exam-paper .srow-lines .sm{stroke:#e23b3b;stroke-width:0.8pt}
/* The answer key's words on the first heavy line, past the margin. */
.exam-paper .srow-text{position:absolute;bottom:0.5mm;inset-inline-start:17mm;inset-inline-end:0;color:#15803d;font-weight:700;line-height:1.1}
.exam-paper .seyes.large .srow-text{inset-inline-start:25mm}
/* A gap as long as the paper's dots, never wider than its line: a line of 100 dots is a full line, not one past the frame. */
.exam-paper .blank{display:inline-block;box-sizing:border-box;min-width:min(100%,max(24mm,calc(var(--room,0) * 0.6em)));max-width:100%;border-bottom:0.9pt dotted #000;height:1em;line-height:1em;white-space:nowrap}
/* Empty or answered, a blank is the same line: a character of no width gives an empty one the text's baseline too, so an answer is written on its dots, as by hand, and moves neither them nor the line. */
.exam-paper .blank:not(.box)::before{content:"\\200b"}
.exam-paper .blank.filled{padding:0 1.5mm;text-align:center;color:#15803d;font-weight:700}
.exam-paper .key{color:#15803d;font-weight:700;margin-top:0.8mm;padding-inline-start:7.6mm;white-space:pre-wrap}
.exam-paper .key-inline{color:#15803d;font-weight:700}
.exam-paper .pl{display:block}
.exam-paper .math-line{text-align:center;margin:1.2mm 0;font-weight:700;font-size:calc(11.5pt * var(--k));unicode-bidi:isolate}
/* A calculation that is the question itself sits beside its number, on the paper's side. */
.exam-paper .math-line.lead{margin:0;text-align:left}
.exam-paper .q[dir=rtl] .math-line.lead{text-align:right}
/* In a fill-in question a calculation is one item among others: left to right, but on the paper's side and in the same weight. */
.exam-paper .math-line.flat{margin:0;text-align:left;font-weight:400}
.exam-paper .q[dir=rtl] .math-line.flat{text-align:right}
.exam-paper .frac{display:inline-flex;flex-direction:column;align-items:center;vertical-align:middle;font-size:0.82em;line-height:1.1;margin:0 0.6mm}
.exam-paper .frac > span:first-child{border-bottom:0.8pt solid currentColor;padding:0 0.6mm}
.exam-paper .m-hide{font-size:0;line-height:0}
.exam-paper .m-root{display:inline-block;border-top:0.8pt solid currentColor;padding-top:0.2mm;margin-inline-start:0.2mm;line-height:1.15;vertical-align:baseline}
.exam-paper .m-tall{display:inline-block;transform:scaleY(1.9);transform-origin:50% 62%}
.exam-paper .m-ltr{direction:ltr;unicode-bidi:isolate-override}
.exam-paper sup,.exam-paper sub{font-size:0.7em;line-height:0}
.exam-paper .ops{display:grid;gap:3mm;margin:2mm 0 1mm;padding-inline-start:7.6mm}
.exam-paper .op{border:0.9pt solid #6b7280;border-radius:1.5mm;padding:0 2.5mm 2mm;break-inside:avoid}
.exam-paper .op-head{padding:1.6mm 0;border-bottom:0.9pt solid #6b7280;margin:0 -2.5mm;padding-inline:2.5mm;font-weight:700;font-size:calc(11pt * var(--k));text-align:left;white-space:nowrap;overflow:hidden}
.exam-paper .op-line{height:6.5mm;border-bottom:0.8pt dotted #6b7280}
.exam-paper .figure,.exam-paper .chart{display:flex;justify-content:center;margin:2mm 0;break-inside:avoid}
.exam-paper .figure svg,.exam-paper .chart svg{max-width:100%;max-height:var(--picture-h,250mm);height:auto;overflow:visible}
.exam-paper .figure .edge{fill:none;stroke:#374151;stroke-width:0.06}
.exam-paper .figure .sq{stroke:#b8bec8;stroke-width:0.035}
.exam-paper .figure .axis{stroke:#111;stroke-width:0.13}
.exam-paper .figure .shape{fill:none;stroke:#111;stroke-width:0.09;stroke-linejoin:round;stroke-linecap:round}
.exam-paper .figure .dot{fill:#111}
.exam-paper .figure .label{font:700 0.72px Arial,sans-serif;fill:#111}
.exam-paper .figure .shape.key{stroke:#15803d}
.exam-paper .figure .label.key,.exam-paper .figure .dot.key{fill:#15803d}
/* 1 cm squares: the same strokes on paper as on 5 mm squares. */
.exam-paper .figure.cm .edge{stroke-width:0.03}.exam-paper .figure.cm .sq{stroke-width:0.0175}.exam-paper .figure.cm .axis{stroke-width:0.065}.exam-paper .figure.cm .shape{stroke-width:0.045}
.exam-paper .chart .tick{stroke:#d1d5db;stroke-width:0.25}
.exam-paper .chart .base{stroke:#111;stroke-width:0.4}
.exam-paper .chart .bar{fill:#4b5563}
.exam-paper .chart .bar.key{fill:#15803d;fill-opacity:.35;stroke:#15803d;stroke-width:0.3}
.exam-paper .chart-data{width:auto;margin:2mm auto 0;table-layout:auto}
.exam-paper .chart-data th,.exam-paper .chart-data td{height:7mm;padding:1mm 4mm}
.exam-paper .q-pic{display:flex;justify-content:center;margin:2mm 0 1mm;white-space:normal}
.exam-paper .q-media-after{padding-inline-start:7mm}
.exam-paper .q-pic > span{display:block;max-width:100%}
.exam-paper .q-pic img{display:block;width:100%;height:auto}
.exam-paper .q-pic > .shape-figure{display:block;max-width:100%;max-height:var(--picture-h,250mm);height:auto;overflow:visible}
.exam-paper .chart .value{font:3px Arial,sans-serif;fill:#374151}
.exam-paper .chart .name{font:700 3.2px Arial,sans-serif;fill:#111}
.exam-paper .dots{color:#4b5563;letter-spacing:0.5pt}
.exam-paper .sentences{margin:1.2mm 0 0;padding-inline-start:7.6mm;list-style:none}
.exam-paper .sentences li{margin-bottom:0.8mm}
.exam-paper .sentences b{display:inline-block;min-width:5mm}
.exam-paper .sentences.numbered .num-box{display:inline-block;min-width:8mm;font-weight:700;text-align:center;border-bottom:0.9pt dotted #111;margin-inline-end:1.5mm}
.exam-paper .order{padding-inline-start:7.6mm;margin-top:1mm}
.exam-paper .order .fill{display:inline-block;min-width:30mm;border-bottom:0.9pt dotted #000;color:#15803d;font-weight:700}
.exam-paper .match{display:grid;gap:2.5mm;margin:2mm 0 0;padding-inline:7.6mm}
.exam-paper .match-row{display:grid;grid-template-columns:1fr 4mm 20mm 4mm 1fr;align-items:center;font-weight:700}
.exam-paper .match-dot{width:2mm;height:2mm;border-radius:50%;background:#111;justify-self:center}
.exam-paper .match-dot+.match-dot{grid-column:4}
.exam-paper .match-left{text-align:end}
.exam-paper .match-right{text-align:start}
.exam-paper .match-table td{text-align:center;font-weight:700}
/* A matching side that is a picture: about 2 cm high, its words (if any) under it; rows with pictures stand further apart. */
.exam-paper .match.pics{gap:3.5mm}
.exam-paper .m-pic{display:inline-flex;flex-direction:column;align-items:center;gap:1mm;vertical-align:middle;max-width:100%}
.exam-paper .m-pic img{display:block;height:20mm;width:auto;max-width:40mm;object-fit:contain}
.exam-paper .match-table .m-pic img{height:17mm}
.exam-paper .key-pic{display:inline-block;height:7mm;width:auto;vertical-align:middle}
/* Pictures to tick or colour: each picture with its box and words centred under it. */
.exam-paper .choices.pics{gap:3mm 6mm;align-items:flex-end}
.exam-paper .choices.pics > span{display:inline-flex;flex-direction:column;align-items:center;gap:1.2mm;text-align:center;max-width:44mm}
.exam-paper .choices.pics img,.exam-paper .choices.pics .no-pic{display:block;height:24mm;width:auto;max-width:44mm;object-fit:contain}
.exam-paper .choices.pics .no-pic{width:24mm}
.exam-paper .fill-table{border-collapse:collapse;width:100%;margin:2mm 0 0;font-size:calc(11pt * var(--k));table-layout:fixed}
.exam-paper .fill-table th,.exam-paper .fill-table td{border:0.9pt solid #374151;padding:1.6mm 2mm;text-align:center;height:9mm}
.exam-paper .fill-table th{font-weight:700;background:#f3f4f6}
.exam-paper .fill-table .key-cell{color:#15803d;font-weight:700}
.exam-paper .fill-table .blank{min-width:max(8mm,calc(var(--room,0) * 0.6em))}
.exam-paper .blank.box{box-sizing:content-box;min-width:6mm;height:6mm;border:0.9pt solid #000;border-radius:0.6mm;vertical-align:-1.4mm;padding:0 0.8mm;line-height:6mm}
.exam-paper .blank.box.filled{height:6mm}
.exam-paper .transform{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2mm 6mm;margin-top:1.5mm;padding-inline-start:7.6mm}
.exam-paper .transform.wide{grid-template-columns:minmax(0,1fr)}
.exam-paper .transform .tr{display:flex;gap:2mm;align-items:baseline;min-width:0}
.exam-paper .transform .example{grid-column:1/-1}
.exam-paper .transform .arrow{color:#4b5563}
/* A « label » question: the picture, its numbered points, and a line to name each one. */
.exam-paper .pic{display:flex;justify-content:center;margin:2mm 0 1mm}
.exam-paper .pic-frame{position:relative;max-width:100%}
.exam-paper .pic-frame img{display:block;width:100%;height:auto}
.exam-paper .pic-pt,.exam-paper .pic-no{display:inline-flex;align-items:center;justify-content:center;min-width:5mm;height:5mm;padding:0 0.8mm;border:1pt solid #111;border-radius:999px;background:#fff;color:#111;font:700 8.5pt/1 Arial,sans-serif}
.exam-paper .pic-pt{position:absolute;transform:translate(-50%,-50%)}
.exam-paper .pic-names{list-style:none;margin:1.5mm 0 0;padding-inline-start:7.6mm;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1.5mm 6mm}
.exam-paper .pic-names li{display:flex;align-items:flex-end;gap:2mm;min-width:0}
.exam-paper .pic-names .write{min-height:6.5mm;color:#15803d;font-weight:700;padding-bottom:0.5mm;display:flex;align-items:flex-end}
/* A problem: each of its questions above a box, Opérations beside Réponse. */
.exam-paper .problem{display:grid;gap:2.5mm;margin-top:1.5mm;padding-inline-start:7.6mm}
.exam-paper .pb-q{margin:0 0 1mm}
.exam-paper .problem .key{padding-inline-start:0}
.exam-paper .pb-box{display:grid;grid-template-columns:minmax(0,3fr) minmax(0,2fr);border:0.9pt solid #374151;border-radius:1.5mm;overflow:hidden;break-inside:avoid}
.exam-paper .pb-col + .pb-col{border-inline-start:0.9pt solid #374151}
.exam-paper .pb-head{display:block;text-align:center;font-weight:700;font-size:calc(10pt * var(--k));background:#f3f4f6;border-bottom:0.9pt solid #374151;padding:0.6mm 2mm}
.exam-paper .pb-line{height:7.5mm;margin:0 2.5mm}
.exam-paper .reply .pb-line{border-bottom:0.8pt dotted #6b7280;color:#15803d;font-weight:700;display:flex;align-items:flex-end;padding-bottom:0.5mm}
/* The answer key's answer, on the first line, may take more than one. */
.exam-paper .reply .pb-line.filled{height:auto;min-height:7.5mm;white-space:pre-wrap;overflow-wrap:anywhere}
.exam-paper .reply .pb-line:last-child{margin-bottom:1.5mm}
.exam-paper .empty{color:#6b7280;text-align:center;margin-top:35mm;font-style:italic;font-size:11pt}
.exam-paper .tf-list{list-style:none;margin:1.5mm 0 0;padding-inline-start:7.6mm;display:grid;gap:1.6mm}
.exam-paper .tf-list li{display:flex;align-items:baseline;justify-content:space-between;gap:4mm}
/* One statement to a line: the boxes in one column, just after the longest statement. A browser without subgrids keeps them at the line's end. */
@supports (grid-template-columns:subgrid){
.exam-paper .tf-list:not(.cols){grid-template-columns:minmax(min-content,max-content) max-content;column-gap:4mm}
.exam-paper .tf-list:not(.cols) li{display:grid;grid-column:1/-1;grid-template-columns:subgrid}
}
/* A question's items several to a line (perLine): its list as a grid of --cols columns, read row by row, after the lists' own layouts. */
.exam-paper .cols{display:grid;grid-template-columns:repeat(var(--cols),minmax(0,1fr));column-gap:6mm}
.exam-paper .choices.cols{align-items:baseline}
.exam-paper .choices.pics.cols{justify-items:center;align-items:end}
.exam-paper .tf-list.cols{column-gap:8mm}
/*
 * A picture after its sentence, a question's pictures in one column: the words take at least 60 % of the line, so a
 * short sentence keeps its picture near. The instruction's picture stands at its end and the lines under it run
 * beside it, as a Word paper sets « لعب [picture] » over « نحن ..... ».
 */
.exam-paper .pl.has-pic{display:flex;align-items:center;gap:4mm;margin:0.8mm 0}
.exam-paper .pl.has-pic .pl-text{flex:0 1 auto;min-width:60%}
.exam-paper .line-pic{flex-shrink:0;display:block;height:14mm;width:auto;max-width:32mm;object-fit:contain}
.exam-paper .pl.has-pic.first{display:block;margin:0}
.exam-paper .pl.has-pic.first .line-pic{float:inline-end;margin-inline-start:4mm;margin-bottom:1mm}
/* A picture beside a true/false statement or a row to transform, after its words. */
.exam-paper .row-pic{display:inline-block;height:12mm;width:auto;max-width:28mm;object-fit:contain;vertical-align:middle;margin-inline:2mm}
.exam-paper .transform .tr:has(.row-pic){align-items:center}
.exam-paper .tf-boxes{display:flex;gap:5mm;white-space:nowrap;flex-shrink:0}
.exam-paper > .frame + .part,.exam-paper > .frame + .part > :first-child{margin-top:0}
.exam-paper .page-no{position:absolute;inset-inline:0;bottom:6mm;text-align:center;font-size:8.5pt;line-height:1;color:#4b5563}
/* The lines that run on the pages, in the margins: at the top after the first page, which has the school's header, and at the foot. */
.exam-paper :is(.run-head,.run-foot){position:absolute;left:var(--page-left,9mm);right:var(--page-right,9mm);font-size:8.5pt;line-height:1.25;color:#4b5563;overflow-wrap:anywhere;pointer-events:none}
.exam-paper .run-head{top:${RUNNING_MM.top}mm;text-align:center}
.exam-paper .run-foot{bottom:${RUNNING_MM.bottom}mm;display:flex;align-items:flex-end;justify-content:space-between;gap:4mm}
.exam-paper .run-foot > :first-child{min-width:0}
.exam-paper .run-foot .run-no{flex-shrink:0}
`;

/**
 * The print frame's document: the preview's sheets, each one A4 page with its
 * own frame, without the editor's highlight or zoom. The page has no margin
 * of its own: the sheet's padding is its margin, as on screen.
 */
export function paperPrintHtml(paper: HTMLElement, options: { title: string; language: ExamPaperLanguage; origin: string }) {
  const copy = paper.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('.is-active').forEach((element) => element.classList.remove('is-active'));
  // A field still open on the paper prints as its text.
  copy.querySelectorAll('[contenteditable]').forEach((element) => element.removeAttribute('contenteditable'));
  // A picture or an answer area chosen on the paper prints as itself, not as a control.
  copy.querySelectorAll('.free-pic, .free-lines').forEach((element) => {
    for (const name of ['tabindex', 'role', 'aria-label', 'aria-pressed', 'data-selected']) element.removeAttribute(name);
  });
  copy.querySelectorAll('[data-spanned]').forEach((element) => element.removeAttribute('data-spanned'));
  // What the screen shows only to type it in (a reading text added empty, a new part's title) is not printed.
  copy.querySelectorAll('[data-screen-only]').forEach((element) => element.remove());
  copy.removeAttribute('style');
  const dir = options.language === 'ar' ? 'rtl' : 'ltr';
  const orientation = copy.querySelector('.exam-paper[data-orientation="landscape"]') ? 'landscape' : 'portrait';
  return `<!doctype html><html lang="${options.language}" dir="${dir}"><head><meta charset="utf-8"><title>${escapePrintHtml(options.title)}</title><style>
${paperFontFaces(options.origin)}
${writingFontFaces(options.origin)}
html,body{margin:0;background:#fff}
@page{size:A4 ${orientation};margin:0}
${PAPER_CSS}
.exam-paper{break-after:page}
.exam-paper:last-child{break-after:auto}
.exam-paper .q{cursor:auto}.exam-paper .q:hover{background:none}
</style></head><body>${copy.outerHTML}</body></html>`;
}
