'use client';

import { createContext, useContext, type CSSProperties, type ReactNode } from 'react';
import { EXAM_PAPER_TEXT_SCALE, type ExamPaper } from '@sms/contracts';
import type { EditorExtension, ExtensionViewProps } from 'najm-editor/react';
import { PaperBlock } from '@/features/Exams/paper/components/PaperPreview';
import { formatPoints, partLanguage, showsPoints } from '@/features/Exams/paper/config/examPaperModel';
import { PAPER_LABELS } from '@/features/Exams/paper/config/paperLabels';
import { BLOCK } from '@/features/Exams/paper/config/paperPages';
import { BLOCK_ID, SCHOOL_TYPES } from './schoolHost';

/** What School's blocks are drawn from: the paper as its audience gets it (toOutput), and the school's emblems. */
export type SchoolBlocksSource = { paper: ExamPaper; showKey: boolean; logo?: string | null; ministry?: string | null };

const Source = createContext<SchoolBlocksSource | null>(null);

/**
 * The paper School's blocks draw in the editor or its pages below it. The
 * extensions stay the same list from one render to the next, as najm-editor
 * asks; what changes is the paper they read here.
 */
export function SchoolBlocks({ value, children }: { value: SchoolBlocksSource; children: ReactNode }) {
  return <Source.Provider value={value}>{children}</Source.Provider>;
}

/** The paper's own block a School block of the document stands for, as `data-block` names it. */
export function paperBlockOf({ block, data }: Pick<ExtensionViewProps, 'block' | 'data'>): string | null {
  const field = (name: string) => (data && typeof data === 'object' && !Array.isArray(data) && typeof data[name] === 'string' ? data[name] as string : null);
  switch (block.type) {
    case SCHOOL_TYPES.header: return BLOCK.header;
    case SCHOOL_TYPES.text: return BLOCK.text;
    case SCHOOL_TYPES.part: { const id = field('partId'); return id ? BLOCK.part(id) : null; }
    case SCHOOL_TYPES.question: { const id = field('questionId'); return id ? BLOCK.question(id) : null; }
    case SCHOOL_TYPES.answerArea: return block.id.startsWith(BLOCK_ID.free) ? BLOCK.lines(block.id.slice(BLOCK_ID.free.length)) : null;
    default: return null;
  }
}

/**
 * A School block as the paper prints it. A copy pasted in the editor names
 * the part or question it was copied from (`from`) until the paper takes it
 * with ids of its own: it draws as that one meanwhile.
 */
function SchoolBlock(props: ExtensionViewProps) {
  const source = useContext(Source);
  const own = paperBlockOf(props);
  if (!source || !own) return null;
  const from = props.data && typeof props.data === 'object' && !Array.isArray(props.data) && typeof props.data.from === 'string' ? props.data.from : null;
  const block = from && props.block.type === SCHOOL_TYPES.part ? BLOCK.part(from) : from && props.block.type === SCHOOL_TYPES.question ? BLOCK.question(from) : own;
  return <PaperBlock paper={source.paper} block={block} showKey={source.showKey} logo={source.logo} ministry={source.ministry} />;
}

const render = (props: ExtensionViewProps) => <SchoolBlock {...props} />;

/** The paper's own line heights, by its spacing (PAPER_CSS: `.exam-paper[data-spacing]`). */
const LINE_HEIGHT = { compact: 1.4, normal: 1.5, airy: 1.7 } as const;

/**
 * The words of the editor's writing as the paper writes its own where nothing
 * else is said: its font, its size in its language (11.5 points, 12.5 in
 * Arabic) at the paper's text size, its line height at its spacing. Set on
 * the editor or its pages (`style`), as najm-editor's `--ne-*` reads them.
 */
export function schoolPageStyle({ language, header }: Pick<ExamPaper, 'language' | 'header'>): CSSProperties {
  const size = (language === 'ar' ? 12.5 : 11.5) * EXAM_PAPER_TEXT_SCALE[header.textSize ?? 'normal'];
  return { '--ne-font': 'var(--paper-font, serif)', '--ne-size': `${Math.round(size * 1000) / 1000}pt`, '--ne-line-height': String(LINE_HEIGHT[header.spacing ?? 'normal']) } as CSSProperties;
}

/** What each School block is called in the editor (`examPaper.editorBlocks`), in the language of its own words. */
export type SchoolBlockLabels = Record<'header' | 'text' | 'part' | 'question' | 'answerArea', string>;

/** School's blocks for najm-editor: each drawn by the paper's own renderer. Keep the list from one render to the next (useMemo on the labels). */
export function schoolExtensions(labels: SchoolBlockLabels): EditorExtension[] {
  return (Object.keys(labels) as (keyof SchoolBlockLabels)[]).map((kind) => ({ type: SCHOOL_TYPES[kind], label: labels[kind], render }));
}

/**
 * A written instruction's points as the paper prints them at the end of its
 * first line, « (2p) », in its part's language, for najm-editor to draw
 * (`paragraphMark`); none where the paper hides its points. Keep the function
 * from one render to the next (useMemo on the paper).
 */
export function schoolParagraphMark(paper: ExamPaper) {
  if (!showsPoints(paper)) return undefined;
  const partOf = new Map((paper.freeBlocks ?? []).map((block) => [`${BLOCK_ID.free}${block.id}`, paper.parts.find((part) => part.id === block.partId)]));
  return (annotations: { readonly [type: string]: unknown }, { blockId }: { blockId: string }) => {
    const value = annotations[SCHOOL_TYPES.points];
    if (typeof value !== 'number' || !value) return undefined;
    const part = partOf.get(blockId);
    const language = part ? partLanguage(part, paper.language) : paper.language;
    return `(${PAPER_LABELS[language].points(formatPoints(value, language))})`;
  };
}
