'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type Ref } from 'react';
import { flushSync } from 'react-dom';
import {
  ArrowDown, ArrowUp, BookmarkPlus, BookOpenText, ChevronDown, Copy, FileCheck2, FileDown, FileText, FileUp, ImagePlus, Info, Keyboard, LayoutTemplate, ListChecks, ListTree, NotebookPen, PenLine, SpellCheck2, SquareCheckBig, Plus, Link2, Minus, MoveDown, MoveUp, Printer, Rows3, Send, Shapes, Sigma, Trash2,
} from 'lucide-react';
import { cn, NButton, useMediaQuery } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { FREE_LINES, FREE_LINES_RULING_VALUES, type ExamPaper, type FreeLinesRuling } from '@sms/contracts';
import type { ExtensionTool, NDocumentEditorProps } from 'najm-editor/react';
import type { SchoolBlockTools } from '../adapter/schoolExtensions';
import { BLOCK_ID, SCHOOL_TYPES } from '../adapter/schoolHost';
import { findQuestion, moveQuestionBy, paperKeyCount } from '../config/examPaperModel';
import { moveFreeLines } from '../config/freeLines';
import { BLOCK, sliceKey } from '../config/paperPages';
import type { useExamPaperEditor } from '../hooks/useExamPaperEditor';
import type { LinesCommand } from './FreeLines';
import { BackLink, PaperStatusBadge, PaperTitle, SaveState } from './BuilderHeader';
import { PaperDocument, type PaperDocumentHandle } from './PaperDocument';
import type { LiveBlock } from './PaperPreview';
import type { SheetClipboard } from './sheetClipboard';
import { ReviewChip } from './PaperStatusBar';
import { PrintItems, StripMenu } from './PaperRibbon';
import { Tool, TOOL } from './paperTools';
import { ASIDE_PX, type PreviewPanelProps } from './PreviewPanel';

/** What is done with the chosen question, as its tools on the builder's own paper do. */
export type QuestionActions = {
  onEdit: () => void; onMove: (delta: -1 | 1) => void; onDuplicate: () => void; onSaveToBank: () => void; onDelete: () => void;
};

/**
 * Narrower than this, najm-editor has its tools at its foot, as on a phone
 * (its own COMPACT_PX). Its Home tools there are its own alone (0.4.0): the
 * host's go with what is inserted, which shows them.
 */
const FOOT_PX = 600;

/** What is done with the words or the things selected on the sheet, and with the answer lines chosen there. */
export type WritingActions = { onConvert: () => void; onKeep: () => void; onPoints: () => void; onEquation: () => void; onLines: (id: string, command: LinesCommand) => void };

type Props = Omit<PreviewPanelProps, 'numbers' | 'paperRef' | 'find' | 'onSelectQuestion' | 'onPages' | 'onPageCount'> & {
  /** The paper's owner as its undo steps name it: `exams:<id>`. */
  documentId: string;
  editor: ReturnType<typeof useExamPaperEditor>;
  describe: (written: ExamPaper) => ExamPaper;
  handle: Ref<PaperDocumentHandle>;
  onPages: (pages: string[][]) => void;
  /** A click on a question: chosen, and its form beside the paper where there is room. */
  onSelectQuestion: (questionId: string) => void;
  /** The question chosen on the sheet, by a click or the keys; null once none is. No form is opened. */
  onChoose: (questionId: string | null) => void;
  /** Given while a question is chosen. */
  question: QuestionActions | null;
  writing: WritingActions | null;
  /** Parts and questions copied, cut and pasted whole; none to read. */
  clipboard?: SheetClipboard;
};

