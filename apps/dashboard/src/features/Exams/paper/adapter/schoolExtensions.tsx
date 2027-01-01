'use client';

import { createContext, useContext, useEffect, type CSSProperties, type ReactNode } from 'react';
import { useTranslation } from 'najm-i18n/react';
import { EXAM_PAPER_TEXT_SCALE, FREE_LINES, type ExamPaper } from '@sms/contracts';
import type { EditorExtension, ExtensionTool, ExtensionViewProps, NDocumentPagesProps } from 'najm-editor/react';
import { LinesGrip } from '@/features/Exams/paper/components/blockDrag';
import { PaperBlock, type LiveBlock } from '@/features/Exams/paper/components/PaperPreview';
import { formatPoints, languageInPart, partLanguage, showsPoints } from '@/features/Exams/paper/config/examPaperModel';
import { PAPER_LABELS } from '@/features/Exams/paper/config/paperLabels';
import { pageSetup, type PageFrame } from '@/features/Exams/paper/config/paperPage';
import { WRITING_FONTS } from '@/features/Exams/paper/config/writingFonts';
import { writtenFont } from '@/features/Exams/paper/config/writtenFont';
import { BLOCK } from '@/features/Exams/paper/config/paperPages';
import { askId } from './nativeWords';
import { BLOCK_ID, SCHOOL_TYPES, schoolHost } from './schoolHost';
import type { PaperOutput } from './toOutput';

/** What School's blocks are drawn from: the paper as its audience gets it (toOutput), and the school's emblems. */
export type SchoolBlocksSource = { paper: ExamPaper; showKey: boolean; logo?: string | null; ministry?: string | null };

/** While a teacher writes: what the blocks' own texts and clicks do, and who is told which block is selected alone. */
export type LiveSource = SchoolBlocksSource & { live?: LiveBlock; onSelected?: (block: string, selected: boolean) => void };

const Source = createContext<LiveSource | null>(null);

/**
 * The paper School's blocks draw in the editor below it, as it is now: the
 * extensions stay the same list while the teacher writes, as najm-editor
 * asks, and what changes is the paper they read here. For writing only: a
 * copy for the pupils or a key is drawn and printed from `schoolPages`.
 */
