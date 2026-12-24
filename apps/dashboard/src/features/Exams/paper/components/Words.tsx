'use client';

import { createContext, Fragment, useContext, type CSSProperties, type ReactNode } from 'react';
import { EXAM_PAPER_TEXT_SCALE, lookPieces, questionRuns, type ExamPaperQuestion, type WritingRun, type WritingStyle } from '@sms/contracts';
import { HIGHLIGHT_CSS } from '../config/writingColors';
import { WRITING_FONTS } from '../config/writingFonts';
import { SCRIPT_SCALE, SCRIPT_SHIFT, decorationOf } from '../config/writingLayout';
import { MathText } from './PaperMath';

/** Words' own look as the browser draws it, in free writing and in a question alike: typed, measured and printed the same. */
export const lookCss = (run: WritingStyle): CSSProperties => {
  const scale = run.script ? SCRIPT_SCALE : 1;
  return {
    fontWeight: run.bold ? 700 : undefined, fontStyle: run.italic ? 'italic' : undefined,
    textDecoration: decorationOf(run),
    fontSize: run.pt ? `${run.pt * scale}pt` : run.size ? EXAM_PAPER_TEXT_SCALE[run.size] * scale + 'em' : run.script ? `${scale}em` : undefined,
    fontFamily: run.font ? WRITING_FONTS[run.font].stack : undefined,
    color: run.color ? `#${run.color}` : undefined,
    backgroundColor: run.highlight ? HIGHLIGHT_CSS[run.highlight] : undefined,
    // Moved, not set on another line: the line keeps its height, and the pages their breaks.
    ...(run.script ? { position: 'relative' as const, top: SCRIPT_SHIFT[run.script], lineHeight: 0 } : {}),
  };
};

/**
 * A piece in its look: a plain `<b>`, `<i>` or `<u>` sets no direction of its
 * own, so a run beside a comma or a year reads in the text's order; the rest
 * is around them, for the line under the words to take their colour.
 */
export function inLook(style: WritingStyle | null, shown: ReactNode, key: number) {
  if (!style) return <Fragment key={key}>{shown}</Fragment>;
  const { bold, italic, underline, ...rest } = style;
  let styled = shown;
  if (underline) styled = <u>{styled}</u>;
  if (italic) styled = <i>{styled}</i>;
  if (bold) styled = <b>{styled}</b>;
  return Object.keys(rest).length ? <span key={key} style={lookCss(rest)}>{styled}</span> : <Fragment key={key}>{styled}</Fragment>;
}

/** Around a question as it is drawn, wherever: whose texts `Words` prints. */
const QuestionContext = createContext<ExamPaperQuestion | null>(null);
export const QuestionWords = QuestionContext.Provider;
export const useQuestionWords = () => useContext(QuestionContext);

/** The runs of a text of the question around, by its name (paperTexts). */
export function useLook(at: string | undefined): WritingRun[] {
  const question = useContext(QuestionContext);
  return question && at ? questionRuns(question, at) : [];
}

/**
 * A text of the question around, `at` its name, in its look. `math`: its
 * fractions stacked, or an operation's signs too; absent, as it is typed.
 */
export function Words({ at, text, math }: { at: string; text: string; math?: 'text' | 'operation' }) {
  const runs = useLook(at);
  const shown = text.trim();
  const drawn = (piece: string) => (math ? <MathText text={piece} operation={math === 'operation'} /> : piece);
  if (!runs.length) return <>{drawn(shown)}</>;
  return <>{lookPieces(shown, text.length - text.trimStart().length, runs).map((piece, index) => inLook(piece.style, drawn(piece.text), index))}</>;
}

/** The same in a drawing (SVG): the letters take the colour, there is no highlight. */
export function DrawnWords({ at, text }: { at: string; text: string }) {
  const runs = useLook(at);
  if (!runs.length) return <>{text}</>;
  return <>{lookPieces(text, 0, runs).map(({ text: piece, style }, index) => {
    if (!style) return <tspan key={index}>{piece}</tspan>;
    const { fontWeight, fontStyle, textDecoration, fontFamily } = lookCss(style);
    return <tspan key={index} style={{ fontWeight, fontStyle, textDecoration, fontFamily, fill: style.color ? `#${style.color}` : undefined }}>{piece}</tspan>;
  })}</>;
}