const QUESTION = 'q:';
const LINES = BLOCK.lines('');
/** The keys of answer lines chosen, as on the builder's own paper; Delete and Escape are the editor's. */
const LINES_KEYS: Record<string, LinesCommand> = { '+': 'more', '=': 'more', '-': 'fewer', Enter: 'exit' };
/** The app's own colours for the editor's tools, in either theme; the sheet stays white. */
const EDITOR_COLORS = {
  '--ne-accent': 'var(--primary)', '--ne-surface': 'var(--card)', '--ne-text': 'var(--foreground)', '--ne-border': 'var(--border)', '--ne-muted': 'var(--muted-foreground)', '--ne-field': 'var(--background)',
  '--ne-desk': 'color-mix(in srgb, var(--muted) 94%, var(--foreground))',
} as CSSProperties;
/**
 * The ribbon's words a little smaller and its style tiles narrower, so that
 * more groups of Accueil stay open before any folds; the title gives way at its
 * end, never on both sides.
 */
const EDITOR_FIT = '[&_.ne-ribbon]:text-[13px] [&_.ne-tiles_button]:min-w-15! [&_.ne-tiles_button]:px-1.5! [&_.ne-group]:px-1.5! [&_.ne-title>*]:min-w-0! [&_.ne-title>*]:shrink! [&_.ne-title>*]:px-0!';
/** Mathematics as najm-editor draws it in the writing. */
const DRAWN_MATH = '.ne-frac, .ne-root, sup, sub';

/**
 * The paper in najm-editor, in the builder: the same panels, dialogs, undo
 * steps and saving as `PreviewPanel` around another sheet (E11 of the
 * reusable editor plan, step 3). The editor writes the words between the
 * questions; a question, a part's title and the reading text are typed where
 * they stand by the paper's own fields, and set in the builder's panel.
 */
