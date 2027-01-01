'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type ReactNode, type Ref } from 'react';
import { createPortal, flushSync } from 'react-dom';
import {
  Braces, CornerDownRight, Eye, Library, SearchCheck, Table2, ArrowDown, ArrowUp, BookmarkPlus, BookOpenText, Calculator, Scissors, ChevronDown, Copy, FileCheck2, FileDown, FilePlus2, FileText, FolderOpen, ImagePlus, Info, LayoutTemplate, SaveAll, ScanText, SlidersHorizontal, Upload, ListChecks, ListTree, NotebookPen, PenLine, SpellCheck2, SquareCheckBig, Plus, Link2, Ellipsis, Grid2x2, Grid3x3, Printer, Rows3, Search, Send, Shapes, Sigma, Square, Trash2, Unlink, Highlighter, Settings2, Sparkles,
} from 'lucide-react';
import { cn, NButton, SimpleTooltip, useMediaQuery } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { EXAM_PAPER_LIMITS, EXAM_PAPER_POINT_STEP, FREE_LINES, FREE_LINES_RULING_VALUES, type ExamPaper, type ExamPaperQuestion, type ExamQuestionType, type FreeLinesRuling } from '@sms/contracts';
import type { ExtensionTool, NDocumentEditorProps } from 'najm-editor/react';
import { ASSESSMENT_TAB, type SchoolBlockTools } from '../adapter/schoolExtensions';
import { BLOCK_ID, paperBlockId, SCHOOL_TYPES } from '../adapter/schoolHost';
import { findQuestion, formatPoints, moveQuestionBy, nextStep, paperKeyCount, scoredPoints, sectionScores, showsPoints } from '../config/examPaperModel';
import { moveFreeLines } from '../config/freeLines';
import { EDITOR_COLORS, EDITOR_FIT, EDITOR_FOCUS, EDITOR_NARROW, EDITOR_NARROW_PX, FOCUS_SHEET, FOCUS_TOOLS } from '../config/editorLook';
import { pageSetup } from '../config/paperPage';
import { BLOCK, sliceKey } from '../config/paperPages';
import type { useExamPaperEditor } from '../hooks/useExamPaperEditor';
import { useWritingSuggestions } from '../hooks/useWritingSuggestions';
import type { WrittenResult } from '../config/writtenExercises';
import { SuggestionCard, SuggestionChip } from './ExerciseSuggestions';
import { useUndoToast } from './undoToast';
import { WrittenExercisesDialog } from './WrittenExercisesDialog';
import { FloatingBar } from './FigureCanvas';
import { sectionMarks, useSectionLine } from './useSectionLine';
import type { LinesCommand } from './FreeLines';
import { BackLink, PaperStatusBadge, PaperTitle, SaveState } from './BuilderHeader';
import { FRAME_CHOICES, FrameIcon, pagePatch } from './PageSetup';
import { PaperDocument, type PaperDocumentHandle } from './PaperDocument';
import type { LiveBlock } from './PaperPreview';
import type { SheetClipboard } from './sheetClipboard';
import { ReviewChip } from './PaperStatusBar';
import { PrintItems, StripMenu } from './PaperRibbon';
import { Tool, TOOL } from './paperTools';
import type { OnQuestionChange } from './QuestionRow';
import { QuestionSettings, type ExerciseTarget, type SubLabelsChoice } from './QuestionSettings';
import { runSheetTool, useSheetToolNames } from './sheetTools';
import { questionTarget } from './styleTarget';
import { canDetach } from '../config/detachQuestion';
import { ASIDE_PX, type PreviewPanelProps } from './PreviewPanel';

/** What is done with the chosen question, as its tools on the builder's own paper do. */
export type QuestionActions = {
  question: ExamPaperQuestion;
  onChange: OnQuestionChange;
  /** How the sub-questions of its exercise are labelled; null where it has none. */
  subLabels: SubLabelsChoice | null; target?: ExerciseTarget | null;
  /** Its words opened to type in. */
  onWords: () => void;
  onEdit: () => void; onMove: (delta: -1 | 1) => void; onDuplicate: () => void; onDetach: () => void; onSaveToBank: () => void; onDelete: () => void;
};

/**
 * Narrower than this, najm-editor has its tools at its foot, as on a phone
 * (its own COMPACT_PX). Its Home tools there are its own alone (0.4.0): the
 * host's go with what is inserted, which shows them.
 */
const FOOT_PX = 600;

/** What is done with the words or the things selected on the sheet, and with the answer lines chosen there. */
export type WritingActions = { onConvert: () => void; onKeep: () => void; onPoints: () => void; /** Boxes to tick before the paragraphs, or away; the paragraphs made part of the question beside them. */ onBoxes: () => void; onInclude: () => void; onEquation: () => void; onLines: (id: string, command: LinesCommand) => void; /** How many lines; `typed`: the digits of one number are one step to undo. */ onLinesCount: (id: string, count: number, typed: boolean) => void };

type Props = Omit<PreviewPanelProps, 'numbers' | 'onSelectQuestion' | 'onPages' | 'onPageCount'> & {
  find: NonNullable<PreviewPanelProps['find']>;
  onFindKey: (event: KeyboardEvent) => boolean;
  /** The paper's owner as its undo steps name it: `exams:<id>`. */
  documentId: string;
  /** False while the server pauses the newer writing (`newEditing`). */
  newEditing?: boolean;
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
  /** The reading text's few settings, over it while it is the one chosen. */
  textTools?: ReactNode;
  onTextClose?: () => void;
};

/** A file the paper opens, or says why it does not: a Word document or a PDF. A picture goes where it is dropped. */
const DOCUMENT = /\.(docx?|docm|dotx|pdf)$/iu;
const DOCUMENT_TYPE = /pdf|msword|officedocument\.wordprocessingml|ms-word/iu;
/** Told by their kind alone while they are over the page: their names come with the drop. */
const bringsDocument = ({ dataTransfer }: DragEvent) => [...dataTransfer.items].some(({ kind, type }) => kind === 'file' && (!type || DOCUMENT_TYPE.test(type)));

const capital = (words: string) => words.charAt(0).toLocaleUpperCase() + words.slice(1);