export function SchoolBlocks({ value, children }: { value: LiveSource; children: ReactNode }) {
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
 * the part or question it was copied from (`from`): it draws as that one
 * until the paper has it, with ids of its own.
 */
function SchoolBlock({ source, live, measured, ...props }: ExtensionViewProps & { source: SchoolBlocksSource | null; live?: LiveBlock; measured?: boolean }) {
  const own = paperBlockOf(props);
  if (!source || !own) return null;
  const known = (id: string) => source.paper.parts.some((part) => BLOCK.part(part.id) === id || part.questions.some((question) => BLOCK.question(question.id) === id));
  const from = !known(own) && props.data && typeof props.data === 'object' && !Array.isArray(props.data) && typeof props.data.from === 'string' ? props.data.from : null;
  const block = from && props.block.type === SCHOOL_TYPES.part ? BLOCK.part(from) : from && props.block.type === SCHOOL_TYPES.question ? BLOCK.question(from) : own;
  return <PaperBlock paper={source.paper} block={block} showKey={source.showKey} logo={source.logo} ministry={source.ministry} live={from ? undefined : live} measured={measured} />;
}

function LiveSchoolBlock(props: ExtensionViewProps) {
  const source = useContext(Source);
  const own = paperBlockOf(props);
  const writing = props.mode === 'edit';
  const tell = writing && props.selected ? source?.onSelected : undefined;
  useEffect(() => {
    if (!tell || !own) return;
    tell(own, true);
    return () => tell(own, false);
  }, [own, tell]);
  // Where the pages are measured, a block is as it shows on the sheet: the question chosen takes its tools' room there too.
  const drawn = <SchoolBlock {...props} source={source} live={source?.live} measured={!writing} />;
  return writing && props.block.type === SCHOOL_TYPES.answerArea ? <LiveLines {...props}>{drawn}</LiveLines> : drawn;
}
/** Answer lines while they are written: chosen, their lower edge is pulled for more or fewer, one drag one step. */
function LiveLines({ data, selected, update, children }: ExtensionViewProps & { children: ReactNode }) {
  const { t } = useTranslation();
  const lines = data as { count: number; ruling: string };
  return (
    <div data-lines="" style={{ position: 'relative' }}>
      {children}
      {selected && (
        <span contentEditable={false}>
          <LinesGrip count={lines.count} min={FREE_LINES.min} max={FREE_LINES.max} label={t('examPaper.move.lines')} onCount={(count, drag) => { update({ ...lines, count }, drag); }} />
        </span>
      )}
    </div>
  );
}
const live = (props: ExtensionViewProps) => <LiveSchoolBlock {...props} />;

/** The paper's own line heights, by its spacing (PAPER_CSS: `.exam-paper[data-spacing]`). */
const LINE_HEIGHT = { compact: 1.4, normal: 1.5, airy: 1.7 } as const;
/** The room under each block of a tight paper (PAPER_CSS: `--q-gap`); at the others, the editor's own. */
const TIGHT_GAP = { '--ne-gap': '0.5mm' };

/**
 * The words of the editor's writing as the paper writes its own where nothing
 * else is said: its font, its size in its language (11.5 points, 12.5 in
 * Arabic) at the paper's text size, its line height at its spacing. Set on
 * the editor or its pages (`style`), as najm-editor's `--ne-*` reads them.
 */
export function schoolPageStyle(paper: ExamPaper): CSSProperties {
  const { language, header } = paper;
  const written = writtenFont(paper);
  const size = (language === 'ar' ? 12.5 : 11.5) * EXAM_PAPER_TEXT_SCALE[header.textSize ?? 'normal'];
  return { '--ne-font': written ? WRITING_FONTS[written].stack : 'var(--paper-font, serif)', '--ne-size': `${Math.round(size * 1000) / 1000}pt`, '--ne-line-height': String(LINE_HEIGHT[header.spacing ?? 'normal']), ...(header.spacing === 'compact' ? TIGHT_GAP : {}) } as CSSProperties;
}

/** What each School block is called in the editor (`examPaper.editorBlocks`), in the language of its own words. */
export type SchoolBlockLabels = Record<'header' | 'text' | 'part' | 'question' | 'answerArea', string>;

/**
 * School's own tab of the ribbon (`examPaper.ribbon.assessment`), always there: what the paper has as an assessment.
 * The chosen question's tools are on it, first. A document of another kind has no such tab.
 */
export const ASSESSMENT_TAB = { id: 'assessment', key: 'host:assessment' } as const;

/** The ribbon's tools of each School block: to put one on the paper, and what is done with the one selected. */
export type SchoolBlockTools = Partial<Record<keyof SchoolBlockLabels, readonly ExtensionTool[]>>;

const extensionsOf = (labels: SchoolBlockLabels, render: EditorExtension['render'], tools: SchoolBlockTools = {}): EditorExtension[] =>
  (Object.keys(labels) as (keyof SchoolBlockLabels)[]).map((kind) => ({ type: SCHOOL_TYPES[kind], label: labels[kind], render, tools: tools[kind], ...(kind === 'question' ? { tab: ASSESSMENT_TAB.key } : {}) }));

/** School's blocks for the editor a teacher writes in, drawn from `SchoolBlocks`. Keep the list from one render to the next (useMemo on the labels and the tools). */
export const schoolExtensions = (labels: SchoolBlockLabels, tools?: SchoolBlockTools) => extensionsOf(labels, live, tools);

/**
 * A written instruction's points as the paper prints them at the end of its
 * first line, « (2p) », in its part's language, for najm-editor to draw
 * (`paragraphMark`); none where the paper hides its points. Keep the function
 * from one render to the next (useMemo on the paper).
 */
export function schoolParagraphMark(paper: ExamPaper) {
  if (!showsPoints(paper)) return undefined;
  // In the language its part is written in; a question's own words, in the question's.
  const written = new Map(paper.parts.map((part) => [part.id, partLanguage(part, paper.language)]));
  const languages = new Map([
    ...(paper.freeBlocks ?? []).map((block) => [`${BLOCK_ID.free}${block.id}`, written.get(block.partId ?? '')] as const),
    ...paper.parts.flatMap((part) => part.questions.map((question, at) => [askId(question.id), languageInPart(part, at, written.get(part.id)!)] as const)),
  ]);
  return (annotations: { readonly [type: string]: unknown }, { blockId }: { blockId: string }) => {
    const value = annotations[SCHOOL_TYPES.points];
    // Given by its own words, they are read there. A question worth nothing on purpose says so.
    if (typeof value !== 'number' || annotations[SCHOOL_TYPES.written]) return undefined;
    const language = languages.get(blockId) ?? paper.language;
    return `(${PAPER_LABELS[language].points(formatPoints(value, language))})`;
  };
}

const FRAMES = {
  usual: () => <div className="exam-page-frame" data-frame="usual" aria-hidden />,
  thick: () => <div className="exam-page-frame" data-frame="thick" aria-hidden />,
  none: undefined,
} satisfies Record<PageFrame, NDocumentPagesProps['decoratePage']>;
/** The border the paper prints around each of its pages, for najm-editor to draw (`decoratePage`), the same function while it is the same; none when the paper has none. */
export const schoolPageFrame = ({ header }: Pick<ExamPaper, 'header'>) => FRAMES[pageSetup(header).frame];

/** All that draws and prints one copy of a paper, for `NDocumentPages` or an editor that only reads. */
export type SchoolPages = Required<Pick<NDocumentPagesProps, 'value' | 'host' | 'extensions' | 'style'>> & Pick<NDocumentPagesProps, 'paragraphMark' | 'decoratePage'>;

/**
 * One copy of a paper, for its audience, from one `toOutput`: its document,
 * its blocks and its marks hold the same paper, and read nothing else.
 * najm-editor keeps them together from the moment a print is asked, so
 * choosing the other copy then, or while the preview is open, changes nothing
 * on paper: the pupils' copy can never be drawn with the key's paper. Keep it
 * from one render to the next (useMemo on the output and the labels).
 */
export function schoolPages(output: Extract<PaperOutput, { status: 'done' }>, labels: SchoolBlockLabels, emblems: Pick<SchoolBlocksSource, 'logo' | 'ministry'> = {}): SchoolPages {
  const source: SchoolBlocksSource = { ...emblems, paper: output.paper, showKey: output.showKey };
  return {
    value: output.document, host: schoolHost, style: schoolPageStyle(output.paper),
    extensions: extensionsOf(labels, (props) => <SchoolBlock {...props} source={source} />),
    paragraphMark: schoolParagraphMark(output.paper), decoratePage: schoolPageFrame(output.paper),
  };
}