export function DocumentPanel({
  documentId, editor, describe, handle, paper, activeQuestionId, showKey, onShowKeyChange, onSelectQuestion, onChoose, question, writing, clipboard, onPrint, onExport, exportKey, onPages, logo, ministry, onShortcuts, summary, file, edit, aside,
}: Props) {
  const { t } = useTranslation();
  const root = useRef<HTMLElement>(null);
  const large = useMediaQuery('(min-width: 1280px)');
  // The room of the panel over the sheets, and whether the editor's tools are at its foot.
  const [room, setRoom] = useState({ top: 0, bottom: 0, foot: false });

  // The tools' names and icons are the list the editor keeps; what they do is this render's.
  const act = useRef({ edit, question, writing, onChoose, showKey, onShowKeyChange });
  useLayoutEffect(() => { act.current = { edit, question, writing, onChoose, showKey, onShowKeyChange }; });
  const { latest } = editor;
  const { foot } = room;
  const planOpen = edit?.panel === 'plan';
  const tools = useMemo((): SchoolBlockTools => {
    const icon = (Icon: typeof Plus) => <Icon className="size-4" aria-hidden />;
    const chosen = (state: Parameters<ExtensionTool['run']>[1]) => {
      const { extension } = state;
      return extension?.type === SCHOOL_TYPES.question ? (extension.data as { questionId: string }).questionId : null;
    };
    const place = (state: Parameters<ExtensionTool['run']>[1]) => { const id = chosen(state); return id ? findQuestion(latest(), id) : null; };
    const insert = (id: string, label: string, Icon: typeof Plus, run: () => void, enabled?: ExtensionTool['enabled']): ExtensionTool => ({ id, label, icon: icon(Icon), run, enabled });
    // The question selected on the sheet, whether or not the panel still shows it.
    const onQuestion = (id: string, label: string, Icon: typeof Plus, run: (now: typeof act.current) => void, enabled?: ExtensionTool['enabled'], tab: ExtensionTool['tab'] = 'selected'): ExtensionTool => ({
      id, label, icon: icon(Icon), tab, enabled,
      run: (_editor, state) => {
        const questionId = chosen(state);
        if (!questionId) return;
        flushSync(() => act.current.onChoose(questionId));
        run(act.current);
      },
    });
    const canMove = (delta: -1 | 1): ExtensionTool['enabled'] => (state) => { const id = chosen(state); return Boolean(id && moveQuestionBy(latest(), id, delta) !== latest()); };
    // The answer lines selected on the sheet.
    const area = ({ extension }: Parameters<ExtensionTool['run']>[1]) => (extension?.type === SCHOOL_TYPES.answerArea
      ? { ...(extension.data as { count: number; ruling: FreeLinesRuling; keep?: true }), id: extension.blockId.slice(BLOCK_ID.free.length) } : null);
    type Area = NonNullable<ReturnType<typeof area>>;
    const onLines = (command: LinesCommand, label: string, Icon: typeof Plus | null, can: (lines: Area) => boolean = () => true, on?: (lines: Area) => boolean): ExtensionTool => ({
      id: command, label, icon: Icon ? icon(Icon) : undefined, tab: 'selected',
      enabled: (state) => { const lines = area(state); return Boolean(lines && can(lines)); },
      pressed: on && ((state) => { const lines = area(state); return Boolean(lines && on(lines)); }),
      run: (_editor, state) => { const lines = area(state); if (lines) act.current.writing?.onLines(lines.id, command); },
    });
    const writingTab = foot ? 'insert' : 'home';
    // Accueil's own, as on the builder's ribbon; at the foot, Insertion and the strip have them.
    const home = (...own: ExtensionTool[]): ExtensionTool[] => (foot ? [] : own.map((tool) => ({ ...tool, tab: 'home' })));
    return {
      question: [
        insert('add', t('examPaper.toolbar.question'), Plus, () => act.current.edit?.onInsert()),
        onQuestion('sub', t('examPaper.ribbon.addSub'), ListTree, (now) => now.edit?.onAddSub(), (state) => Boolean(chosen(state)), 'insert'),
        ...home(insert('homeAdd', t('examPaper.toolbar.question'), Plus, () => act.current.edit?.onInsert())),
        {
          id: 'points', label: t('examPaper.marks.add'), icon: icon(SquareCheckBig), tab: writingTab, run: () => act.current.writing?.onPoints(),
          enabled: ({ selection }) => Boolean(selection && 'start' in selection && !selection.cell),
          pressed: ({ text }) => Boolean(text?.paragraph.annotations?.[SCHOOL_TYPES.points]),
        },
        { id: 'convert', label: t('examPaper.ribbon.convert'), icon: icon(ListChecks), tab: writingTab, run: () => act.current.writing?.onConvert(), enabled: ({ selection }) => Boolean(selection && 'start' in selection && !selection.cell) },
        { id: 'keep', label: t('examPaper.reuse.short'), icon: icon(BookmarkPlus), tab: writingTab, run: () => act.current.writing?.onKeep(), enabled: ({ selection }) => Boolean(selection) },
        ...home(
          { ...insert('key', t('examPaper.preview.answerKey'), FileCheck2, () => act.current.onShowKeyChange(!act.current.showKey)), pressed: () => showKey },
          { ...insert('plan', t('examPaper.panel.plan'), ListTree, () => act.current.edit?.onPlan()), pressed: () => planOpen },
        ),
        { ...insert('equation', t('examPaper.math.equation'), Sigma, () => act.current.writing?.onEquation(), ({ selection }) => Boolean(selection && !('anchor' in selection))), shortcut: 'Alt+=' },
        insert('recognise', t('examPaper.exercises.action'), ListChecks, () => act.current.edit?.onRecognise?.()),
        onQuestion('edit', t('examPaper.onPaper.edit'), PenLine, (now) => now.question?.onEdit()),
        onQuestion('up', t('examPaper.onPaper.moveUp'), ArrowUp, (now) => now.question?.onMove(-1), canMove(-1)),
        onQuestion('down', t('examPaper.onPaper.moveDown'), ArrowDown, (now) => now.question?.onMove(1), canMove(1)),
        onQuestion('copy', t('examPaper.actions.duplicate'), Copy, (now) => now.question?.onDuplicate()),
        onQuestion('picture', t('examPaper.insert.picture'), ImagePlus, (now) => now.edit?.onInsertPicture()),
        onQuestion('shape', t('examPaper.insert.shape'), Shapes, (now) => now.edit?.onInsertShape(), (state) => { const at = place(state); return Boolean(at && at.question.type !== 'label'); }),
        onQuestion('bank', t('examPaper.bank.save'), BookmarkPlus, (now) => now.question?.onSaveToBank()),
        onQuestion('delete', t('examPaper.actions.deleteQuestion'), Trash2, (now) => now.question?.onDelete()),
      ],
      part: [insert('add', t('examPaper.part.addPart'), Rows3, () => act.current.edit?.onAddPart())],
      text: [insert('add', t('examPaper.toolbar.addText'), BookOpenText, () => act.current.edit?.onAddText?.(), () => latest().text.none)],
      answerArea: [
        insert('add', t('examPaper.answer.label'), NotebookPen, () => act.current.edit?.onLines()),
        onLines('fewer', t('examPaper.answer.fewer'), Minus, ({ count }) => count > FREE_LINES.min),
        onLines('more', t('examPaper.answer.more'), Plus, ({ count }) => count < FREE_LINES.max),
        ...FREE_LINES_RULING_VALUES.map((ruling) => onLines(ruling, t(ruling === 'box' ? 'examPaper.answer.box' : `examPaper.question.rulings.${ruling}`), null, undefined, (lines) => lines.ruling === ruling)),
        onLines('keep', t('examPaper.answer.keep'), Link2, undefined, ({ keep }) => keep === true),
        onLines('up', t('examPaper.answer.up'), MoveUp, ({ id }) => Boolean(moveFreeLines(latest(), id, 'up'))),
        onLines('down', t('examPaper.answer.down'), MoveDown, ({ id }) => Boolean(moveFreeLines(latest(), id, 'down'))),
        onLines('exit', t('examPaper.answer.exit'), ArrowDown),
        onLines('remove', t('examPaper.answer.remove'), Trash2),
      ],
    };
  }, [foot, latest, planOpen, showKey, t]);

  const checks = edit?.review?.checks;
  const flags = useMemo(() => {
    const marks = new Map<string, 'fix' | 'key'>();
    for (const issue of checks ?? []) {
      if (issue.kind === 'question') marks.set(issue.questionId, 'fix');
      else if (issue.kind === 'key' && !marks.has(issue.questionId)) marks.set(issue.questionId, 'key');
    }
    return marks;
  }, [checks]);
  // What the paper's own fields do; without its `writing`, which is the editor's.
  const onPaper = edit?.onPaper;
  const { onDetails, onText, onMedia } = edit ?? {};
  const live = useMemo((): LiveBlock | undefined => {
    if (!onPaper) return undefined;
    const { writing: _writing, ...fields } = onPaper;
    return {
      edit: fields, activeQuestionId, flags, onSelectQuestion, onSelectHeader: onDetails, onSelectText: onText, onSelectMedia: onMedia,
      placeholders: { text: t('examPaper.preview.textPlaceholder'), part: t('examPaper.preview.partPlaceholder') },
    };
  }, [activeQuestionId, flags, onDetails, onMedia, onPaper, onSelectQuestion, onText, t]);
  const lines = useRef<string | null>(null);
  const onChosen = useCallback((block: string | null) => {
    lines.current = block?.startsWith(LINES) ? block.slice(LINES.length) : null;
    onChoose(block?.startsWith(QUESTION) ? block.slice(QUESTION.length) : null);
  }, [onChoose]);

  const pagesTold = useCallback<NonNullable<NDocumentEditorProps['onPages']>>(({ pages }) => {
    onPages(pages.map((page) => page.map(({ blockId, from, to }) => sliceKey(blockId, from, to))));
  }, [onPages]);

  // The panel is over the sheets, under the ribbon and over the status bar, whatever their height.
  useEffect(() => {
    const section = root.current;
    const body = section?.querySelector<HTMLElement>('.ne-body');
    if (!section || !body) return;
    const measure = () => {
      const [outer, inner] = [section.getBoundingClientRect(), body.getBoundingClientRect()];
      const next = { top: Math.round(inner.top - outer.top), bottom: Math.round(outer.bottom - inner.bottom), foot: section.clientWidth < FOOT_PX };
      setRoom((now) => (now.top === next.top && now.bottom === next.bottom && now.foot === next.foot ? now : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(section);
    observer.observe(body);
    return () => observer.disconnect();
  }, []);
  const asideWidth = aside ? (aside.wide ? ASIDE_PX.wide : large ? ASIDE_PX.large : ASIDE_PX.normal) : 0;

  const keyCount = useMemo(() => paperKeyCount(paper), [paper]);
  const printing = [
    { key: 'print', label: t('examPaper.menu.print'), icon: <FileText className="size-4" aria-hidden />, keys: 'Ctrl+P', run: () => onPrint('pupil') },
    { key: 'printKey', label: t('examPaper.menu.printKey'), icon: <FileCheck2 className="size-4" aria-hidden />, run: () => onPrint('key') },
    onExport ? { key: 'word', label: t('examPaper.export.word'), icon: <FileDown className="size-4" aria-hidden />, run: () => onExport('pupil') } : null,
    onExport && exportKey ? { key: 'wordKey', label: t('examPaper.export.key'), icon: <FileDown className="size-4" aria-hidden />, run: () => onExport('key') } : null,
  ];
  const keyTool = <Tool label={t('examPaper.preview.answerKey')} pressed={showKey} onClick={() => onShowKeyChange(!showKey)}><FileCheck2 className="size-4" aria-hidden /></Tool>;
  const badge = <span className="flex shrink-0 max-md:hidden"><PaperStatusBadge status={file.status} /></span>;
  const status = { end: <span className="flex min-w-0 items-center gap-3">{summary}{edit?.review && <ReviewChip review={edit.review} paper={paper} checklist />}</span> };

  return (
    <section ref={root} {...clipboard} aria-label={t('examPaper.preview.title')} className={cn('relative flex h-full min-h-0 flex-col overflow-hidden rounded-xl border bg-card', EDITOR_FIT)} style={EDITOR_COLORS}
      // A click on the sheets, beside a question or the reading text, closes the panel, as outside a sheet; the ribbon's leave it open.
      onPointerDownCapture={aside ? (event) => {
        if (event.shiftKey || !(event.target instanceof Element) || !event.target.closest('.ne-desk')) return;
        if (event.target.closest('[data-question], [data-reading-text], [data-keep-panel]')) return;
        aside.onClose();
      } : undefined}
      onKeyDownCapture={writing ? (event) => {
        const id = lines.current;
        if (!id || event.ctrlKey || event.metaKey || !(event.target instanceof Element) || !event.target.closest('.ne-holder')) return;
        const command = event.altKey ? (event.shiftKey ? undefined : ({ ArrowUp: 'up', ArrowDown: 'down' } as Record<string, LinesCommand>)[event.key]) : LINES_KEYS[event.key];
        if (!command) return;
        event.preventDefault();
        event.stopPropagation();
        writing.onLines(id, command);
      } : undefined}
      // Twice on a fraction, a power or a root of the writing: the equation it is in, to change.
      onDoubleClick={writing ? (event) => {
        if (event.target instanceof Element && event.target.closest(DRAWN_MATH)?.closest('.ne-sheet [data-ne-field]')) writing.onEquation();
      } : undefined}>
      {!edit && (
        <div className="flex min-h-11 shrink-0 items-center gap-1 border-b px-1.5">
          <BackLink owner={file.owner} />
          <div className="flex min-w-0 flex-1 items-center gap-2"><PaperTitle examLabel={file.examLabel} />{badge}</div>
          {keyTool}
          <Tool label={t('examPaper.menu.print')} onClick={() => onPrint('pupil')}><Printer className="size-4" aria-hidden /></Tool>
          <Tool label={t('examPaper.menu.printKey')} onClick={() => onPrint('key')}><FileCheck2 className="size-4" aria-hidden /><Printer className="size-4" aria-hidden /></Tool>
        </div>
      )}
      {showKey && keyCount.total > 0 && keyCount.keyed < keyCount.total && (
        <p role="status" className="flex shrink-0 items-center gap-2 border-b bg-amber-50 px-3 py-1.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <Info className="size-3.5 shrink-0" aria-hidden />
          {keyCount.partial > 0
            ? t('examPaper.preview.keyMissingPartial', { keyed: keyCount.keyed, partial: keyCount.partial, total: keyCount.total })
            : t('examPaper.preview.keyMissing', { keyed: keyCount.keyed, total: keyCount.total })}
        </p>
      )}
      <div className="min-h-0 flex-1">
        <PaperDocument handle={handle} owner={documentId} editor={editor} describe={describe} readOnly={!edit} showKey={showKey} canSeeKey logo={logo} ministry={ministry}
          live={live} onChosen={onChosen} tools={tools} onPages={pagesTold} status={status}
          ribbon={{
            start: <BackLink owner={file.owner} />,
            file: {
              label: t('examPaper.ribbon.file'), print: false,
              actions: [
                file.onImport ? { key: 'import', label: file.importLabel ?? t('examPaper.paste.menu'), icon: <FileUp className="size-4" aria-hidden />, run: file.onImport } : null,
                file.onTemplates ? { key: 'templates', label: t('examPaper.templates.open'), icon: <LayoutTemplate className="size-4" aria-hidden />, run: file.onTemplates } : null,
                ...printing,
                { key: 'shortcuts', label: t('examPaper.menu.shortcuts'), icon: <Keyboard className="size-4" aria-hidden />, run: onShortcuts },
              ],
            },
            checks: edit?.onSpellcheck ? [{ key: 'spelling', label: t('examPaper.spelling.open'), icon: <SpellCheck2 className="size-4" aria-hidden />, keys: 'F7', run: edit.onSpellcheck }] : undefined,
            title: <PaperTitle examLabel={file.examLabel} onDetails={file.onDetails} />,
            end: (
              <span className="flex items-center gap-1">
                <SaveState {...file.save} short={!large} keepRoom />
                {badge}
                {foot && keyTool}
                {foot && edit && <Tool label={t('examPaper.panel.plan')} pressed={edit.panel === 'plan'} onClick={edit.onPlan}><ListTree className="size-4" aria-hidden /></Tool>}
                {!foot && (
                  <StripMenu align="end" trigger={(
                    <button type="button" className={cn(TOOL, 'flex! items-center gap-1.5 px-2!')} aria-label={t('examPaper.preview.print')}>
                      <Printer className="size-4" aria-hidden /><span className="max-lg:hidden">{t('examPaper.preview.print')}</span><ChevronDown className="size-3.5 text-muted-foreground" aria-hidden />
                    </button>
                  )}><PrintItems onPrint={onPrint} onExport={onExport} exportKey={exportKey} /></StripMenu>
                )}
                {file.onPublish && (
                  // Over the look najm-editor gives every button of its strip.
                  <NButton type="button" size="sm" autoLoading={false} className="flex! h-8 shrink-0 items-center gap-1.5 bg-primary! px-2.5! text-primary-foreground! hover:bg-primary/90!" onClick={file.onPublish} aria-label={t('examPaper.actions.publish')}>
                    <Send className="size-4" aria-hidden /><span className="max-md:hidden">{t('examPaper.actions.publish')}</span>
                  </NButton>
                )}
              </span>
            ),
          }} />
      </div>
      {aside && (
        <div data-builder-panel="" className={cn('absolute end-0 z-30 flex max-w-full')} style={{ width: asideWidth, top: room.top, bottom: room.bottom }}>{aside.node}</div>
      )}
    </section>
  );
}