/**
 * The chosen question's tab, its groups in this order (`examPaper.questionTab`): first what every
 * question has, so that its points stay in one place from one to the next; taking it away last, and
 * apart. At the foot, where few tools show, what is added to it comes first.
 */
const GROUPS = ['settings', 'content', 'answers', 'illustration', 'arrange', 'question'] as const;
type QuestionGroup = (typeof GROUPS)[number];
/** The same tab with no question chosen (`examPaper.assessmentTab`): what makes the paper an assessment, each command once. */
const PAPER_GROUPS = ['structure', 'answers', 'marks', 'correction', 'assistant', 'reuse'] as const;
const FOOT_GROUPS: readonly QuestionGroup[] = ['content', ...GROUPS.filter((group) => group !== 'content')];
/** Where the question's own tools (sheetTools) go: a row more is its content, unless it is said here. */
const OWN_GROUPS: Record<string, QuestionGroup> = {
  'examPaper.math.calculate': 'answers', 'examPaper.onPaper.expected': 'answers', 'examPaper.onPaper.criteria': 'answers', 'examPaper.onPaper.setShape': 'illustration',
  'examPaper.question.pictureReplace': 'illustration', 'examPaper.question.pictureRemove': 'illustration', 'examPaper.onPaper.pictureAfter': 'illustration', 'examPaper.onPaper.pictureBefore': 'illustration', 'examPaper.question.pictureUp': 'illustration', 'examPaper.question.pictureDown': 'illustration',
  'examPaper.question.cutAgain': 'illustration', 'examPaper.question.cutFromPaper': 'illustration',
};
/** The icons of what is done to the chosen question or its picture (sheetTools). */
const OWN_ICONS: Record<string, typeof Plus> = {
  'examPaper.math.calculate': Calculator, 'examPaper.onPaper.expected': FileCheck2, 'examPaper.onPaper.criteria': FileCheck2, 'examPaper.onPaper.setShape': Shapes,
  'examPaper.question.pictureReplace': ImagePlus, 'examPaper.question.pictureRemove': Trash2, 'examPaper.onPaper.pictureAfter': ArrowDown, 'examPaper.onPaper.pictureBefore': ArrowUp, 'examPaper.question.pictureUp': ArrowUp, 'examPaper.question.pictureDown': ArrowDown,
  'examPaper.question.cutAgain': Scissors, 'examPaper.question.cutFromPaper': Scissors,
  'examPaper.question.choiceUp': ArrowUp, 'examPaper.question.choiceDown': ArrowDown, 'examPaper.question.rowUp': ArrowUp, 'examPaper.question.rowDown': ArrowDown,
};

/** The types answered on lines whose number is set here; a problem's are its boxes' height, an operation's the room to set it out. */
const LINED: readonly ExamQuestionType[] = ['short_answer', 'writing', 'operations', 'chart', 'problem', 'label'];
const fewestLines = ({ type }: ExamPaperQuestion) => (type === 'problem' || type === 'operations' ? 1 : 0);
const POINTS_STEP = 0.5;

/** The icons of the answer lines' looks. */
const RULING_ICONS: Record<FreeLinesRuling, typeof Plus> = { dotted: Ellipsis, seyes: Grid3x3, seyes_large: Grid2x2, box: Square };

/** How long after a press its click is waited for. */
const RELEASE_MS = 80;

const QUESTION = 'q:';
/** A question's words that are a text of the document (nativeWords): what makes a question of ordinary words, or marks them, is not for them. */
const isAsked = (block: string | undefined) => block !== undefined && paperBlockId(block).startsWith('ask:');
/** A caret or a selection in ordinary words. */
const inWriting = (selection: Parameters<ExtensionTool['run']>[1]['selection']) => Boolean(selection && 'start' in selection && !selection.cell && !isAsked(selection.blockId));
/** Or one that begins in some words and ends in others: over a picture, a question holds them together. */
const overWords = (selection: Parameters<typeof inWriting>[0]) => Boolean(selection && 'anchor' in selection && !selection.anchor.whole && !selection.focus.whole);
const LINES = BLOCK.lines('');
/** The keys of answer lines chosen, as on the builder's own paper; Delete and Escape are the editor's. */
const LINES_KEYS: Record<string, LinesCommand> = { '+': 'more', '=': 'more', '-': 'fewer', Enter: 'exit' };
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
  documentId, newEditing, editor, describe, handle, paper, paperRef, find, onFindKey, activeQuestionId, showKey, onShowKeyChange, onSelectQuestion, onChoose, question, writing, clipboard, onPrint, onExport, exportKey, onPages, logo, ministry, summary, file, edit, aside, textTools, onTextClose,
}: Props) {
  const { t } = useTranslation();
  const root = useRef<HTMLElement>(null);
  const large = useMediaQuery('(min-width: 1280px)');
  // Najm owns entry, Escape and exit. Showing the tools never changes its
  // selection, the paper's history or the teacher's usual ribbon settings.
  const [focusView, setFocusView] = useState<'sheet' | 'tools' | null>(null);
  const sheetOnly = !!edit && focusView === 'sheet';
  // The room of the panel over the sheets, and whether the editor's tools are at its foot.
  const [room, setRoom] = useState({ top: 0, bottom: 0, foot: false, narrow: false });

  // The tools' names and icons are the list the editor keeps; what they do is this render's.
  const act = useRef({ edit, question, writing, onChoose, showKey, onShowKeyChange, file });
  useLayoutEffect(() => { act.current = { edit, question, writing, onChoose, showKey, onShowKeyChange, file }; });
  const { latest, change, undo } = editor;
  // The exercises found in the writing by themselves (F6): how many beside the title, and one at a time over the sheets when asked.
  const notify = useUndoToast();
  const found = useWritingSuggestions({ paperId: documentId, paper: editor.paper, latest, enabled: Boolean(edit) });
  const { detaching, read: readAgain } = found;
  const [proposing, setProposing] = useState<{ byKeyboard: boolean } | null>(null);
  // One opened to change: the whole reading, that one alone ticked.
  const [changing, setChanging] = useState<ReadonlySet<string> | null>(null);
  const backToPaper = () => { if (typeof handle === 'object') handle?.current?.focus(); };
  const takeExercises = (result: WrittenResult) => {
    // One change: Ctrl+Z, or the toast's Undo, gives the writing back as it was.
    if (!change(() => result.paper, { undoable: true, before: 'convert' })) return;
    onChoose(null);
    readAgain();
    notify(t('examPaper.exercises.done', { exercises: result.exercises, questions: result.questions.size }), undo);
  };
  const { header: { kind: paperKind }, language: paperLanguage } = paper;
  const pointsShown = showsPoints(paper);
  const [scored, total] = [scoredPoints(paper), paper.header.totalPoints];
  // Parts with a score each are never one sum: « 20/20 · 10/10 ».
  const sectionLine = useSectionLine();
  const sections = sectionScores(paper);
  const [sectionWords, sectionShort] = sections ? [sectionLine(sections, paper), sections.map((section) => sectionMarks(section, paper.language)).join(' · ')] : [null, null];
  const hasTemplates = Boolean(file.onTemplates);
  const { foot } = room;
  const planOpen = edit?.panel === 'plan';
  const { frame } = pageSetup(paper.header);
  const readsWriting = Boolean(edit?.onAiConvert);
  // A Word document held over the paper, about to be opened.
  const [dropping, setDropping] = useState(false);
  const toolNames = useSheetToolNames();
  const kind = question?.question.type;
  const toReview = question?.question.review !== undefined;
  const settingsName = t('examPaper.questionTab.look');
  // The chosen question's settings, open under their button.
  const [settings, setSettings] = useState<{ id: string; at: DOMRect } | null>(null);
  const isSettingsButton = useCallback((target: Element) => {
    const button = target.closest('.ne-toolbar button');
    return Boolean(button && root.current?.contains(button) && button.getAttribute('aria-label') === settingsName);
  }, [settingsName]);
  const settingsButton = useCallback(() => Array.from(root.current?.querySelectorAll<HTMLElement>('.ne-toolbar button') ?? []).find((each) => isSettingsButton(each) && each.getClientRects().length), [isSettingsButton]);
  const tools = useMemo((): SchoolBlockTools => {
    const sectionScored = sectionWords !== null && sectionShort !== null ? { line: sectionWords, short: sectionShort } : null;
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
    // A number of the question's, seen where it is set: a step is one step to undo, the digits typed one after the other are one too.
    type ToolArgs = Parameters<ExtensionTool['run']>;
    const count = (key: 'points' | 'lines', label: string, less: string, more: string, max: number, least: (question: ExamPaperQuestion) => number, step?: number) => ({
      id: `count:${key}`, label, tab: 'selected' as const,
      number: (state: ToolArgs[1]) => { const at = place(state); return at && { value: at.question[key], min: Math.min(least(at.question), at.question[key]), max: Math.max(max, at.question[key]), step, less, more }; },
      run: (_editor: ToolArgs[0], state: ToolArgs[1], asked?: { value: number; typed: boolean }) => {
        const questionId = chosen(state);
        if (!questionId) return;
        flushSync(() => act.current.onChoose(questionId));
        // Asked with no number: its fields, where one is typed.
        if (!asked) { act.current.question?.onEdit(); return; }
        const question = findQuestion(latest(), questionId)?.question;
        if (!question) return;
        const now = question[key];
        // Marks are stepped to the next half (`nextStep`), and typed to the quarter.
        const unit = key === 'points' ? EXAM_PAPER_POINT_STEP : 1;
        const value = asked.typed || asked.value === now ? Math.round(asked.value / unit) * unit : Math.min(Math.max(max, now), Math.max(Math.min(least(question), now), nextStep(now, step ?? 1, asked.value > now)));
        act.current.question?.onChange({ [key]: value }, { undoable: !asked.typed });
      },
    });
    const canMove = (delta: -1 | 1): ExtensionTool['enabled'] => (state) => { const id = chosen(state); return Boolean(id && moveQuestionBy(latest(), id, delta) !== latest()); };
    // The answer lines selected on the sheet.
    const area = ({ extension }: Parameters<ExtensionTool['run']>[1]) => (extension?.type === SCHOOL_TYPES.answerArea
      ? { ...(extension.data as { count: number; ruling: FreeLinesRuling; keep?: true }), id: extension.blockId.slice(BLOCK_ID.free.length) } : null);
    type Area = NonNullable<ReturnType<typeof area>>;
    // Its tab's groups (`examPaper.questionTab`), as the chosen question's: how many first, taking them away last and apart.
    const onLines = (group: string, command: LinesCommand, label: string, Icon: typeof Plus, can: (lines: Area) => boolean = () => true, on?: (lines: Area) => boolean): ExtensionTool => ({
      id: command, label, icon: icon(Icon), tab: 'selected', group,
      enabled: (state) => { const lines = area(state); return Boolean(lines && can(lines)); },
      pressed: on && ((state) => { const lines = area(state); return Boolean(lines && on(lines)); }),
      run: (_editor, state) => { const lines = area(state); if (lines) act.current.writing?.onLines(lines.id, command); },
    });
    const danger = <Trash2 className="size-4 text-destructive" aria-hidden />;
    const linesTab = { settings: t('examPaper.questionTab.settings'), ruling: t('examPaper.questionTab.ruling'), arrange: t('examPaper.questionTab.arrange'), area: t('examPaper.editorBlocks.answerArea') };
    // At the foot, where few tools show, the lines' look comes before it.
    const keepTogether = onLines(foot ? linesTab.arrange : linesTab.settings, 'keep', t('examPaper.answer.keep'), Link2, undefined, ({ keep }) => keep === true);
    const own = (toolNames ? JSON.parse(toolNames) as [string, boolean][] : []).map(([name, plain]) => ({
      name, group: OWN_GROUPS[name] ?? 'content', tool: onQuestion(`own:${name}`, capital(t(name)), plain ? OWN_ICONS[name] ?? PenLine : Plus, () => runSheetTool(name)),
    }));
    const has = (name: string) => own.some((each) => each.name === name);
    // Of the words selected in the question, which stay open; else its words open, to select some.
    const piece = (label: string, Icon: typeof Plus) => onQuestion('piece', label, Icon, (now) => {
      // A word marked is an answer: seen with the answer key.
      if (kind === 'mark' && !now.showKey) now.onShowKeyChange(true);
      const typed = questionTarget();
      if (typed?.piece) typed.piece(); else now.question?.onWords();
    });
    const groups: Record<QuestionGroup, (ExtensionTool & { caption?: string | null })[]> = {
      content: kind === 'fill_blank' ? [piece(t('examPaper.question.blank'), Braces)] : [],
      settings: [
        count('points', t('examPaper.question.points'), t('examPaper.onPaper.fewerPoints'), t('examPaper.onPaper.morePoints'), EXAM_PAPER_LIMITS.points, () => 0, POINTS_STEP),
        ...(kind && LINED.includes(kind) ? [{ ...count('lines', t('examPaper.answer.label'), t('examPaper.answer.fewer'), t('examPaper.answer.more'), EXAM_PAPER_LIMITS.lines, fewestLines), caption: t('examPaper.questionTab.lines') }] : []),
        {
          ...onQuestion('settings', settingsName, Settings2, (now) => {
            const id = now.question?.question.id;
            const button = settingsButton();
            if (id && button) setSettings((open) => (open?.id === id ? null : { id, at: button.getBoundingClientRect() }));
          }),
          icon: <span className="relative flex"><Settings2 className="size-4" aria-hidden />{toReview && <span className="absolute -end-0.5 -top-0.5 size-2 rounded-full bg-amber-500" aria-hidden />}</span>,
        },
      ],
      answers: [{ ...onQuestion('answers', t('examPaper.preview.answerKey'), FileCheck2, (now) => now.onShowKeyChange(!now.showKey)), pressed: () => showKey }, ...(kind === 'mark' ? [piece(t('examPaper.question.markWord'), Highlighter)] : [])],
      illustration: [
        // With a picture or a shape already, the question's own tools change it: the same thing is not offered twice.
        ...(has('examPaper.question.pictureReplace') ? [] : [onQuestion('picture', t('examPaper.insert.picture'), ImagePlus, (now) => now.edit?.onInsertPicture())]),
        ...(has('examPaper.onPaper.setShape') || kind === 'label' ? [] : [onQuestion('shape', t('examPaper.insert.shape'), Shapes, (now) => now.edit?.onInsertShape())]),
      ],
      arrange: [
        onQuestion('up', t('examPaper.onPaper.moveUp'), ArrowUp, (now) => now.question?.onMove(-1), canMove(-1)),
        onQuestion('down', t('examPaper.onPaper.moveDown'), ArrowDown, (now) => now.question?.onMove(1), canMove(1)),
        onQuestion('copy', t('examPaper.actions.duplicate'), Copy, (now) => now.question?.onDuplicate()),
        // The kinds that can be ordinary writing again (detachQuestion).
        ...(kind && canDetach({ type: kind }) ? [{ ...onQuestion('detach', t('examPaper.detach.action'), Unlink, (now) => { detaching(latest()); now.question?.onDetach(); }), caption: t('examPaper.detach.short') }] : []),
        { ...onQuestion('bank', t('examPaper.bank.save'), BookmarkPlus, (now) => now.question?.onSaveToBank()), caption: t('examPaper.questionTab.bank') },
      ],
      question: [
        {
          ...onQuestion('review', t('examPaper.review.badge'), Eye, (now) => now.question?.onChange(({ review, ...rest }) => (review ? rest : { ...rest, review: 'marked' }), { undoable: true })),
          pressed: () => toReview,
        },
        { ...onQuestion('delete', t('examPaper.actions.deleteQuestion'), Trash2, (now) => now.question?.onDelete()), icon: danger, caption: t('examPaper.ribbon.remove') },
      ],
    };
    // What is done to its picture comes before what may be put beside it.
    for (const group of GROUPS) {
      const mine = own.flatMap((each) => (each.group === group ? [each.tool] : []));
      groups[group] = group === 'illustration' ? [...mine, ...groups[group]] : [...groups[group], ...mine];
    }
    // The paper's own on School's tab: by group with no question chosen, together after the question's groups with one.
    const onTab = (id: string, label: string, Icon: typeof Plus, run: ExtensionTool['run'], more: Partial<ExtensionTool> = {}): ExtensionTool => ({ id: `paper:${id}`, label, icon: icon(Icon), run, tab: ASSESSMENT_TAB.key, ...more });
    const words = (key: string) => t(`examPaper.assessmentTab.${key}`);
    const marks = (value: number) => formatPoints(value, paperLanguage);
    const exercise = onTab('exercise', words('exercise'), Rows3, () => act.current.edit?.onAddPart());
    const sub = onTab('sub', t('examPaper.ribbon.addSub'), ListTree, (_editor, state) => {
      const id = chosen(state);
      if (id) flushSync(() => act.current.onChoose(id));
      act.current.edit?.onAddSub();
    }, { enabled: (state) => Boolean(chosen(state)) });
    const recognise = onTab('recognise', t('examPaper.exercises.action'), ListChecks, () => act.current.edit?.onRecognise(), { caption: t('examPaper.exercises.short') });
    const totals = onTab('total', sectionScored ? t('examPaper.assessmentTab.sections', { scores: sectionScored.line }) : total > 0 ? t('examPaper.assessmentTab.total', { points: marks(scored), total: marks(total) }) : t('examPaper.assessmentTab.totalOnly', { points: marks(scored) }), Sigma,
      () => act.current.edit?.onPlan(), { caption: sectionScored?.short ?? (total > 0 ? `${marks(scored)} / ${marks(total)}` : marks(scored)), pressed: () => planOpen });
    // Only a class test may leave its points out.
    const show = onTab('showPoints', words('showPoints'), Eye, () => act.current.edit?.onShowPoints?.(), { pressed: () => pointsShown, enabled: () => paperKind === 'continuous' });
    const expected = onTab('expected', words('expected'), PenLine, (_editor, state) => act.current.edit?.onExpected(chosen(state)));
    const next = onTab('next', words('next'), SearchCheck, () => act.current.edit?.onCheck?.(), { caption: words('check') });
    // The AI, asked for by name and nowhere else.
    const assistant = readsWriting ? [
      onTab('aiConvert', t('examPaper.aiConvert.action'), Sparkles, () => act.current.edit?.onAiConvert?.(), { caption: words('aiConvert') }),
      onTab('aiRead', words('aiReadHint'), ScanText, () => act.current.edit?.onAiRead?.(), { caption: words('aiRead') }),
    ] : [];
    const converts = onTab('convert', words('convert'), SquareCheckBig, () => act.current.writing?.onConvert(), { caption: words('convertShort'), enabled: ({ selection }) => inWriting(selection) || overWords(selection) });
    const templates = hasTemplates ? [onTab('templates', t('examPaper.templates.open'), LayoutTemplate, () => act.current.file.onTemplates?.())] : [];
    const bank = onTab('bank', words('bank'), Library, () => act.current.edit?.onBank());
    const paperGroups: Record<(typeof PAPER_GROUPS)[number], ExtensionTool[]> = {
      structure: [
        exercise,
        // Words selected are made a question; with none, a new one goes at the caret.
        onTab('question', t('examPaper.toolbar.question'), Plus, (_editor, { selection }) => {
          const converts = overWords(selection) || (inWriting(selection) && selection && 'start' in selection && selection.start !== selection.end);
          if (converts) act.current.writing?.onConvert(); else act.current.edit?.onInsert();
        }),
        sub,
        recognise,
        converts,
        onTab('include', words('include'), CornerDownRight, () => act.current.writing?.onInclude(), { caption: words('includeShort'), enabled: ({ selection }) => inWriting(selection) }),
      ],
      answers: [
        onTab('lines', t('examPaper.answer.label'), NotebookPen, () => act.current.edit?.onLines(), { caption: t('examPaper.questionTab.lines') }),
        onTab('boxes', words('boxes'), SquareCheckBig, () => act.current.writing?.onBoxes(), { enabled: ({ selection }) => inWriting(selection) }),
        onTab('table', words('table'), Table2, (commands) => commands.open('table'), { enabled: ({ selection, table }) => Boolean(selection) && !table }),
        onTab('diagram', words('diagramHint'), Shapes, () => act.current.edit?.onDiagram(), { caption: words('diagram') }),
      ],
      marks: [
        onTab('points', t('examPaper.marks.add'), SquareCheckBig, () => act.current.writing?.onPoints(), {
          enabled: ({ selection }) => inWriting(selection), pressed: ({ text }) => Boolean(text?.paragraph.annotations?.[SCHOOL_TYPES.points]),
        }),
        totals,
        show,
      ],
      correction: [
        onTab('key', t('examPaper.preview.answerKey'), FileCheck2, () => act.current.onShowKeyChange(!act.current.showKey), { pressed: () => showKey }),
        expected,
        next,
      ],
      assistant,
      reuse: [
        ...templates,
        bank,
        onTab('keep', words('keep'), BookmarkPlus, () => act.current.writing?.onKeep(), { caption: t('examPaper.reuse.short'), enabled: ({ selection }) => Boolean(selection) }),
      ],
    };
    const assessment = kind
      ? [
        exercise, onTab('question', t('examPaper.toolbar.question'), Plus, () => act.current.edit?.onInsert()), sub, recognise,
        // Where the kind has its own tool for its answer, that one.
        ...(own.some(({ name }) => name === 'examPaper.onPaper.expected') ? [] : [expected]), next, totals, show, ...templates, bank, ...assistant,
      ].map((tool) => ({ ...tool, group: words('paper') }))
      : PAPER_GROUPS.flatMap((group) => paperGroups[group].map((tool) => ({ ...tool, group: group === 'answers' ? t('examPaper.questionTab.answers') : words(group) })));
    const writingTab = foot ? 'insert' : 'home';
    // Accueil's own, as on the builder's ribbon; at the foot, Insertion and the strip have them.
    const home = (...own: ExtensionTool[]): ExtensionTool[] => (foot ? [] : own.map((tool) => ({ ...tool, tab: 'home' })));
    return {
      // The page's own, on its tab beside najm-editor's: which frame is around it.
      header: FRAME_CHOICES.map((value): ExtensionTool => ({
        id: `frame:${value}`, label: t(`examPaper.page.frameChoices.${value}`), icon: <FrameIcon frame={value} />, tab: 'layout', group: t('examPaper.page.frame'),
        pressed: () => frame === value, run: () => act.current.edit?.onLayout(pagePatch(latest().header, { frame: value === 'usual' ? undefined : value })),
      })),
      question: [
        insert('add', t('examPaper.toolbar.question'), Plus, () => act.current.edit?.onInsert()),
        onQuestion('sub', t('examPaper.ribbon.addSub'), ListTree, (now) => now.edit?.onAddSub(), (state) => Boolean(chosen(state)), 'insert'),
        ...home(insert('homeAdd', t('examPaper.toolbar.question'), Plus, () => act.current.edit?.onInsert())),
        {
          id: 'points', label: t('examPaper.marks.add'), icon: icon(SquareCheckBig), tab: writingTab, run: () => act.current.writing?.onPoints(),
          enabled: ({ selection }) => inWriting(selection),
          pressed: ({ text }) => Boolean(text?.paragraph.annotations?.[SCHOOL_TYPES.points]),
        },
        { id: 'convert', label: t('examPaper.ribbon.convert'), icon: icon(ListChecks), tab: writingTab, run: () => act.current.writing?.onConvert(), enabled: ({ selection }) => inWriting(selection) || overWords(selection) },
        { id: 'keep', label: t('examPaper.reuse.short'), icon: icon(BookmarkPlus), tab: writingTab, run: () => act.current.writing?.onKeep(), enabled: ({ selection }) => Boolean(selection) },
        ...home(
          { ...insert('key', t('examPaper.preview.answerKey'), FileCheck2, () => act.current.onShowKeyChange(!act.current.showKey)), pressed: () => showKey },
          { ...insert('plan', t('examPaper.panel.plan'), ListTree, () => act.current.edit?.onPlan()), pressed: () => planOpen },
        ),
        { ...insert('equation', t('examPaper.math.equation'), Sigma, () => act.current.writing?.onEquation(), ({ selection }) => Boolean(selection && !('anchor' in selection) && !('blockId' in selection && isAsked(selection.blockId)))), shortcut: 'Alt+=' },
        insert('wordFile', t('examPaper.word.insert'), FileText, () => act.current.edit?.onInsertWord?.()),
        ...(foot ? FOOT_GROUPS : GROUPS).flatMap((group) => groups[group].map((tool) => ({ ...tool, group: t(`examPaper.questionTab.${group}`) }))),
        ...assessment,
      ],
      part: [insert('add', t('examPaper.part.addPart'), Rows3, () => act.current.edit?.onAddPart())],
      text: [insert('add', t('examPaper.toolbar.addText'), BookOpenText, () => act.current.edit?.onAddText?.(), () => latest().text.none)],
      answerArea: [
        insert('add', t('examPaper.answer.label'), NotebookPen, () => act.current.edit?.onLines()),
        {
          id: 'count', label: t('examPaper.answer.count'), caption: t('examPaper.questionTab.lines'), tab: 'selected', group: linesTab.settings,
          number: (state) => { const lines = area(state); return lines && { value: lines.count, min: FREE_LINES.min, max: FREE_LINES.max, less: t('examPaper.answer.fewer'), more: t('examPaper.answer.more') }; },
          run: (_editor, state, asked) => { const lines = area(state); if (lines && asked) act.current.writing?.onLinesCount(lines.id, asked.value, asked.typed); },
        },
        ...(foot ? [] : [keepTogether]),
        ...FREE_LINES_RULING_VALUES.map((ruling) => onLines(linesTab.ruling, ruling, t(ruling === 'box' ? 'examPaper.answer.box' : `examPaper.question.rulings.${ruling}`), RULING_ICONS[ruling], undefined, (lines) => lines.ruling === ruling)),
        ...(foot ? [keepTogether] : []),
        { ...onLines(linesTab.arrange, 'up', t('examPaper.answer.up'), ArrowUp, ({ id }) => Boolean(moveFreeLines(latest(), id, 'up'))), caption: t('examPaper.onPaper.moveUp') },
        { ...onLines(linesTab.arrange, 'down', t('examPaper.answer.down'), ArrowDown, ({ id }) => Boolean(moveFreeLines(latest(), id, 'down'))), caption: t('examPaper.onPaper.moveDown') },
        onLines(linesTab.arrange, 'exit', t('examPaper.answer.exit'), PenLine),
        { ...onLines(linesTab.area, 'remove', t('examPaper.answer.remove'), Trash2), icon: danger, caption: t('examPaper.ribbon.remove') },
      ],
    };
  }, [detaching, foot, frame, hasTemplates, kind, latest, paperKind, paperLanguage, planOpen, pointsShown, readsWriting, scored, sectionShort, sectionWords, settingsButton, settingsName, showKey, t, toReview, toolNames, total]);

  const assessmentTabs = useMemo(() => [{ id: ASSESSMENT_TAB.id, label: t('examPaper.ribbon.assessment') }], [t]);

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
  // The sheet selects as it is pressed, and a question chosen shows more than it prints: told once the press is a
  // click, so that nothing moves from under the pointer between the two.
  const press = useRef<{ down: boolean; tell: (() => void) | null }>({ down: false, tell: null });
  useEffect(() => {
    const { current } = press;
    let timer = 0;
    const free = () => { current.down = false; const { tell } = current; current.tell = null; tell?.(); };
    const down = () => { window.clearTimeout(timer); current.down = true; };
    // After the click it makes: at once with a mouse, a little later with a finger.
    const up = () => { window.clearTimeout(timer); timer = window.setTimeout(free, RELEASE_MS); };
    const click = () => { window.clearTimeout(timer); timer = window.setTimeout(free); };
    window.addEventListener('pointerdown', down, true);
    for (const name of ['pointerup', 'pointercancel'] as const) window.addEventListener(name, up, true);
    window.addEventListener('click', click, true);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pointerdown', down, true);
      for (const name of ['pointerup', 'pointercancel'] as const) window.removeEventListener(name, up, true);
      window.removeEventListener('click', click, true);
    };
  }, []);
  const onChosen = useCallback((block: string | null) => {
    lines.current = block?.startsWith(LINES) ? block.slice(LINES.length) : null;
    const tell = () => act.current.onChoose(block?.startsWith(QUESTION) ? block.slice(QUESTION.length) : null);
    if (press.current.down) press.current.tell = tell; else tell();
  }, []);
  const overText = useCallback(() => root.current?.querySelector<HTMLElement>('.ne-sheet [data-reading-text]') ?? null, []);
  const closes = sheetOnly ? undefined : aside?.onClose ?? (textTools ? onTextClose : undefined);

  const pagesTold = useCallback<NonNullable<NDocumentEditorProps['onPages']>>(({ pages }) => {
    onPages(pages.map((page) => page.map(({ blockId, from, to }) => sliceKey(paperBlockId(blockId), from, to))));
  }, [onPages]);

  // The panel is over the sheets, under the ribbon and over the status bar, whatever their height.
  useEffect(() => {
    const section = root.current;
    const body = section?.querySelector<HTMLElement>('.ne-body');
    if (!section || !body) return;
    const measure = () => {
      const [outer, inner] = [section.getBoundingClientRect(), body.getBoundingClientRect()];
      const next = { top: Math.round(inner.top - outer.top), bottom: Math.round(outer.bottom - inner.bottom), foot: section.clientWidth < FOOT_PX, narrow: section.clientWidth < EDITOR_NARROW_PX };
      setRoom((now) => (now.top === next.top && now.bottom === next.bottom && now.foot === next.foot && now.narrow === next.narrow ? now : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(section);
    observer.observe(body);
    return () => observer.disconnect();
  }, []);
  // A notice has a line of its own over the paper, which makes room for it; closed, what is read stays where it is.
  const noticeRef = useRef<HTMLDivElement>(null);
  const noticed = Boolean(file.notice) && !sheetOnly;
  useLayoutEffect(() => {
    const line = noticeRef.current;
    const desk = root.current?.querySelector<HTMLElement>('.ne-desk');
    if (!noticed || !line || !desk) return;
    const fit = () => { desk.style.marginTop = `${line.offsetHeight}px`; };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(line);
    return () => {
      observer.disconnect();
      const height = Number.parseFloat(desk.style.marginTop) || 0;
      desk.style.marginTop = '';
      desk.scrollTop = Math.max(0, desk.scrollTop - height);
    };
  }, [noticed]);
  const asideWidth = aside && !sheetOnly ? (aside.wide ? ASIDE_PX.wide : large ? ASIDE_PX.large : ASIDE_PX.normal) : 0;

  const keyCount = useMemo(() => paperKeyCount(paper), [paper]);
  // With the answer key shown, how many questions have their answer, unless they all do.
  const keyMissing = showKey && keyCount.keyed < keyCount.total && (keyCount.partial > 0
    ? t('examPaper.preview.keyMissingPartial', { keyed: keyCount.keyed, partial: keyCount.partial, total: keyCount.total })
    : t('examPaper.preview.keyMissing', { keyed: keyCount.keyed, total: keyCount.total }));
  const keyTool = <Tool label={t('examPaper.preview.answerKey')} pressed={showKey} onClick={() => onShowKeyChange(!showKey)}><FileCheck2 className="size-4" aria-hidden /></Tool>;
  const badge = <span className="flex shrink-0 max-lg:hidden"><PaperStatusBadge status={file.status} /></span>;
  // Written on, the sheet has nothing at its foot: the zoom is in Affichage, what is left to check beside the title. Read, there is no ribbon.
  const status = edit ? false : { end: summary };

  return (
    <section ref={root} {...clipboard} aria-label={t('examPaper.preview.title')} data-focus-view={edit && focusView ? focusView : undefined}
      className={cn('relative flex h-full min-h-0 flex-col overflow-hidden rounded-xl border bg-card', EDITOR_FIT, room.narrow && EDITOR_NARROW,
        edit && focusView && [EDITOR_FOCUS, sheetOnly ? FOCUS_SHEET : FOCUS_TOOLS])} style={EDITOR_COLORS}
      // A click on the sheets, beside a question or the reading text, closes the panel, as outside a sheet; the ribbon's leave it open.
      onPointerDownCapture={closes ? (event) => {
        if (event.shiftKey || !(event.target instanceof Element) || !event.target.closest('.ne-desk')) return;
        if (event.target.closest('[data-question], [data-reading-text], [data-keep-panel]') || isAsked(event.target.closest<HTMLElement>('.ne-text')?.dataset.block)) return;
        closes();
      } : undefined}
      // 0.4.0 has no hook for a host's search. Route the existing Home, Review and phone
      // controls by their shortcuts so they search question fields as well as writing.
      onDragOverCapture={file.onDropFile ? (event) => {
        if (!bringsDocument(event)) return;
        // Taken, or the browser would leave the page to open the file.
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = 'copy';
        setDropping(true);
      } : undefined}
      onDragLeaveCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false); }}
      onDropCapture={file.onDropFile ? (event) => {
        setDropping(false);
        const dropped = [...event.dataTransfer.files].find((each) => DOCUMENT.test(each.name));
        if (!dropped) return;
        event.preventDefault();
        event.stopPropagation();
        file.onDropFile?.(dropped);
      } : undefined}
      onClickCapture={(event) => {
        if (!(event.target instanceof Element)) return;
        const button = event.target.closest<HTMLButtonElement>('.ne-toolbar button[aria-keyshortcuts]');
        const keys = button?.getAttribute('aria-keyshortcuts');
        if (!button || (keys !== 'Ctrl+F' && keys !== 'Ctrl+H')) return;
        event.preventDefault();
        event.stopPropagation();
        button.closest('.ne-drawer')?.querySelector<HTMLButtonElement>('.ne-close')?.click();
        button.closest('.ne-group[data-folded]')?.querySelector<HTMLButtonElement>('button[aria-expanded="true"]')?.click();
        find.open(keys === 'Ctrl+H');
      }}
      onKeyDownCapture={writing ? (event) => {
        // Reveal the ribbon before the editor handles its focus shortcut.
        if (sheetOnly && event.altKey && event.key === 'F10' && !event.defaultPrevented && !event.nativeEvent.isComposing &&
            event.target instanceof Element && event.target.closest('.najm-editor')) {
          flushSync(() => setFocusView('tools'));
        }
        if (!event.defaultPrevented && !event.nativeEvent.isComposing && event.target instanceof Element &&
            event.target.closest('.najm-editor') && onFindKey(event.nativeEvent)) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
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
      {edit && focusView && (
        <button type="button" aria-expanded={!sheetOnly} aria-keyshortcuts="Alt+F10"
          className="absolute start-2 top-1.5 z-10 inline-flex h-8 items-center gap-2 rounded-full border bg-card px-3 text-sm text-foreground shadow-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setFocusView(sheetOnly ? 'tools' : 'sheet')}
          onKeyDown={(event) => {
            if (event.key === 'Escape') root.current?.querySelector<HTMLButtonElement>('.ne-leave-focus')?.click();
          }}>
          {t('examPaper.ribbon.focusTools')}
          <ChevronDown className={cn('size-4', !sheetOnly && 'rotate-180')} aria-hidden />
        </button>
      )}
      {sheetOnly && (file.save.status === 'failed' || file.save.status === 'conflict') && (
        <div role="alert" className="absolute start-2 top-12 z-10 rounded-md border bg-card p-2 shadow-sm"><SaveState {...file.save} /></div>
      )}
      {!edit && (
        <div className="flex min-h-11 shrink-0 items-center gap-1 border-b px-1.5">
          <BackLink owner={file.owner} />
          <div className="flex min-w-0 flex-1 items-center gap-2"><PaperTitle examLabel={file.examLabel} />{badge}</div>
          <Tool label={t('examPaper.find.title')} onClick={() => find.open(false)}><Search className="size-4" aria-hidden /></Tool>
          {keyTool}
          <Tool label={t('examPaper.menu.print')} onClick={() => onPrint('pupil')}><Printer className="size-4" aria-hidden /></Tool>
          <Tool label={t('examPaper.menu.printKey')} onClick={() => onPrint('key')}><FileCheck2 className="size-4" aria-hidden /><Printer className="size-4" aria-hidden /></Tool>
        </div>
      )}
      {/* Written on, it is beside the title: a line here would move the paper each time the key is shown. */}
      {!edit && keyMissing && (
        <p role="status" className="flex shrink-0 items-center gap-2 border-b bg-amber-50 px-3 py-1.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          <Info className="size-3.5 shrink-0" aria-hidden />
          {keyMissing}
        </p>
      )}
      {find.node && (
        <div className="absolute inset-x-2 z-40 max-h-[60%] overflow-auto sm:inset-x-auto sm:w-96"
          style={{ top: room.top + 6, ...(!foot && { insetInlineEnd: asideWidth + 14, maxWidth: `calc(100% - ${asideWidth + 22}px)` }) }}>
          {find.node}
        </div>
      )}
      {file.notice && !sheetOnly && (
        <div ref={noticeRef} className="absolute start-0 end-0 z-20" style={{ top: room.top, ...(!foot && { insetInlineEnd: asideWidth }) }}>{file.notice}</div>
      )}
      {dropping && (
        <div className="pointer-events-none absolute inset-0 z-50 flex items-center justify-center rounded-xl bg-primary/10 outline-2 -outline-offset-4 outline-dashed outline-primary">
          <p role="status" className="flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-lg"><Upload className="size-4" aria-hidden />{t('examPaper.word.drop')}</p>
        </div>
      )}
      {proposing && !find.node && !sheetOnly && !changing && found.suggestions.length > 0 && (
        <div className="absolute inset-x-2 z-40 max-h-[60%] overflow-auto sm:inset-x-auto sm:w-88"
          style={{ top: room.top + 6, ...(!foot && { insetInlineEnd: asideWidth + 14, maxWidth: `calc(100% - ${asideWidth + 22}px)` }) }}>
          <SuggestionCard paper={editor.paper} latest={latest} pages={paperRef} found={found} byKeyboard={proposing.byKeyboard} onTake={takeExercises}
            onChange={(suggestion) => { readAgain(); setChanging(new Set(suggestion.items)); }}
            onClose={(focused) => { setProposing(null); if (focused) backToPaper(); }} />
        </div>
      )}
      {changing && (
        // Its keys are its own: the builder hears the page's.
        <div className="contents" onKeyDown={(event) => event.stopPropagation()}>
          <WrittenExercisesDialog open paper={editor.paper} logo={logo} ministry={ministry} only={changing} onClose={() => setChanging(null)}
            onApply={(result) => { setChanging(null); takeExercises(result); }} />
        </div>
      )}
      <div ref={paperRef} className="min-h-0 flex-1">
        <PaperDocument handle={handle} owner={documentId} editor={editor} newEditing={newEditing} describe={describe} readOnly={!edit} showKey={showKey} canSeeKey logo={logo} ministry={ministry}
          live={live} onRemoved={edit?.onPaper?.writing?.span?.removed} onChosen={onChosen} tools={tools} onPages={pagesTold} status={status}
          onFocusMode={(on) => setFocusView(on ? 'sheet' : null)}
          ribbon={{
            start: <BackLink owner={file.owner} />,
            tabs: edit ? assessmentTabs : undefined,
            file: {
              label: t('examPaper.ribbon.file'), print: false,
              actions: [
                file.onNew ? { key: 'new', label: t('examPaper.file.new'), icon: <FilePlus2 className="size-4" aria-hidden />, run: file.onNew } : null,
                file.onOpenWord ? { key: 'open', label: t('examPaper.word.menu'), icon: <FolderOpen className="size-4" aria-hidden />, keys: 'Ctrl+O', run: file.onOpenWord } : null,
                file.onSaveAs ? { key: 'saveAs', label: t('examPaper.file.saveAs'), icon: <SaveAll className="size-4" aria-hidden />, detail: file.asTemplate ? t('examPaper.file.asTemplate') : undefined, run: file.onSaveAs } : null,
                onExport ? { key: 'word', label: t('examPaper.export.word'), icon: <FileDown className="size-4" aria-hidden />, run: () => onExport('pupil') } : null,
                { key: 'pdf', label: t('examPaper.export.pdf'), icon: <FileText className="size-4" aria-hidden />, run: () => onPrint('pupil', true) },
                { key: 'print', label: t('examPaper.file.print'), icon: <Printer className="size-4" aria-hidden />, keys: 'Ctrl+P', run: () => onPrint('pupil') },
                file.onOptions ? { key: 'options', label: t('examPaper.file.options'), icon: <SlidersHorizontal className="size-4" aria-hidden />, run: file.onOptions } : null,
              ],
            },
            checks: edit?.onSpellcheck ? [{ key: 'spelling', label: t('examPaper.spelling.open'), icon: <SpellCheck2 className="size-4" aria-hidden />, keys: 'F7', run: edit.onSpellcheck }] : undefined,
            title: <PaperTitle examLabel={file.examLabel} onDetails={file.onDetails} />,
            end: (
              <span className="flex items-center gap-1">
                <SaveState {...file.save} short={!large} keepRoom />
                {keyMissing && !foot && (
                  <SimpleTooltip content={keyMissing} side="bottom">
                    <span role="status" tabIndex={0} aria-label={keyMissing} className="flex h-7 shrink-0 items-center gap-1 px-1 text-xs font-semibold tabular-nums text-green-700 dark:text-green-400">
                      <FileCheck2 className="size-3.5" aria-hidden /><span aria-hidden>{keyCount.keyed}/{keyCount.total}</span>
                    </span>
                  </SimpleTooltip>
                )}
                <SuggestionChip count={found.suggestions.length} open={proposing !== null} onOpen={(byKeyboard) => setProposing((open) => (open ? null : { byKeyboard }))} />
                {edit?.review && <ReviewChip review={edit.review} paper={paper} checklist={!foot} short head={summary} />}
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
                    <Send className="size-4" aria-hidden /><span className="max-lg:hidden">{t('examPaper.actions.publish')}</span>
                  </NButton>
                )}
              </span>
            ),
          }} />
      </div>
      {question && settings?.id === question.question.id && <QuestionSettings question={question.question} onChange={question.onChange} subLabels={question.subLabels} target={question.target} at={settings.at} isOpener={isSettingsButton} onLeave={() => settingsButton()?.focus()} onAll={question.onEdit} onClose={() => setSettings(null)} />}
      {textTools && !sheetOnly && createPortal(<FloatingBar target={overText}>{textTools}</FloatingBar>, document.body)}
      {aside && !sheetOnly && (
        <div data-builder-panel="" className={cn('absolute end-0 z-30 flex max-w-full')} style={{ width: asideWidth, top: room.top, bottom: room.bottom }}>{aside.node}</div>
      )}
    </section>
  );
}
