'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useLayoutEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { BookOpenText, Trash2 } from 'lucide-react';
import { cn, NErrorState, NForbiddenState, NLoadingState, SimpleTooltip, toast, useMediaQuery } from 'najm-kit';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'najm-i18n/react';
import { EXAM_PAPER_LIMITS, FREE_IMAGE_MM, freeTextFits, examPaperFacts, subjectPaperLanguage, withExamFacts, type ExamPaper, type ExamPaperPart, type ExamPaperImport, type ExamPaperHeader, type ExamPaperKind, type ExamPaperLanguage, type ExamPaperNumbering, type ExamPaperNumberStyle, type ExamPaperScoring, type ExamPaperSubLabels, type ExamBankEntry, type ExamPaperState, type ExamPaperStatus, type ExamPaperQuestion, type ExamPaperVersion, type ExamQuestionType, type FreeTextBlock } from '@sms/contracts';
import { isAuthorizationError, isConflictError } from '@/services/apiError';
import { useAcademicYearScope } from '@/features/AcademicYears/hooks/useYearScopedQuery';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { useSchoolPrintBranding } from '@/hooks/useSchoolPrintOptions';
import { printSchoolDocument } from '@/shared/schoolPrintDocument';
import {
  addPart, addSavedExercise, exercisePictureExcess, insertPaperQuestion, clearedPaper, DEFAULT_IMAGE_WIDTH, copySavedExercise, copySavedQuestion, createQuestion, duplicatePart, duplicateQuestion, emptyPaper, findQuestion, groupEnd, groupStart, isMathSubject, isPaperBlank, newPaperId,
  groupPoints, nextQuestionPoints, partLanguage, pointsLeft, scalingLimit, spreadPartPoints,
  moveQuestionBy, nextPaperIssue, normalizePaper, paperExamLabel, paperIssueKey, paperIssues, paperKeyCount, paperKeyIssues, questionKeyState, showsPoints, scoredPoints, sectionScores, questionCount, questionNames, questionNumbers, removePart, removeQuestion,
  TEXT_FOLD, updatePart, updateQuestion, type IssuePlace, type PaperIssue, type PointsLimit, type QuestionIssue,
} from '../config/examPaperModel';
import { afterSelection, freeValue, putWriting, writingRequestFits, withWritingBlock, writingAt, type FreeSelection } from '../config/paperFreeText';
import { applyInstructionPoints, breakPage, writingState, type WritingState } from '../config/writingFormat';
import { takePaste, type PasteWarning } from '../config/writingPaste';
import { moveFreeParagraphs } from '../config/freeLines';
import { placeFreeBlock } from '../config/paperMove';
import { withExercisesNumbered } from '../config/exerciseNumbering';
import { applyTemplate, type ExamPaperTemplate } from '../config/examPaperTemplates';
import { includeWriting, withBoxes } from '../config/includeWriting';
import { withPictureLine } from '../config/pictureLine';
import { cellPictureData, isPictureFile, paperImageCount, paperImageData, paperItemPictureCount, redrawnWidth } from '../config/paperImage';
import { emptyShape } from '../config/paperShapes';
import { isDocx, isPdf, withImportedPaper } from '../config/paperImport';
import { clearPaperFiles, filesForPaper } from '../../import/pendingImport';
import { convertWriting as writingToConvert } from '../config/paperConvert';
import { DOCX_GAPS, DOCX_LIMITS, DocxRefused, pictureSize, pictureTooLarge, readExamDocx, type DocxGap, type DocxPage, type DocxPicture, type DocxWriting } from '../config/docxWriting';
import { paperCorrection, wordCorrection } from '../config/correctionSheet';
import { openWord, withOriginalHeader, withSchoolHeader, type WordFile, type WordOpened } from '../config/wordOpen';
import { hasWordContent, placeWordItems, resolveDocxPictures, withWordPage, type CellPictureSize, type WordItem, type WordPlacement } from '../config/paperWordImport';
import { forgetImportPages } from '../config/paperImportPictures';
import type { ExportNote } from '../config/paperDocx';
import { paperAsKept, paperShown, suggestedPaperTitle } from '../config/paperShown';
import { downloadPaperWord } from './paperWordFile';
import { WordExportDialog } from './WordExportDialog';
import { assessmentKind } from '../config/paperLabels';
import { MINISTRY_EMBLEM, paperPrintHtml } from '../config/paperDocument';
import { isAnswerField, issueOnPaper } from '../config/paperEdits';
import { BLOCK, readKey } from '../config/paperPages';
import { shortcutKey } from '../config/shortcutKey';
import { defaultPrompt } from '../config/paperPrompts';
import { useExamPaper, useExamPaperMutations, useExamSave } from '../hooks/useExamPaper';
import { useExams } from '../../hooks/useExams';
import { examTypeForPaperKind } from '../../config/examOptions';
import ExamForm from '../../components/ExamForm';
import AssessmentForm from '@/features/Assessments/components/AssessmentForm';
import { useAssessments } from '@/features/Assessments/hooks/useAssessments';
import { versionTime } from '../config/paperConflict';
import { PAPER_OWNERS, type PaperOwner } from '../config/paperOwner';
import { useExamPaperEditor } from '../hooks/useExamPaperEditor';
import { browserUndoStorage, dropAside, readAside } from '../config/paperUndoStore';
import { alike } from '../adapter/alike';
import { PaperConflictDialog } from './PaperConflictDialog';
import { PaperVersionsDialog } from './PaperVersionsDialog';
import { TemplatesDialog } from './TemplatesDialog';
import { usePaperHeaderFields } from './PaperHeaderForm';
import { PaperSummary, type PaperFile } from './BuilderHeader';
import { tableEditor } from './FreeTable';
import { imageEditor } from './FreeImage';
import { sheetClipboard } from './sheetClipboard';
import { linesEditor, type LinesCommand } from './FreeLines';
import { BLOCK_ID } from '../adapter/schoolHost';
import { blankTable, type TableCell } from '../config/freeTable';
import { cellId, cellOfId, writingOf } from '../config/tableWriting';
import { hasPictureRoom, pictureRatio } from '../config/freeImage';
import { TableDialog, PrintCheckDialog, PublishDialog, ShortcutsDialog } from './BuilderDialogs';
import { AiConvertDialog } from './AiConvertDialog';
import { ImportPaperDialog } from './ImportPaperDialog';
import { WordImportDialog, type WordRead } from './WordImportDialog';
import { WordOpenedNotice } from './WordOpenedNotice';
import { PaperOptionsDialog } from './PaperOptionsDialog';
import { SaveAsDialog } from './SaveAsDialog';
import { usePaperCopy } from '../hooks/usePaperCopy';
import type { PageFrame } from '../config/paperPage';
import { ConvertQuestionDialog } from './ConvertQuestionDialog';
import { WrittenExercisesDialog } from './WrittenExercisesDialog';
import { spanKept, spanPieces, spanRange, spansUnits } from '../config/paperSpan';
import { convertSource, gatheredSource, type ConvertSource } from '../config/writingQuestion';
import { detachQuestion } from '../config/detachQuestion';
import { framedExercises, readWrittenExercises } from '../config/writtenExercises';
import { equationAt, placeEquation, type EquationStart, type PaperEquation } from '../config/equation';
import { EquationDialog } from './EquationDialog';
import { PointsDialog } from './PointsDialog';
import { sectionsMatch, useSectionLine } from './useSectionLine';
import { RescaleDialog, rescaledPaper, type Rescale } from './RescaleDialog';
import { SpellingDialog } from './SpellingDialog';
import { applyCorrection, type SpellFinding, type SpellPlace } from '../config/paperSpelling';
import { patchText, withTextStyleToggled } from '../config/paperBold';
import { usePaperFind } from './PaperFind';
import type { PaperDocumentHandle } from './PaperDocument';
import { PreviewPanel, type PreviewPanelProps, type PrintKind } from './PreviewPanel';
import { QuestionRibbonTools } from './ribbonTabs';
import { PartLanguage } from './partLanguage';
import { changedText } from '../config/changedText';
import { fieldKey, QuestionTools, type FieldPlace, type PaperEdit } from './PaperEditing';
import type { OnQuestionChange } from './QuestionRow';
import { TextBar } from './QuestionSettings';
import type { PaperLayout, QuestionLayout } from './PaperFormat';
import { BuilderPanel, FormatChoices, InPartLanguage, PanelTip, type BuilderPanelKind, type PanelView } from './BuilderPanel';
import { MediaPlaceChoice, QuestionEditor } from './QuestionRow';
import { PictureEditor } from './PictureEditor';
import { ShapeEditor } from './ShapeEditor';
import { QuestionsTab } from './QuestionsTab';
import { PaperOutline } from './PaperOutline';
import { paperOutline, type OutlineEntry } from '../config/paperOutline';
import { ReadingTextFields } from './ReadingTextCard';
import { QuestionTypesDialog } from './QuestionTypesDialog';
import { BankBrowser, SaveToBankDialog, type BankTextChoice } from './QuestionBank';
import { ReuseDialog } from './ReuseDialog';
import { useUndoToast } from './undoToast';
import { applySavedTemplate, isLookOnly, placeAfterQuestion, placeSelection, reuseItems } from '../config/paperReuse';
import { useBankMutations } from '../hooks/useQuestionBank';

/** najm-editor's sheet, loaded only where a paper is opened in it. */
const DocumentPanel = dynamic(() => import('./DocumentPanel').then((module) => module.DocumentPanel), { ssr: false });

/** A subject read as Arabic: its name in Arabic letters, or named "Arabe". */
const subjectLanguage = (subject: ExamPaperState['exam']['subject']): ExamPaperLanguage => subjectPaperLanguage(subject?.name);

/** A text on the paper to type in at once, by its name (PaperEdit.focus), and where in it. */
type PaperFocus = { key: string; at?: FieldPlace };

/** The paper a first opening starts from; the exam's own facts (subject, level, session, duration, total) are laid over it. */
/** The types set on the paper itself, with tools of their own over them in place of the question's dark bar and form. */
const ON_PAPER_TOOLS: readonly ExamQuestionType[] = ['figure', 'table', 'classify'];

/**
 * What the paper is written in: najm-editor (`document`, E11 of the reusable
 * editor plan), or the builder's own sheets (`paper`), chosen once when it is
 * opened. Both write the same paper, with the same steps and saves.
 */
export type PaperView = 'paper' | 'document';

/** The view a paper's address asks for: najm-editor's, unless `?editor=old`, kept to compare until the builder's own sheets go. */
export const paperViewOf = (search: { get: (name: string) => string | null }): PaperView => (search.get('editor') === 'old' ? 'paper' : 'document');

/** What the exam's creation chose for its first paper: whether it prints points. */
export type PaperStart = { showPoints: boolean | null };

function startingPaper(state: ExamPaperState, school: { name: string; nameAr?: string | null }, start: PaperStart | null, owner: PaperOwner): ExamPaper {
  const language = subjectLanguage(state.exam.subject);
  // A test (Planning's, or a new exam) and an assessment are class tests: the school's own layout, its points printed unless the creation said not.
  const kind: ExamPaperKind = owner === 'assessments' || state.exam.type === 'test' ? 'continuous' : 'provincial';
  const classTest = kind === 'continuous';
  const paper = emptyPaper({
    language,
    header: {
      kind,
      showPoints: classTest ? start?.showPoints ?? true : true,
      school: (language === 'ar' ? school.nameAr : null) || school.name,
    },
  });
  // Nothing on it: no reading text, no part. The bar adds what the paper needs, each shown at once to type in.
  return clearedPaper(paper);
}

/**
 * The exam's own form, in the builder's Details panel: what the paper prints of
 * the exam is changed here, for every section's exam the paper is written
 * for, as the exams list saves a Planning row.
 */
function ExamFormSection({ owner, examId, targetIds, titleAside, statusAside, onChanged }: {
  owner: PaperOwner;
  examId: string;
  targetIds: readonly string[];
  /** The paper's own header fields, placed in the exam's form. */
  titleAside: ReactNode;
  statusAside: ReactNode;
  onChanged: () => Promise<unknown>;
}) {
  const { t } = useTranslation();
  const { exam } = useExams({ examId: owner === 'exams' ? examId : undefined, enabled: false });
  const { assessment } = useAssessments({ assessmentId: owner === 'assessments' ? examId : undefined, enabled: false });
  const { mutateAsync } = useExamSave(owner);
  const save = useCallback(async (data) => {
    try {
      await mutateAsync({ ids: targetIds, data });
      await onChanged();
    } catch {
      toast.error(t(PAPER_OWNERS[owner].saveFailed));
    }
  }, [mutateAsync, onChanged, owner, t, targetIds]);
  const record = owner === 'exams' ? exam : assessment;
  if (!record) return <NLoadingState surface="panel" className="min-h-40" />;
  // Keyed by the record alone: a save read back must not rebuild the form under the teacher's cursor.
  return owner === 'exams'
    ? <ExamForm key={record.id} exam={record} onSubmit={save} embedded autoSave titleAside={titleAside} statusAside={statusAside} />
    : <AssessmentForm key={record.id} assessment={record} onSubmit={save} embedded autoSave titleAside={titleAside} statusAside={statusAside} />;
}

/**
 * The paper's type is the exam's, chosen once in the paper's header: when it
 * changes (by hand, a template or an undo), every section's exam follows.
 */
function useExamTypeFollowsPaper(kind: ExamPaperKind, current: string, targetIds: readonly string[], enabled: boolean, onChanged: () => Promise<unknown>) {
  const { t } = useTranslation();
  const { mutateAsync } = useExamSave();
  const last = useRef(kind);
  useEffect(() => {
    if (last.current === kind) return;
    last.current = kind;
    const type = examTypeForPaperKind(kind, current);
    if (!enabled || type === current) return;
    void mutateAsync({ ids: targetIds, data: { type } }).then(onChanged, () => toast.error(t('examPaper.examSaveFailed')));
  }, [kind, current, targetIds, enabled, onChanged, mutateAsync, t]);
}

/** The page is too old for the paper: said until it is loaded again. */
const OUTDATED_TOAST = 'exam-paper-outdated';
/** The warning that a version was not kept: one at a time. */
const VERSION_TOAST = 'exam-paper-version';
/** A version asked for again when this page's own autosave went before it. */
const KEEP_TRIES = 3;

/** A Word picture drawn and made small here, as one inserted by hand: nothing leaves the device. */
const preparePicture = async (picture: DocxPicture, cell?: CellPictureSize) => {
  if (picture.bytes.length > DOCX_LIMITS.pictureBytes || pictureTooLarge(picture.bytes)) throw new Error('Picture too large');
  // Like Teacher Files, let Najm clean the pixels and validate any embedded drawing.
  // Only a permanent crop (in a cell) discards its editable geometry.
  const size = pictureSize(picture.bytes);
  if (size) {
    const [{ redrawPicture }, { encodeAsset }] = await Promise.all([import('najm-editor/react'), import('najm-editor')]);
    const ready = await redrawPicture({ ...picture, ...size }, cell ? { ...cell, width: redrawnWidth(cell.width, size, cell.crop) } : { width: FREE_IMAGE_MM.width },
      cell ? EXAM_PAPER_LIMITS.itemPicture : EXAM_PAPER_LIMITS.image);
    if (!ready) throw new Error('Cannot prepare Word picture');
    const src = encodeAsset(ready);
    return { src, ratio: await pictureRatio(src) };
  }
  // Other browser-readable formats, e.g. WebP, may have no size in the Word reader.
  const file = new Blob([picture.bytes.slice().buffer], { type: picture.mediaType });
  const src = await (cell ? cellPictureData(file, cell.width, cell.crop) : paperImageData(file));
  return { src, ratio: await pictureRatio(src) };
};

/** The paper a paste goes on, and its one change: the paper being edited, else that one without the selection the paste takes the place of. */
type PasteTarget = { latest: () => ExamPaper; save: (next: ExamPaper) => boolean };

const isTyping = (target: EventTarget | null) => target instanceof HTMLElement
  && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

function Builder({ owner, state, examId, start, view, onExamChanged }: { owner: PaperOwner; state: ExamPaperState; examId: string; start: PaperStart | null; view: PaperView; onExamChanged: () => Promise<unknown> }) {
  const { t, language: interfaceLanguage } = useTranslation();
  const { can } = useViewerRole();
  const canEdit = can('update:exam-papers');
  // Publishing is an edit: whoever writes the paper publishes it.
  const canPublish = canEdit;
  const notify = useUndoToast();
  const { savePaper, newerPaper, publishPaper, keepVersion, isPublishing, spellcheckPaper, readPaper } = useExamPaperMutations(examId, owner);
  const canSpellcheck = canEdit && state.spellcheck;
  const canReadPaper = canEdit && state.paperImport;
  const [status, setStatus] = useState<ExamPaperStatus>(state.status);
  // A paper with nothing written in it yet starts again as a new one: empty, in its subject's language.
  const draftBlank = state.draft ? isPaperBlank(state.draft) : false;
  const startLanguage = state.draft && !draftBlank ? state.draft.language : subjectLanguage(state.exam.subject);
  const { school } = useSchoolPrintBranding(startLanguage);
  const [initial] = useState(() => {
    if (!state.draft) return startingPaper(state, school, start, owner);
    const draft = normalizePaper(state.draft);
    if (!draftBlank) return draft;
    const cleared = clearedPaper(draft);
    // Its school's name as that language writes it, when it still has the one written in the other.
    const schoolName = startLanguage === 'ar' && cleared.header.school === school.name && school.nameAr ? school.nameAr : cleared.header.school;
    return { ...cleared, language: startLanguage, header: { ...cleared.header, school: schoolName } };
  });
  // What the exam says (name, subject, level, session, duration, total) is set on the exam only:
  // the paper shows and prints it as the exam has it now, whatever a template or an old draft holds.
  const facts = useMemo(() => examPaperFacts(state.exam), [state.exam]);
  // An assessment's undo steps are kept apart from an exam's, whatever their ids.
  const recordKey = owner === 'exams' ? examId : `${owner}:${examId}`;
  const asideKey = `${useAcademicYearScope().accountScope}:${recordKey}`;
  // The newer copy saved elsewhere, asked about once found; closed, it is opened again from the save status.
  const [choosing, setChoosing] = useState(false);
  const editor = useExamPaperEditor({
    initial,
    save: canEdit ? savePaper : null,
    newer: newerPaper,
    asSaved: (paper) => normalizePaper(withExamFacts({ ...paper, freeBlocks: paper.freeBlocks ?? [] }, facts)),
    onSaved: (saved) => setStatus(saved.status),
    onConflict: () => setChoosing(true),
    onOutdated: () => toast.error(t('examPaper.outdated.said'), {
      id: OUTDATED_TOAST, duration: Infinity, action: { label: t('examPaper.outdated.reload'), onClick: (event) => {
        if (editor.reload()) return;
        event.preventDefault();
        toast.error(t('examPaper.outdated.recoveryFailed'), { id: 'exam-paper-recovery', duration: Infinity });
      } },
    }),
    onPaused: state.newEditing === false ? () => toast.error(t('examPaper.paused'), { id: 'exam-paper-paused' }) : undefined,
    onUnreadable: () => toast.error(t('examPaper.unreadable'), { id: 'exam-paper-unreadable' }),
    keep: { examId: recordKey, version: state.updatedAt, asideKey },
  });
  const { paper: written, change, undo, redo } = editor;
  const targetIds = useMemo(() => [...new Set([examId, ...state.targets.map((target) => target.id)])], [examId, state.targets]);
  // The school's name is the settings', in the paper's language.
  const branding = useSchoolPrintBranding(written.language).school;
  // The paper as it shows and prints, from what is written: the screen and the Word export read it the same way.
  const surroundings = useMemo(() => ({ school: { name: branding.name, nameAr: branding.nameAr }, assessmentType: owner === 'assessments' ? state.exam.type : null }),
    [branding.name, branding.nameAr, owner, state.exam.type]);
  const describe = useCallback((written: ExamPaper): ExamPaper => paperShown(written, { ...surroundings, facts }), [facts, surroundings]);
  const asKept = useCallback((kept: ExamPaper): ExamPaper => paperAsKept(kept, surroundings), [surroundings]);
  const paper = useMemo(() => describe(written), [describe, written]);
  // An exam's type follows its paper's; an assessment keeps the type chosen in its form.
  useExamTypeFollowsPaper(paper.header.kind, state.exam.type, targetIds, owner === 'exams' && can('update:exams'), onExamChanged);
  const onHeader = useCallback((patch: Partial<ExamPaperHeader>) => change((current) => ({ ...current, header: { ...current.header, ...patch } })), [change]);
  // The heading field holds what was typed: the type's name printed in its place stays its placeholder.
  const formHeader = useMemo(() => (owner === 'assessments' ? { ...paper.header, session: written.header.session } : paper.header),
    [owner, paper.header, written.header.session]);
  const { titleAside, statusAside } = usePaperHeaderFields({ header: formHeader, language: paper.language, control: state.exam.control, controls: state.exam.controls, onHeader,
    typedSession: owner === 'assessments' ? assessmentKind(state.exam.type, paper.language) : null });
  // Without the right to change the exam (or assessment), the paper's own fields stand alone.
  const examForm = can(PAPER_OWNERS[owner].update)
    ? <ExamFormSection owner={owner} examId={examId} targetIds={targetIds} titleAside={titleAside} statusAside={statusAside} onChanged={onExamChanged} />
    : <div className="grid grid-cols-1 gap-4 md:grid-cols-2">{titleAside}{statusAside}</div>;

  // What is open beside the paper, or in a sheet on a phone; nothing at first: the paper is the page.
  const [panel, setPanel] = useState<BuilderPanelKind | null>(null);
  const [openQuestionId, setOpenQuestionId] = useState<string | null>(null);
  const [focusQuestionId, setFocusQuestionId] = useState<string | null>(null);
  // What the open question's form opens on, when it opens to mend a warning: that warning's field, or the answer key's.
  const [focusIssue, setFocusIssue] = useState<QuestionIssue | 'key' | null>(null);
  // A text on the paper to type in at once (a part or a reading text just added), by its block.
  const [paperFocus, setPaperFocus] = useState<PaperFocus | null>(null);
  // A text of a question to type in once the question is chosen on najm-editor's sheet: what shows only then moves it.
  const [asked, setAsked] = useState<PaperFocus | null>(null);
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set());
  const [showKey, setShowKey] = useState(false);
  // Templates open from their button only, never by themselves.
  // Files sent from a folder open the import on them.
  const [given] = useState(() => (canEdit ? filesForPaper(owner, examId) : null));
  const givenWord = given?.length === 1 && isDocx(given[0]) ? given[0] : null;
  const [dialog, setDialog] = useState<'table' | 'publish' | 'print' | 'import' | 'shortcuts' | 'templates' | 'saveTemplate' | 'saveAs' | 'options' | 'spelling' | 'aiConvert' | 'versions' | null>(given && canReadPaper && !givenWord ? 'import' : null);
  // Marks about to be brought to another total, or parts' scores made one: shown before it is done.
  const [rescaling, setRescaling] = useState<Rescale | null>(null);
  // The types offered for a new question, and where it goes: after the open question, or at its part's end.
  // An empty paper's `partId` is null: its part is made with the question chosen, so closing the types adds nothing.
  const selection = useRef<FreeSelection | null>(null);
  const [activeCell, setActiveCell] = useState<TableCell | null>(null);
  const [activeImage, setActiveImage] = useState<string | null>(null);
  const [activeLines, setActiveLines] = useState<string | null>(null);
  const [writingFocus, setWritingFocus] = useState<FreeSelection | null>(null);
  const [inserting, setInserting] = useState<{ partId: string | null; afterId?: string; at?: FreeSelection; sub?: boolean; bank?: boolean; was?: FreeSelection; source?: ConvertSource } | null>(null);
  // Words on the paper being turned into a question, its preview open.
  const [converting, setConverting] = useState<{ source: ConvertSource; as?: ExamQuestionType } | null>(null);
  // The paper's writing read for its exercises, what was found open to choose from.
  const [recognising, setRecognising] = useState(false);
  // The question being saved to the bank, its dialog open.
  const [bankSaving, setBankSaving] = useState<string | null>(null);
  // The instruction being given points on najm-editor's sheet.
  const [marking, setMarking] = useState<{ at: FreeSelection; state: WritingState } | null>(null);
  // The equation being written or changed, its editor open, and where it goes.
  const [equation, setEquation] = useState<{ at: FreeSelection; found: PaperEquation; start?: EquationStart } | null>(null);
  // Where the teacher was writing when they asked to keep some of it for another paper, the dialog open.
  const [reusing, setReusing] = useState<{ at: FreeSelection; keys?: string[] } | null>(null);
  // The print asked for while the paper still has something to check.
  const [pendingPrint, setPendingPrint] = useState<PrintKind>('pupil');
  const [pendingPdf, setPendingPdf] = useState(false);
  // A Word file being written, then what in it differs from the paper.
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState<{ key: boolean; notes: ExportNote[] } | null>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  const inDocument = view === 'document';
  const router = useRouter();
  const { copy, copying } = usePaperCopy(owner, targetIds);
  const onSheet = useRef<PaperDocumentHandle>(null);
  /** Where the teacher is writing, for what is put there: the builder's own note of it, or the document's selection. */
  const caret = useCallback(() => (inDocument ? onSheet.current?.place() ?? null : selection.current), [inDocument]);
  // Room for a panel beside the paper; narrower, the panel is a sheet from the bottom.
  const docked = useMediaQuery('(min-width: 1024px)');

  const numbers = useMemo(() => questionNumbers(paper), [paper]);
  // As the editor names each question: « 2 », or « 2b » for a sub-question.
  const names = useMemo(() => questionNames(paper), [paper]);
  const issues = useMemo(() => paperIssues(paper), [paper]);
  // The checklist: the warnings, then the answer key's questions answered in part. Printing the pupils' paper asks about the warnings only.
  const keyIssues = useMemo(() => paperKeyIssues(paper), [paper]);
  const checks = useMemo(() => [...issues, ...keyIssues], [issues, keyIssues]);
  const questionIssueMap = useMemo(() => new Map<string, QuestionIssue[]>(
    issues.flatMap((issue) => (issue.kind === 'question' ? [[issue.questionId, issue.issues] as const] : [])),
  ), [issues]);
  const points = scoredPoints(paper);
  const sections = useMemo(() => sectionScores(paper), [paper]);
  const sectionLine = useSectionLine();
  const count = questionCount(paper);
  const keyCount = useMemo(() => paperKeyCount(paper), [paper]);
  // A part from the bank with its own reading text asks which one stays, when the paper has one.
  const paperHasText = !paper.text.none && Boolean(paper.text.body.trim());
  // As the paper lays its pages out: the publish summary says how many the team prints.
  const [pageCount, setPageCount] = useState(1);
  // The pages as the preview dealt them: where the Plan's parts and headings are.
  const [pageKeys, setPageKeys] = useState<string[][] | null>(null);
  const onSheetPages = useCallback((pages: string[][]) => { setPageCount(pages.length); setPageKeys(pages); }, []);
  const outline = useMemo(() => paperOutline(paper, pageKeys), [paper, pageKeys]);
  const targetsLabel = useMemo(() => {
    const sections = state.targets.map((target) => target.section?.name).filter(Boolean).join(', ');
    return [state.exam.class?.name, sections].filter(Boolean).join(' - ');
  }, [state]);
  const examLabel = useMemo(() => paperExamLabel(state.exam, targetsLabel, interfaceLanguage), [state.exam, targetsLabel, interfaceLanguage]);
  // What a question saved from this paper is filed under in the bank, and what the bank first shows here; the language is its part's.
  const bankFiling = useMemo(() => ({
    subjectId: state.exam.subject?.id ?? null,
    subjectName: (interfaceLanguage === 'ar' && state.exam.subject?.nameAr) || state.exam.subject?.name || '',
    level: state.exam.class?.name ?? '',
  }), [state.exam.subject, state.exam.class, interfaceLanguage]);
  const suggestedTitle = suggestedPaperTitle(paper, state.exam.subject?.name);
  // A paper without a subject yet offers every type; another subject's keeps operations, figures and charts under "Other types".
  const mathPaper = !paper.header.subject.trim() || isMathSubject(paper.header.subject);
  // A part's own language, when it is not the interface's: its form and its type picker speak it.
  const partCode = (part: ExamPaperPart) => {
    const own = partLanguage(part, paper.language);
    return own === interfaceLanguage ? null : own;
  };

  // ---- actions ------------------------------------------------------------

  /** A change that moves, copies, adds or takes away what stands on the paper: a step of its own to undo, the exercises still numbered in order. */
  const rearrange = useCallback((update: (paper: ExamPaper) => ExamPaper) => change((current) => withExercisesNumbered(current, update(current)), { undoable: true }), [change]);

  const unfold = (id: string) => setFolded((current) => (current.has(id) ? new Set([...current].filter((key) => key !== id)) : current));

  /**
   * The question chosen, and its form opened (`panel`, the default): beside
   * the paper, or in a sheet on a phone. A click on the paper only chooses it
   * on a phone, where its tools' Edit opens the form. None closes the form.
   * On najm-editor's sheet a question is set where it stands: only `form`,
   * asked for by name, opens its form, and `field` opens one of its texts.
   */
  // An answer is typed with the answer key shown alone: asked for by name, it shows it.
  const showAnswer = useCallback((key: string) => {
    const question = editor.latest().parts.flatMap((part) => part.questions).find(({ id }) => key.startsWith(fieldKey(id, '')));
    if (question && isAnswerField(question, key.slice(fieldKey(question.id, '').length))) setShowKey(true);
  }, [editor]);
  const openQuestion = useCallback((questionId: string | null, options: { focus?: boolean; panel?: boolean; issue?: QuestionIssue | 'key'; form?: boolean; field?: { at: string; words?: boolean; place?: FieldPlace } } = {}) => {
    selection.current = null;
    setActiveCell(null);
    setActiveImage(null);
    setActiveLines(null);
    setOpenQuestionId(questionId);
    setFocusQuestionId(options.focus ? questionId : null);
    setFocusIssue(options.focus ? options.issue ?? null : null);
    if (!questionId) { setAsked(null); setPaperFocus(null); setPanel((current) => (current === 'question' ? null : current)); return; }
    if (inDocument) {
      setPanel((current) => (options.form ? 'question' : current === 'plan' ? current : null));
      if (options.field) showAnswer(fieldKey(questionId, options.field.at));
      if (options.field) setAsked({ key: fieldKey(questionId, options.field.at), at: options.field.words ? 'all' : options.field.place });
    } else if (options.panel ?? true) setPanel('question');
    const place = findQuestion(editor.latest(), questionId);
    if (place) setFolded((current) => (current.has(place.part.id) ? new Set([...current].filter((id) => id !== place.part.id)) : current));
  }, [editor, inDocument, showAnswer]);

  // In the document, what the builder chooses is selected on the sheet, where the ribbon's tools and the keys act on it.
  // The text asked for opens after it: the sheet takes the keyboard as it selects.
  const selected = useRef<string | null>(null);
  useEffect(() => {
    if (!inDocument || !openQuestionId) { selected.current = null; return; }
    if (!asked && selected.current === openQuestionId) return;
    selected.current = openQuestionId;
    onSheet.current?.select(BLOCK.question(openQuestionId), asked ? () => {
      setAsked(null);
      // Taken away meanwhile, it opens nothing later.
      if (!findQuestion(editor.latest(), openQuestionId)) return;
      const place = typeof asked.at === 'object' && 'edge' in asked.at && asked.at.outside ? asked.at : null;
      if (onSheet.current?.write(asked.key, asked.at)) return;
      setPaperFocus({ ...asked, key: (place && onSheet.current?.edgeField(openQuestionId, place.edge, place.across)) || asked.key });
    } : undefined, typeof asked?.at === 'object' && 'edge' in asked.at);
  }, [asked, editor, inDocument, openQuestionId]);
  useEffect(() => {
    if (!inDocument || !writingFocus) return;
    onSheet.current?.goTo(writingFocus);
    setWritingFocus(null);
  }, [inDocument, writingFocus]);
  // The question selected on the sheet is the one open; the panel shows it if it was showing one, and a click opens it (selectFromPaper).
  const chosenOnSheet = useRef(openQuestionId);
  useEffect(() => { chosenOnSheet.current = openQuestionId; }, [openQuestionId]);
  const chooseOnSheet = useCallback((questionId: string | null) => {
    if (questionId !== chosenOnSheet.current) openQuestion(questionId, { panel: false });
  }, [openQuestion]);

  /** A text of the paper typed in, its question chosen first and no form opened: an arrow comes to it, or an undo changed it. */
  const enterField = useCallback((key: string, place: FieldPlace) => {
    if (key === BLOCK.text || editor.latest().parts.some((part) => key === BLOCK.part(part.id))) {
      openQuestion(null);
      onSheet.current?.select(key, () => { if (onSheet.current?.isDrawn(key)) setPaperFocus({ key, at: place }); }, true);
      return;
    }
    const question = editor.latest().parts.flatMap((part) => part.questions).find(({ id }) => key.startsWith(fieldKey(id, '')));
    if (!question) return;
    const at = key.slice(fieldKey(question.id, '').length);
    // A word to sort changed with the answer key hidden: seen in the bank, not in its column.
    const shown = question.type === 'classify' && !showKey ? at.replace(/^cell:/u, 'bank:') : at;
    openQuestion(question.id, { panel: false, field: { at: shown, place } });
  }, [editor, openQuestion, showKey]);
  /** The cursor to the words that are no longer those of `before`; false when no text says something else. */
  const follow = useCallback((before: ExamPaper, field?: string) => {
    const changed = changedText(before, editor.latest(), field);
    if (!changed) return false;
    if ('writing' in changed) { openQuestion(null); setWritingFocus(changed.writing); }
    else if (changed.field !== field) enterField(changed.field, changed.at);
    return true;
  }, [editor, enterField, openQuestion]);
  /** Ctrl+Z and Ctrl+Y from a question's text: the cursor goes to the words that changed, else stays where it is. */
  const historyFrom = useCallback((forward: boolean, field?: string) => {
    const before = editor.latest();
    if (!(forward ? redo() : undo())) return;
    notify(t(forward ? 'examPaper.toast.redone' : 'examPaper.toast.undone'));
    const after = editor.latest();
    if (follow(before, field)) return;
    // Its question taken away with the change, the keyboard goes on beside it.
    if (field && !after.parts.some((part) => part.questions.some(({ id }) => field.startsWith(fieldKey(id, ''))))) queueMicrotask(() => onSheet.current?.focus());
  }, [editor, follow, notify, redo, t, undo]);

  // A new question starts with its type's usual instruction, in its part's language: words on the paper, never a line
  // of dots. Its form opens on them selected, so what the teacher types takes their place.
  const addQuestionOf = useCallback((partId: string | null, type: ExamQuestionType, afterId?: string, points?: number, at?: FreeSelection, sub?: boolean) => {
    const latest = editor.latest();
    const part = partId ? latest.parts.find((item) => item.id === partId) : undefined;
    const language = part ? partLanguage(part, latest.language) : latest.language;
    const prompt = defaultPrompt(type, language);
    const question = { ...createQuestion(type, { prompt, ...(points !== undefined ? { points } : {}) }), ...(sub ? { sub: true } : {}) };
    const next = insertPaperQuestion(latest, partId, question, afterId, at);
    if (next.parts.length > EXAM_PAPER_LIMITS.parts || questionCount(next) > EXAM_PAPER_LIMITS.questions || !freeTextFits(next.freeBlocks ?? [])) {
      toast.error(t('examPaper.bank.noRoom'));
      return;
    }
    rearrange(() => next);
    openQuestion(question.id, { focus: true, issue: 'prompt', field: { at: 'prompt', words: true } });
  }, [editor, openQuestion, rearrange, t]);

  // From the bank: a question after the open question or at its part's end, a part (an exercise) after the part
  // it was taken into, with its reading text when the paper has none. Chosen on the paper; undone from its toast.
  const { mutate: countBankUse } = useBankMutations().countUse;
  const insertFromBank = useCallback((partId: string | null, entry: ExamBankEntry, afterId?: string, text?: BankTextChoice, at?: FreeSelection, sub?: boolean) => {
    if (entry.selection) {
      const placed = placeSelection(editor.latest(), entry.selection, at ?? placeAfterQuestion(editor.latest(), partId, afterId));
      if (placed.outcome !== 'placed') {
        toast.error(placed.outcome === 'pictures' ? t('examPaper.bank.tooManyPictures', { count: placed.count, room: placed.room })
          : t(placed.outcome === 'caret' ? 'examPaper.reuse.caretGone' : 'examPaper.bank.noRoom'));
        return;
      }
      if (!rearrange(() => placed.paper)) return;
      countBankUse(entry.id);
      openQuestion(null);
      setWritingFocus(placed.focus);
      notify(t('examPaper.reuse.inserted'), undo);
      return;
    }
    if (entry.exercise) {
      const latest = editor.latest();
      const excess = exercisePictureExcess(latest, entry.exercise);
      if (excess) { toast.error(t('examPaper.bank.tooManyPictures', excess)); return; }
      const copy = copySavedExercise(latest, entry.exercise, { text });
      const next = copy && addSavedExercise(latest, copy, partId ?? undefined);
      if (!copy || !next) { toast.error(t('examPaper.bank.noRoom')); return; }
      if (!rearrange(() => next)) return;
      countBankUse(entry.id);
      if (copy.part.questions[0]) openQuestion(copy.part.questions[0].id, { panel: docked });
      notify([
        t('examPaper.bank.exerciseInserted'),
        copy.textKept ? t('examPaper.bank.textKeptNote') : null,
        copy.textReplaced ? t('examPaper.bank.textReplacedNote') : null,
      ].filter(Boolean).join(' · '), undo);
      return;
    }
    if (!entry.question) return;
    const { question, lostPictures } = copySavedQuestion(editor.latest(), entry.question);
    const next = insertPaperQuestion(editor.latest(), partId, sub ? { ...question, sub: true } : question, afterId, at);
    if (next.parts.length > EXAM_PAPER_LIMITS.parts || questionCount(next) > EXAM_PAPER_LIMITS.questions || !freeTextFits(next.freeBlocks ?? [])) {
      toast.error(t('examPaper.bank.noRoom'));
      return;
    }
    if (!rearrange(() => next)) return;
    countBankUse(entry.id);
    openQuestion(question.id, { panel: docked });
    notify(t(lostPictures ? 'examPaper.bank.insertedWithoutPicture' : 'examPaper.bank.inserted'), undo);
  }, [countBankUse, docked, editor, notify, openQuestion, rearrange, t, undo]);

  const deleteQuestion = useCallback((questionId: string) => {
    const number = names.get(questionId);
    if (rearrange((current) => removeQuestion(current, questionId))) {
      if (openQuestionId === questionId) openQuestion(null);
      notify(t('examPaper.toast.questionDeleted', { number }), undo);
    }
  }, [names, notify, openQuestion, openQuestionId, rearrange, t, undo]);

  /** A question made ordinary writing again, in its place: one step, which the toast takes back too. */
  const detach = useCallback(async (questionId: string) => {
    const asked = findQuestion(editor.latest(), questionId)?.question;
    if (!asked) return;
    const ratio = asked.image && await pictureRatio(asked.image.src).catch(() => undefined);
    const done = detachQuestion(editor.latest(), questionId, ratio);
    if ('refused' in done) { toast.error(t(`examPaper.detach.refused.${done.refused}`)); return; }
    const number = names.get(questionId);
    if (!rearrange(() => done.paper)) return;
    openQuestion(null);
    // Its words have the caret, once the sheet shows them as writing.
    setWritingFocus({ ...done.at, end: done.at.start });
    notify(t(done.lost ? 'examPaper.detach.doneKey' : 'examPaper.detach.done', { number }), undo);
  }, [editor, names, notify, openQuestion, rearrange, t, undo]);

  // Points a question or a part may not carry are never sent: they stay as they were, and the teacher is told why.
  const warnPointsKept = useCallback((total: number, limit: PointsLimit) => {
    toast.warning(limit === 'part'
      ? t('examPaper.toast.partPointsKept', { total, max: EXAM_PAPER_LIMITS.totalPoints })
      : t('examPaper.toast.pointsKept', { total, max: EXAM_PAPER_LIMITS.points }), { duration: 10_000 });
  }, [t]);

  const loadTemplate = useCallback((template: ExamPaperTemplate) => {
    const replacing = !isPaperBlank(editor.latest());
    if (replacing && !window.confirm(t('examPaper.writing.replace'))) return;
    selection.current = null;
    const next = applyTemplate(editor.latest(), template);
    if (!change(() => next, { undoable: true, before: 'template' })) return;
    setOpenQuestionId(null);
    setFolded(new Set());
    // A template sets the paper's details: shown beside it where there is room.
    setPanel(template !== 'blank' && docked ? 'details' : null);
    notify(t(`examPaper.toast.template.${template}`), replacing ? undo : undefined);
    const limit = scalingLimit(next, next.header.totalPoints);
    if (limit) warnPointsKept(next.header.totalPoints, limit);
  }, [change, docked, editor, notify, t, undo, warnPointsKept]);

  const loadSavedTemplate = useCallback((entry: ExamBankEntry) => {
    if (!entry.template) return;
    // Its look alone changes the page and leaves what is written: nothing to confirm.
    const replacing = !isLookOnly(entry.template) && !isPaperBlank(editor.latest());
    if (replacing && !window.confirm(t('examPaper.writing.replace'))) return;
    const total = withExamFacts(editor.latest(), facts).header.totalPoints;
    const { paper: next, pointsKept } = applySavedTemplate(editor.latest(), entry.template, total);
    if (!writingRequestFits(next)) { toast.error(t('examPaper.bank.noRoom')); return; }
    if (!change(() => next, { undoable: true, before: 'template' })) return;
    countBankUse(entry.id);
    selection.current = null;
    openQuestion(null);
    setFolded(new Set());
    setDialog(null);
    notify(t('examPaper.templates.applied', { title: entry.title }), undo);
    if (pointsKept) warnPointsKept(total, pointsKept);
  }, [change, countBankUse, editor, facts, notify, openQuestion, t, undo, warnPointsKept]);

  const chooseCell = useCallback((cell: TableCell) => {
    const block = editor.latest().freeBlocks?.find((item) => item.id === cell.id);
    if (block?.kind !== 'table') return;
    openQuestion(null);
    setWritingFocus(null);
    setActiveCell(cell);
    selection.current = { id: block.id, partId: block.partId, beforeQuestionId: block.beforeQuestionId, start: 0, end: 0 };
  }, [editor, openQuestion]);

  // A picture chosen on the paper: what is inserted next goes after it.
  const chooseImage = useCallback((id: string) => {
    const blocks = editor.latest().freeBlocks ?? [];
    const image = blocks.find((item) => item.id === id);
    if (image?.kind !== 'image') return;
    openQuestion(null);
    setWritingFocus(null);
    setActiveImage(id);
    const siblings = blocks.filter((item) => item.partId === image.partId && item.beforeQuestionId === image.beforeQuestionId);
    const after = siblings[siblings.indexOf(image) + 1];
    selection.current = { partId: image.partId, beforeQuestionId: image.beforeQuestionId, beforeBlockId: after?.id, start: 0, end: 0 };
  }, [editor, openQuestion]);

  // An answer area chosen on the paper: its tools open, and what is inserted next goes after it.
  const chooseLines = useCallback((id: string) => {
    const blocks = editor.latest().freeBlocks ?? [];
    const area = blocks.find((item) => item.id === id);
    if (area?.kind !== 'lines') return;
    openQuestion(null);
    setWritingFocus(null);
    setActiveLines(id);
    const siblings = blocks.filter((item) => item.partId === area.partId && item.beforeQuestionId === area.beforeQuestionId);
    const after = siblings[siblings.indexOf(area) + 1];
    selection.current = { partId: area.partId, beforeQuestionId: area.beforeQuestionId, beforeBlockId: after?.id, start: 0, end: 0 };
  }, [editor, openQuestion]);

  const actions = useMemo(() => ({
    openWriting: (at: FreeSelection) => {
      setPanel(null);
      const kind = at.id ? editor.latest().freeBlocks?.find((block) => block.id === at.id)?.kind : undefined;
      if (kind === 'table') chooseCell({ id: at.id!, row: 0, column: 0 });
      else if (kind === 'image') chooseImage(at.id!);
      else if (kind === 'lines') chooseLines(at.id!);
      else setWritingFocus(at);
    },
    openQuestion: (questionId: string | null, options?: { focus?: boolean }) => openQuestion(questionId, options),
    changeQuestion: (questionId: string, update: Parameters<typeof updateQuestion>[2], options?: { undoable?: boolean }) => {
      change((current) => updateQuestion(current, questionId, update), options);
    },
    duplicateQuestion: (questionId: string) => {
      let copy: string | null = null;
      rearrange((current) => { const result = duplicateQuestion(current, questionId); copy = result.id; return result.paper; });
      if (copy) openQuestion(copy, { focus: true, panel: docked });
    },
    deleteQuestion,
    addQuestion: (partId: string, type: ExamQuestionType) => {
      addQuestionOf(partId, type, undefined, nextQuestionPoints(pointsLeft(withExamFacts(editor.latest(), facts), partId)));
    },
    // Overwrites points typed by hand, so it can be undone from its toast as from Ctrl+Z.
    spreadPart: (partId: string) => {
      const part = editor.latest().parts.find((item) => item.id === partId);
      if (!part) return;
      if (!spreadPartPoints(editor.latest(), partId)) {
        if (part.planned > part.questions.length * EXAM_PAPER_LIMITS.points) { warnPointsKept(part.planned, 'question'); return; }
        toast.error(t('examPaper.part.cannotSpread', { count: part.questions.length, planned: part.planned }));
        return;
      }
      if (change((current) => spreadPartPoints(current, partId) ?? current, { undoable: true })) {
        notify(t('examPaper.toast.pointsSpread', { planned: part.planned, count: part.questions.length }), undo);
      }
    },
    changePart: (partId: string, patch: Parameters<typeof updatePart>[2]) => change((current) => updatePart(current, partId, patch)),
    deletePart: (partId: string) => {
      const part = editor.latest().parts.find((item) => item.id === partId);
      if (editor.latest().freeBlocks?.some((b) => b.partId === partId) && !window.confirm(t('examPaper.writing.remove'))) return;
      if (rearrange((current) => removePart(current, partId))) {
        notify(t('examPaper.toast.partDeleted', { name: part?.title.trim() || t('examPaper.part.untitledShort') }), undo);
      }
    },
    addPart: () => change((current) => addPart(current), { undoable: true }),
    duplicatePart: (partId: string) => {
      let copy: string | null = null;
      rearrange((current) => { const result = duplicatePart(current, partId); copy = result.id; return result.paper; });
      if (copy) notify(t('examPaper.toast.partDuplicated'), undo);
      else toast.error(t('examPaper.toast.partNotDuplicated'));
    },
    // Parts made one score again: what that makes of their marks is shown first.
    setScoring: (scoring: ExamPaperScoring) => {
      if (scoring === 'part') change((current) => ({ ...current, header: { ...current.header, scoring } }), { undoable: true });
      else if (editor.latest().header.scoring) setRescaling('combine');
    },
    setNumberStyle: (numberStyle: ExamPaperNumberStyle) => change((current) => ({ ...current, header: { ...current.header, numberStyle } }), { undoable: true }),
    setNumbering: (numbering: ExamPaperNumbering) => rearrange((current) => ({ ...current, header: { ...current.header, numbering } })),
    move: (next: ExamPaper, kind: 'question' | 'part') => {
      rearrange(() => next);
      notify(kind === 'part' ? t('examPaper.toast.partMoved') : t('examPaper.toast.questionMoved'), undo);
    },
    toggleFold: (partId: string, fold?: boolean) => setFolded((current) => {
      const next = new Set(current);
      if (fold ?? !current.has(partId)) next.add(partId); else next.delete(partId);
      return next;
    }),
  }), [addQuestionOf, change, chooseCell, chooseImage, chooseLines, deleteQuestion, docked, editor, facts, notify, openQuestion, rearrange, t, undo, warnPointsKept]);

  // A new question goes after the open one, or at the end of the last part; a paper without a part takes one first.
  const insertPlace = useCallback((): { partId: string | null; afterId?: string; at?: FreeSelection } => {
    const latest = editor.latest();
    const place = openQuestionId ? findQuestion(latest, openQuestionId) : null;
    if (place) return { partId: place.part.id, afterId: place.question.id };
    const at = caret();
    const part = latest.parts.find((item) => item.id === at?.partId);
    const validGap = at && (at.partId === null || (part && (!at.beforeQuestionId || part.questions.some((q) => q.id === at.beforeQuestionId))));
    if (at && validGap && (!at.id || writingAt(latest, at.partId, at.beforeQuestionId).some((block) => block.id === at.id))) {
      return { partId: at.partId, at };
    }
    return { partId: latest.parts.at(-1)?.id ?? null };
  }, [caret, editor, openQuestionId]);
  /** A selection over several blocks as one question holds it; null, it cannot; undefined, there is none. */
  const spanSource = useCallback((): ConvertSource | null | undefined => {
    const span = onSheet.current?.span();
    const range = span && spanRange(editor.latest(), span);
    const splits = onSheet.current?.splits();
    if (!splits && !(range && spansUnits(range))) return undefined;
    const pieces = range && !splits ? spanPieces(range) : [];
    return pieces.length && pieces.every(({ unit }) => 'block' in unit)
      ? gatheredSource(editor.latest(), pieces.map(({ unit }) => ('block' in unit ? unit.block.id : '')), pieces[0].start, pieces.at(-1)!.end) : null;
  }, [editor]);
  const restoreSelection = (at: FreeSelection) => { if (inDocument) onSheet.current?.goTo(at); else setWritingFocus(at); };
  // Words selected on the paper go into the template chosen; what no question holds stays, and the question goes after it.
  const startInsert = useCallback((bank = false) => {
    const place = { ...insertPlace(), bank };
    const { at } = place;
    if (!at) { setInserting(place); return; }
    const over = inDocument ? spanSource() : undefined;
    const source = over ?? (over === undefined && at.id && at.start !== at.end ? convertSource(editor.latest(), at) : null);
    setInserting({ ...place, at: afterSelection(at), was: at, ...(source ? { source } : {}) });
  }, [editor, inDocument, insertPlace, spanSource]);

  // A sub-question a), b)… after the open question's group: its types to choose, as for any question.
  const startSubQuestion = useCallback(() => {
    const place = openQuestionId ? findQuestion(editor.latest(), openQuestionId) : null;
    if (!place) return;
    setInserting({ partId: place.part.id, afterId: place.part.questions[groupEnd(place.part, place.index)].id, sub: true });
  }, [editor, openQuestionId]);

  const addWriting = () => {
    const place = openQuestionId ? findQuestion(paper, openQuestionId) : null;
    const partId = place?.part.id ?? paper.parts.at(-1)?.id ?? null;
    const beforeQuestionId = place?.part.questions[place.index + 1]?.id ?? null;
    const last = writingAt(paper, partId, beforeQuestionId).at(-1);
    const end = last?.kind === 'text' ? last.paragraphs.join('\n').length : 0;
    openQuestion(null);
    setWritingFocus({ partId, beforeQuestionId, id: last?.kind === 'text' ? last.id : undefined, start: end, end });
  };

  // A Word file put into the paper being written: checked in its preview, then placed as one change to undo.
  const [word, setWord] = useState<WordRead | null>(null);
  const placeWord = useCallback((items: WordItem[], placement: WordPlacement, caret: FreeSelection | null, page: DocxPage | null = null, on?: PasteTarget, showLetterhead?: boolean, frame?: PageFrame, imported = false) => {
    const placed = placeWordItems(on ? on.latest() : editor.latest(), items, placement, caret, newPaperId, page, showLetterhead, frame);
    if (placed.outcome !== 'placed') {
      toast.error(placed.outcome === 'pictures' ? t('examPaper.word.tooManyPictures', { count: placed.count, room: placed.room })
        : t(placed.outcome === 'caret' ? 'examPaper.word.caretGone' : 'examPaper.word.refused.tooLong'));
      return false;
    }
    if (on ? !on.save(placed.paper) : !change(() => placed.paper, { undoable: true, before: imported ? 'import' : undefined })) return false;
    openQuestion(null);
    setWritingFocus(placed.focus);
    return true;
  }, [change, editor, openQuestion, t]);
  /** A Word file read on this device, without AI, its pictures drawn and made small as ones inserted by hand. Null when it cannot be, and why is told. */
  const readWord = async (file: File): Promise<WordFile | null> => {
    const working = toast.loading(t('examPaper.word.opening'));
    try {
      if (file.size > DOCX_LIMITS.fileBytes) throw new DocxRefused('tooLarge');
      const { body, letterhead } = await readExamDocx(new Uint8Array(await file.arrayBuffer()));
      const heading = letterhead ? await resolveDocxPictures(letterhead, preparePicture) : undefined;
      const { items, notes } = await resolveDocxPictures(body, preparePicture);
      return { name: file.name, items, notes, heading, headerSignature: body.headerSignature, own: body.own, page: body.page, frame: body.frame };
    } catch (error) {
      toast.error(t(`examPaper.word.refused.${error instanceof DocxRefused ? error.reason : 'notDocx'}`));
      return null;
    } finally {
      toast.dismiss(working);
    }
  };
  // Fichier › Ouvrir: the file is the paper at once, as Word opens it. Work already here is kept as a version, and one click away.
  const [opened, setOpened] = useState<{ file: WordFile; before: ExamPaper; replaced: boolean; result: WordOpened; told: boolean; undone?: boolean } | null>(null);
  const openDocument = async (file: File) => {
    if (isPdf(file)) {
      toast.info(t(canReadPaper ? 'examPaper.word.pdf' : 'examPaper.paste.problems.off'), canReadPaper ? { action: { label: t('examPaper.assessmentTab.aiRead'), onClick: () => setDialog('import') } } : undefined);
      return;
    }
    const word = await readWord(file);
    if (!word) return;
    const before = editor.latest();
    const gaps = Object.fromEntries(Object.keys(DOCX_GAPS).map((gap) => [gap, t(`examPaper.word.gap.${gap}`)])) as Record<DocxGap, string>;
    const result = openWord(before, word, { newId: newPaperId, gaps, aside: state.newEditing !== false });
    if ('refused' in result) { toast.error(t(`examPaper.word.refused.${result.refused}`)); return; }
    if (!change(() => result.paper, { undoable: true, before: 'import' })) return;
    selection.current = null;
    openQuestion(null);
    setFolded(new Set());
    setWritingFocus(result.focus);
    setOpened({ file: word, before, replaced: !isPaperBlank(before), result, told: true });
    // The builder's own sheets have no notice over them: a correction is still told.
    if (inDocument) return;
    if (result.correction === null) notify(t('examPaper.word.opened.done'), undo);
    else toast.warning(t('examPaper.word.opened.correction'), { duration: Infinity });
  };
  // What was opened taken back (Ctrl+Z): nothing is left to say of it, whatever is written next. Done again, it is said again.
  const undone = useMemo(() => opened !== null && (opened.undone ? !alike(written, opened.result.paper) : alike(written, opened.before)), [opened, written]);
  if (opened && undone !== Boolean(opened.undone)) setOpened({ ...opened, undone });
  const stillOpened = opened !== null && !undone;
  const closeOpened = useCallback(() => setOpened((current) => current && { ...current, told: false }), []);
  const originalHeader = () => {
    const next = withOriginalHeader(editor.latest(), newPaperId);
    if (!next) { toast.error(t('examPaper.file.headerNoRoom')); return; }
    if (!change(() => next, { undoable: true })) return;
    closeOpened();
    notify(t('examPaper.file.headerRestored'), undo);
  };
  const schoolHeader = () => {
    if (!change((current) => withSchoolHeader(current, newPaperId), { undoable: true })) return;
    closeOpened();
    notify(t('examPaper.file.headerApplied'), undo);
  };
  const backToWork = () => {
    if (!opened) return;
    const { before } = opened;
    setOpened(null);
    openQuestion(null);
    selection.current = null;
    setWritingFocus(null);
    // The file opened is kept as a version in its turn, with what was typed in it.
    if (change(() => before, { undoable: true, before: 'restore' })) notify(t('examPaper.word.backDone'), undo);
  };

  const pickWord = (take: (file: File) => void) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) take(file);
    };
    input.click();
  };
  const chooseDocument = () => pickWord((file) => void openDocument(file));
  // Insertion: a file's writing put into this paper, where the teacher was writing or where its window says.
  const insertWord = () => {
    // Kept before the file picker takes the focus.
    const at = caret();
    pickWord(async (file) => {
      const read = await readWord(file);
      if (!read) return;
      // A correction never goes in unasked: its answers would be on the pupils' copy.
      const answers = !read.notes.some((note) => note.kind === 'answerKey') && wordCorrection(read, editor.latest().language);
      setWord({ ...read, caret: at, notes: answers ? [{ kind: 'answerKey', near: '' }, ...read.notes] : read.notes });
    });
  };
  // A Word file from a folder opens as it is; a PDF or photos wait in the AI's window, which alone can read them.
  const receiveFiles = useEffectEvent(() => {
    if (!given) return;
    clearPaperFiles();
    if (givenWord) void openDocument(givenWord);
    else if (!canReadPaper) toast.error(t('examPaper.paste.problems.off'));
  });
  const received = useRef(false);
  useEffect(() => {
    if (received.current) return;
    received.current = true;
    receiveFiles();
  }, []);
  const importWord = (placement: WordPlacement, items: WordItem[], page: DocxPage | null, review: boolean, showLetterhead?: boolean) => {
    if (!word) return;
    // Nothing left to import (everything left out by the teacher's choices): the paper stays as it is.
    if (!hasWordContent(items)) { toast.error(t('examPaper.word.nothingLeft')); return; }
    if (!placeWord(items, placement, word.caret, page, undefined, showLetterhead, word.frame, true)) return;
    setWord(null);
    if (review) setRecognising(true);
    else notify(t('examPaper.word.done'), undo);
  };

  // A paper the AI import read: added as one change to undo, to check before saving.
  const importRead = (read: ExamPaperImport) => {
    const outcome = withImportedPaper(editor.latest(), read);
    if (!change(() => outcome.paper, { undoable: true, before: 'import' })) return;
    openQuestion(null);
    if (outcome.firstPartId) setFolded((current) => new Set([...current].filter((id) => id !== outcome.firstPartId)));
    const message = [
      outcome.questions ? t('examPaper.toast.imported', { count: outcome.questions }) : null,
      outcome.text === 'added' ? t('examPaper.toast.textImported') : outcome.text === 'kept' ? t('examPaper.toast.textKept') : null,
      outcome.spread ? t('examPaper.toast.importPoints', { points: outcome.spread.points, count: outcome.spread.count }) : null,
      outcome.cut ? t('examPaper.toast.importCut') : null,
      outcome.review ? t('examPaper.toast.importReview', { count: outcome.review }) : t('examPaper.toast.importCheck'),
    ].filter(Boolean).join(' · ');
    notify(message, undo);
  };

  /** The paper saved as it is now; if it is not, why is told: the two copies on a conflict. */
  const saveNow = useCallback(async () => {
    if (await editor.flush()) return true;
    if (editor.isConflicting()) setChoosing(true);
    else toast.error(t('examPaper.save.failed'));
    return false;
  }, [editor, t]);

  // `pdf`: the same pages, the browser's print window saving them as a file; which choice does is said first.
  const printNow = useCallback(async (kind: PrintKind, pdf = false) => {
    if (!(await saveNow())) return;
    if (pdf) toast.info(t('examPaper.export.pdfHint'), { id: 'paper-pdf-hint', duration: 10_000 });
    if (inDocument) {
      if (!(await onSheet.current?.print(kind, paper.title.trim() || suggestedTitle))) toast.error(t('examPaper.toast.printFailed'));
      return;
    }
    // A teacher can switch views during a slow save. Select the requested copy immediately before cloning it.
    flushSync(() => setShowKey(kind === 'key'));
    if (!paperRef.current) return;
    const origin = window.location.origin;
    try {
      await printSchoolDocument(paperPrintHtml(paperRef.current, { title: paper.title.trim() || suggestedTitle, language: paper.language, origin }));
    } catch {
      toast.error(t('examPaper.toast.printFailed'));
    }
  }, [inDocument, paper.language, paper.title, saveNow, suggestedTitle, t]);

  // Whoever prints is told of a correction about to go to the pupils; its key is meant to have the answers.
  const printChecks = useCallback((kind: PrintKind) => (kind === 'key' ? checks : issues)
    .filter((issue) => (issue.kind === 'correction' ? kind !== 'key' : canEdit)), [canEdit, checks, issues]);
  // A writer is told first what is left to check: an empty question is printed for the whole class; the key's gaps, with the key.
  const requestPrint = useCallback((kind: PrintKind, pdf = false) => {
    if (printChecks(kind).length) {
      setPendingPrint(kind);
      setPendingPdf(pdf);
      setDialog('print');
      return;
    }
    void printNow(kind, pdf);
  }, [printChecks, printNow]);

  // The questions' points brought to the exam's total, by their weight; undone from its toast.
  const fitPoints = useCallback(() => {
    const total = paper.header.totalPoints;
    const limit = scalingLimit(editor.latest(), total);
    if (limit) { warnPointsKept(total, limit); return; }
    setRescaling('fit');
  }, [editor, paper.header.totalPoints, warnPointsKept]);
  const rescale = (mode: Rescale, keepMarks: boolean) => {
    const total = paper.header.totalPoints;
    setRescaling(null);
    if (!change((current) => rescaledPaper(current, mode, total, keepMarks), { undoable: true })) return;
    if (!keepMarks) notify(t('examPaper.toast.pointsFitted', { total }), undo);
  };

  /** The page's own save kept as a version; one made elsewhere since is shown, never kept in its place. */
  const keepSaved = useCallback(async (): Promise<'kept' | 'conflict' | 'failed'> => {
    for (let tries = 0; tries < KEEP_TRIES; tries++) {
      const sent = editor.revision();
      try {
        await keepVersion(sent);
        return 'kept';
      } catch (error) {
        if (!isConflictError(error)) return 'failed';
        // Typing went on: this page has saved again since, and that save is the one to keep.
        if (editor.revision().updatedAt !== sent.updatedAt) continue;
        const found = await editor.settle();
        if (found !== 'own') return found;
      }
    }
    return 'failed';
  }, [editor, keepVersion]);

  // Asked for by name, unlike the saves made while typing: a version to come back to. The words are saved even
  // when it is not kept, and that is said apart.
  const save = useCallback(async () => {
    const run = async () => {
      if (!(await saveNow())) return;
      notify(t('examPaper.toast.saved'));
      if (await keepSaved() !== 'failed') { toast.dismiss(VERSION_TOAST); return; }
      toast.warning(t('examPaper.toast.versionFailed'), {
        id: VERSION_TOAST, duration: 20_000, action: { label: t('examPaper.versions.retry'), onClick: () => { void run(); } },
      });
    };
    await run();
  }, [keepSaved, notify, saveNow, t]);
  // Its button saves this paper: it goes with it.
  useEffect(() => () => { toast.dismiss(VERSION_TOAST); }, []);

  /** An earlier version in place of the paper: a change like another, saved at once, the paper it replaces kept in turn. */
  const restoreVersion = async (version: ExamPaperVersion, held: ExamPaper) => {
    setDialog(null);
    if (!(await saveNow())) return;
    selection.current = null;
    setWritingFocus(null);
    openQuestion(null);
    change(() => normalizePaper(withExamFacts(held, facts)), { undoable: true, before: 'restore' });
    if (await saveNow()) notify(t('examPaper.versions.restored', { time: versionTime(version.savedAt, interfaceLanguage) }), undo);
  };

  const publish = async () => {
    if (!(await saveNow())) { if (editor.isConflicting()) setDialog(null); return; }
    try {
      const published = await publishPaper(editor.revision()).catch(async (error: unknown) => {
        // Saved elsewhere since: published only when that is this page's own save.
        const found = isConflictError(error) ? await editor.settle() : 'failed';
        if (found === 'own') return publishPaper(editor.revision());
        if (found === 'conflict') return null;
        throw error;
      });
      if (!published) { setDialog(null); return; }
      setStatus(published.status);
      editor.adopt(published.updatedAt);
      setDialog(null);
      notify(t('examPaper.toast.published', { targets: targetsLabel }));
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : t('examPaper.toast.publishFailed'));
    }
  };

  // A draft left on a conflict the last time is offered back, once: taken or not, it is no longer kept.
  const offerAside = useEffectEvent(() => {
    const storage = canEdit ? browserUndoStorage() : null;
    const aside = storage && readAside(storage, asideKey);
    if (!storage || !aside) return null;
    const drop = () => dropAside(storage, asideKey);
    if (alike(aside, editor.latest())) { drop(); return null; }
    return toast(t('examPaper.conflict.aside'), {
      duration: Infinity,
      action: { label: t('examPaper.conflict.asideTake'), onClick: () => { drop(); if (change(() => aside, { undoable: true, before: 'replace' })) openQuestion(null); } },
      cancel: { label: t('examPaper.conflict.asideLeave'), onClick: drop },
    });
  });
  useEffect(() => {
    // Once the page stands: an effect run twice, as in development, would leave two offers.
    let offer: ReturnType<typeof offerAside> = null;
    const timer = setTimeout(() => { offer = offerAside(); });
    return () => { clearTimeout(timer); if (offer !== null) toast.dismiss(offer); };
  }, []);

  // Adding or removing the reading text is a step of its own to undo; typing in it, one while it goes on.
  const changeText = (patch: Partial<ExamPaper['text']>) => {
    change((current) => ({ ...current, text: patchText(current.text, patch) }), patch.none === undefined ? undefined : { undoable: true });
    if (patch.none === false) unfold(TEXT_FOLD);
    if (patch.none === true) notify(t('examPaper.toast.textRemoved'), undo);
  };

  const recogniseExercises = () => {
    const latest = editor.latest();
    if (!framedExercises(latest) && !readWrittenExercises(latest).items.length) { toast.error(t('examPaper.exercises.none')); return; }
    setRecognising(true);
  };

  // The writing read by the AI and proposed as questions; nothing written, nothing to read.
  const convertWithAi = () => {
    if (!writingToConvert(editor.latest())) { toast.error(t('examPaper.aiConvert.nothing')); return; }
    setDialog('aiConvert');
  };

  // From the bar: a new part or reading text shows on the paper at once, open to type its title or its words.
  // On najm-editor's sheet it is selected first: the sheet takes the keyboard with it, then the field does.
  const typeIn = (key: string) => {
    if (inDocument && onSheet.current) onSheet.current.select(key, () => setPaperFocus({ key }));
    else setPaperFocus({ key });
  };
  const addPartOnPaper = () => {
    let partId: string | undefined;
    if (change((current) => { const next = addPart(current); partId = next.parts.at(-1)?.id; return next; }, { undoable: true }) && partId) {
      openQuestion(null);
      typeIn(BLOCK.part(partId));
    }
  };
  const addTextOnPaper = () => {
    changeText({ none: false });
    openQuestion(null);
    // Beside the paper, its panel too: its line numbers, and the way to take it off again.
    if (docked && !inDocument) setPanel('text');
    typeIn(BLOCK.text);
  };
  // The Insert menu's picture: chosen from the files, put under the chosen question's instruction, its settings
  // (width, cut from the paper) then in its form. One step to undo.
  // In the document it is set on the paper, where it prints.
  const roomForPicture = (questionId: string) => {
    const had = Boolean(findQuestion(editor.latest(), questionId)?.question.image);
    if (had || paperImageCount(editor.latest()) < EXAM_PAPER_LIMITS.images) return true;
    toast.error(t('examPaper.insert.noRoom'));
    return false;
  };
  /** `line`: the paragraph of its words it stands under, where it has no picture yet. */
  const setPicture = async (questionId: string, file: Blob, line: number | null = null) => {
    if (!isPictureFile(file)) { toast.error(t('examPaper.question.pictureNotPicture')); return; }
    try {
      const src = await paperImageData(file);
      if (!roomForPicture(questionId)) return;
      actions.changeQuestion(questionId, (current) => (current.image ? { ...current, image: { ...current.image, src } } : withPictureLine({ ...current, image: { src, width: DEFAULT_IMAGE_WIDTH } }, line)), { undoable: true });
      if (!inDocument) showMedia(questionId, 'image');
    } catch {
      toast.error(t('examPaper.question.pictureUnreadable'));
    }
  };
  const pickPicture = (questionId: string, line?: number | null) => {
    if (!roomForPicture(questionId)) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => { const file = input.files?.[0]; if (file) void setPicture(questionId, file, line); };
    input.click();
  };
  const insertPicture = () => { if (openQuestionId) pickPicture(openQuestionId, onSheet.current?.line(openQuestionId)); };
  // The Insert menu's shape: an empty one under the chosen question's instruction, chosen and sized in its form.
  const insertShape = () => {
    const questionId = openQuestionId;
    const question = questionId ? findQuestion(editor.latest(), questionId)?.question : null;
    if (!questionId || !question || question.type === 'label') return;
    if (!question.shape) actions.changeQuestion(questionId, { shape: emptyShape() }, { undoable: true });
    showMedia(questionId, 'shape');
  };
  // A question's picture or shape has a panel of its own, apart from the question's form: a click on it on the paper,
  // or the Insert menu. Its question stays chosen, its tools over it.
  const showMedia = (questionId: string, kind: 'image' | 'shape') => {
    openQuestion(questionId, { panel: false });
    setPanel(kind);
  };
  // What the paper's own fields call on: they are made once, these with each change.
  const media = useRef<{ pickPicture: typeof pickPicture; setPicture: typeof setPicture; showMedia: typeof showMedia } | null>(null);
  useLayoutEffect(() => { media.current = { pickPicture, setPicture, showMedia }; });
  // A click on the reading text, where the panel has room beside the paper: the text's panel. A phone types on the paper.
  const showTextPanel = () => {
    openQuestion(null);
    setPanel('text');
  };

  // The plan holds what is not typed on the paper: a part's planned points, the reading text's options, the order.
  const showPlan = (unfolded?: string) => {
    if (unfolded) unfold(unfolded);
    openQuestion(null);
    setPanel('plan');
  };

  // Each warning opens where it is mended: the question's form on its content, at the field it is about (`code`, else
  // its first), or at the answer key's; the exam's details (its total); the plan.
  const fix = (issue: PaperIssue, code?: QuestionIssue) => {
    setDialog(null);
    // Answers are typed on the paper, its key shown; on the builder's own sheet, a problem's alone.
    if (issue.kind === 'key' && inDocument) setShowKey(true);
    else if (issue.kind === 'key' && findQuestion(editor.latest(), issue.questionId)?.question.type === 'problem') setShowKey(true);
    if (issue.kind === 'question' || issue.kind === 'key') {
      const about = issue.kind === 'key' ? 'key' : code ?? issue.issues[0];
      const question = findQuestion(editor.latest(), issue.questionId)?.question;
      const place = question ? issueOnPaper(question, about) : null;
      openQuestion(issue.questionId, { focus: true, issue: about, field: place ?? undefined });
      return;
    }
    if (issue.kind === 'total') { openQuestion(null); setPanel('details'); return; }
    if (issue.kind === 'group') { openQuestion(issue.questionId, { focus: true }); return; }
    if (issue.kind === 'correction' && issue.questionId) { openQuestion(issue.questionId, { focus: true }); return; }
    if (issue.kind === 'mark' || issue.kind === 'scale' || (issue.kind === 'correction' && issue.blockId)) {
      openQuestion(null);
      const start = issue.kind === 'correction' ? 0 : issue.start;
      const at = { partId: issue.partId, beforeQuestionId: issue.beforeQuestionId, id: issue.blockId!, start, end: start };
      if (inDocument) onSheet.current?.goTo(at); else setWritingFocus(at);
      return;
    }
    if (issue.kind === 'empty') { addWriting(); return; }
    showPlan(issue.kind === 'text' ? TEXT_FOLD : issue.partId);
  };

  // The next warning after the open question's, or after the last one gone to (nextPaperIssue), round to the first.
  const lastIssue = useRef<IssuePlace | null>(null);
  const lastExpected = useRef<string | null>(null);
  const nextIssue = () => {
    // The open question's last line in the list: its warning, then its answer key's, before the next question.
    let open = -1;
    checks.forEach((issue, index) => { if ((issue.kind === 'question' || issue.kind === 'key') && issue.questionId === openQuestionId) open = index; });
    const next = nextPaperIssue(checks, open >= 0 ? { key: paperIssueKey(checks[open]), index: open } : lastIssue.current);
    if (!next) return;
    lastIssue.current = next.place;
    fix(next.issue);
  };

  /** The answer of this question, or of the next one that has none, or not all of it. */
  const writeExpected = (questionId: string | null) => {
    const all = editor.latest().parts.flatMap((part) => part.questions);
    const from = all.findIndex(({ id }) => id === (questionId ?? lastExpected.current)) + 1;
    const next = questionId ?? [...all.slice(from), ...all.slice(0, from)].find((question) => questionKeyState(question) !== 'complete')?.id;
    if (!next) { toast.success(t('examPaper.assessmentTab.allExpected')); return; }
    lastExpected.current = next;
    const question = all.find(({ id }) => id === next);
    setShowKey(true);
    openQuestion(next, { focus: true, issue: 'key', field: (question && issueOnPaper(question, 'key')) ?? undefined });
  };

  // A spelling correction is undoable, as a template or a delete: it changes words the teacher typed.
  const correctSpelling = useCallback((finding: SpellFinding, replacement: string) => {
    let applied = false;
    change((current) => {
      const next = applyCorrection(current, finding, replacement);
      applied = next !== null;
      return next ?? current;
    }, { undoable: true });
    if (!applied) toast.error(t('examPaper.spelling.changed'));
    return applied;
  }, [change, t]);

  const showSpelling = (place: SpellPlace) => {
    setDialog(null);
    if (place.kind === 'question') openQuestion(place.questionId, { focus: true, field: place.field === 'prompt' || place.field === 'expected' ? { at: place.field } : undefined });
    else showPlan(place.kind === 'text' ? TEXT_FOLD : place.partId);
  };

  // A click on the paper chooses the question: its form opens beside the paper where there is room;
  // on a phone the paper stays, to type on, and the tools' Edit opens the form.
  const selectFromPaper = (questionId: string) => {
    if (!canEdit) return;
    // A figure or a table is set on the paper, its tools (and its points) over it: chosen, it opens no panel.
    const type = findQuestion(editor.latest(), questionId)?.question.type;
    if (type && ON_PAPER_TOOLS.includes(type)) {
      openQuestion(questionId, { panel: false });
      setPanel((current) => (current === 'question' ? null : current));
      return;
    }
    openQuestion(questionId, { panel: docked });
  };

  // The paper's tables and pictures, and what is pasted on it.
  const placing = useMemo(() => {
    const confirmPaste = (warning: PasteWarning) => window.confirm(t(`examPaper.writing.${warning}`));
    const edited = { latest: editor.latest, save: (next: ExamPaper, typingId?: string) => { if (typingId) change(() => next, { typingId }); else rearrange(() => next); } };
    const tables = (on: Pick<Parameters<typeof tableEditor>[0], 'latest' | 'save'>) => tableEditor({
      ...on,
      active: activeCell,
      choose: chooseCell,
      label: (row, column) => t('examPaper.grid.cell', { row, column }),
      history: (forward) => { if (forward) redo(); else undo(); },
      invalid: () => toast.error(t('examPaper.grid.limit')),
      remove: () => window.confirm(t('examPaper.grid.confirm')),
      refuse: (reason) => toast.error(reason === 'full' ? t('examPaper.question.pictureFull', { count: EXAM_PAPER_LIMITS.itemPictures }) : t('examPaper.question.pictureUnreadable')),
      write: (at) => { openQuestion(null); setWritingFocus(at); },
    });
    const pictures = (on: Pick<Parameters<typeof imageEditor>[0], 'latest' | 'save'>) => imageEditor({
      ...on,
      active: activeImage,
      label: t('examPaper.picture.label'),
      resizeLabel: t('examPaper.picture.resize'),
      choose: chooseImage,
      write: (at) => { openQuestion(null); setWritingFocus(at); },
      refuse: (reason) => toast.error(t(reason === 'noRoom' ? 'examPaper.insert.noRoom' : `examPaper.picture.${reason}`)),
      confirmReduced: (width) => window.confirm(t('examPaper.picture.reduced', { width })),
    });
    /** A pasted text with pictures, these made ready; one that cannot be is told. */
    const pastedItems = async (read: DocxWriting) => {
      const { items, notes } = await resolveDocxPictures(read, preparePicture);
      if (notes.some((note) => note.kind === 'picture')) toast.error(t('examPaper.writing.pastePicture'));
      return hasWordContent(items) ? items : null;
    };
    /** The clipboard in the place of a selection (PaperSpan): the paper changes once, when all of it is ready, or not at all. */
    const pasteOver = async ({ paper: without, at }: { paper: ExamPaper; at: FreeSelection }, data: DataTransfer, fromMenu: boolean) => {
      const before = editor.latest();
      const taken = takePaste(data, { fromMenu, takes: { picture: true, table: true, word: true } });
      if (taken.kind === 'refused') { toast.error(t(`examPaper.writing.${taken.reason}`)); return false; }
      if (taken.warning && !confirmPaste(taken.warning)) return false;
      let saved = false;
      const on = {
        latest: () => without,
        save: (next: ExamPaper) => {
          // Pictures take a moment to read: the paper changed meanwhile keeps that change.
          if (editor.latest() === before) saved = change(() => next, { undoable: true });
          else toast.error(t('examPaper.reuse.caretGone'));
          return saved;
        },
      };
      if (taken.kind === 'picture') await pictures(on).insert(at, taken.file);
      else if (taken.kind === 'table') tables(on).paste(at, taken.grid);
      else if (taken.kind === 'word') {
        const items = await pastedItems(taken.word);
        if (items) placeWord(items, 'caret', at, null, on);
      } else {
        const put = putWriting(without, at, taken.content, newPaperId());
        if (!put) toast.error(t('examPaper.writing.limit'));
        else if (on.save(put.paper)) { openQuestion(null); setWritingFocus(put.at); }
      }
      return saved;
    };
    return {
      table: tables(edited), image: pictures(edited), confirmPaste, pasteOver,
      pasteWord: async (at: FreeSelection, read: DocxWriting) => {
        const items = await pastedItems(read);
        if (items) placeWord(items, 'caret', at);
      },
    };
  }, [activeCell, activeImage, change, chooseCell, chooseImage, editor, openQuestion, placeWord, rearrange, redo, t, undo]);

  // A text typed on the paper is one change, taken back whole by Ctrl+Z: its field is gone by then.
  const onPaper = useMemo<PaperEdit>(() => ({
    writing: {
      table: placing.table,
      image: placing.image,
      lines: linesEditor({
        active: activeLines,
        label: t('examPaper.answer.label'),
        resizeLabel: t('examPaper.move.lines'),
        choose: chooseLines,
        latest: editor.latest,
        save: (next, typingId) => { change(() => next, { undoable: !typingId, typingId }); },
        write: (at) => { openQuestion(null); setWritingFocus(at); },
        refuse: () => toast.error(t('examPaper.writing.limit')),
      }),
      mover: {
        latest: editor.latest,
        label: t('examPaper.move.grip'),
        place: (id, to, side) => {
          const next = placeFreeBlock(editor.latest(), id, to, side);
          if (!next) { toast.error(t('examPaper.writing.limit')); return; }
          rearrange(() => next);
          // Chosen where it is now: its tools by it, its keys ready.
          const block = next.freeBlocks?.find((item) => item.id === id);
          if (block?.kind === 'image') chooseImage(id);
          else if (block?.kind === 'lines') chooseLines(id);
          else if (block?.kind === 'table') chooseCell(activeCell?.id === id ? activeCell : { id, row: 0, column: 0 });
        },
      },
      toQuestion: (at) => {
        const source = convertSource(editor.latest(), at);
        if (!source) { toast.error(t('examPaper.convert.noSelection')); return; }
        setConverting({ source });
      },
      toBank: (at) => {
        if (!reuseItems(editor.latest(), at.partId).length) { toast.error(t('examPaper.reuse.nothing')); return; }
        setReusing({ at });
      },
      span: {
        latest: editor.latest,
        caret: () => selection.current,
        begin: () => openQuestion(null),
        select: (at) => { selection.current = at; },
        write: (at) => { openQuestion(null); setWritingFocus(at); },
        save: (next) => rearrange(() => next),
        paste: placing.pasteOver,
        history: (forward) => { if (forward) redo(); else undo(); },
        refuse: (reason) => toast.error(t(reason === 'limit' ? 'examPaper.bank.noRoom' : reason === 'pictures' ? 'examPaper.insert.noRoom'
          : reason === 'caret' ? 'examPaper.reuse.caretGone' : `examPaper.writing.${reason}`)),
        removed: (questions) => notify(t('examPaper.span.removed', { count: questions }), undo),
        toBank: (at, keys) => {
          if (!keys.length) { toast.error(t('examPaper.reuse.nothing')); return; }
          setReusing({ at, keys });
        },
      },
      fromBank: (at) => setInserting({ partId: at.partId, at: afterSelection(at), was: at, bank: true }),
      equation: (at, start) => {
        const block = writingOf(editor.latest(), at.id);
        const place = { start: Math.min(at.start, at.end), end: Math.max(at.start, at.end) };
        setEquation({ at, start, found: equationAt(block ? freeValue(block) : '', place) });
      },
      move: (at, direction) => {
        const moved = moveFreeParagraphs(editor.latest(), at, direction);
        if (!moved) return;
        change(() => moved.paper, { undoable: true });
        setWritingFocus(moved.at);
      },
      label: t('examPaper.writing.label'),
      pageBreakLabel: t('examPaper.writing.pageBreak'),
      confirmPaste: placing.confirmPaste,
      pasteWord: placing.pasteWord,
      pasteError: (reason) => toast.error(t(`examPaper.writing.${reason}`)),
      enter: () => openQuestion(null),
      select: (at) => { selection.current = at; },
      history: (forward) => { if (forward) redo(); else undo(); },
      focus: writingFocus,
      focused: () => setWritingFocus(null),
      commit: (block, separate, beforeBlockId) => {
        const next = withWritingBlock(editor.latest(), block, beforeBlockId);
        if (!next || block.paragraphs.some((p) => p.includes('\0')) || !writingRequestFits(next)) {
          toast.error(t(cellOfId(block.id) ? 'examPaper.grid.limit' : 'examPaper.writing.limit'));
          return false;
        }
        return change(() => next, { undoable: separate, typingId: block.id });
      },
    },
    focus: paperFocus?.key ?? null,
    focusAt: paperFocus?.at,
    onFocused: () => setPaperFocus(null),
    open: inDocument ? (key, at) => { showAnswer(key); setAsked({ key, at }); } : undefined,
    enter: inDocument ? enterField : undefined,
    history: inDocument ? historyFrom : undefined,
    follow: inDocument ? follow : undefined,
    pickPicture: inDocument ? (questionId) => media.current?.pickPicture(questionId) : undefined,
    setPicture: inDocument ? (questionId, picture) => { void media.current?.setPicture(questionId, picture); } : undefined,
    shape: inDocument ? (questionId) => media.current?.showMedia(questionId, 'shape') : undefined,
    letGo: () => openQuestion(null),
    remove: deleteQuestion,
    question: (questionId, update, drag) => { change((current) => updateQuestion(current, questionId, update), drag ? { typingId: drag } : { undoable: true }); },
    picture: async (questionId, picture, line = -1) => {
      const held = () => findQuestion(editor.latest(), questionId)?.question;
      // Its picture is changed in its panel, where the one it has is seen.
      if (held()?.image) { toast.error(t('examPaper.writing.pastePictureHere')); return; }
      if (paperImageCount(editor.latest()) >= EXAM_PAPER_LIMITS.images) { toast.error(t('examPaper.insert.noRoom')); return; }
      try {
        const src = await paperImageData(picture);
        if (!held() || held()?.image) return;
        change((current) => updateQuestion(current, questionId, (question) => withPictureLine({ ...question, image: { src, width: DEFAULT_IMAGE_WIDTH } }, line)), { undoable: true });
      } catch {
        toast.error(t('examPaper.question.pictureUnreadable'));
      }
    },
    pictureRefused: () => { toast.error(t('examPaper.writing.pastePictureHere')); },
    part: (partId, patch) => { change((current) => updatePart(current, partId, patch), { undoable: true }); },
    text: (body, drag) => { change((current) => ({ ...current, text: patchText(current.text, { body }) }), drag ? { typingId: drag } : { undoable: true }); },
    textStyle: (body, style, start, end) => {
      change((current) => ({ ...current, text: withTextStyleToggled(current.text, body, style, start, end) }), { undoable: true });
    },
  }), [activeCell, activeLines, change, chooseCell, chooseImage, chooseLines, deleteQuestion, editor, inDocument, notify, openQuestion, paperFocus, placing, rearrange, redo, t, undo, writingFocus, showAnswer, enterField, follow, historyFrom]);

  // Insérer → Image: an ordinary picture at the caret (or after the chosen picture), else at the end of the chosen question's part.
  const insertFreePicture = () => {
    const current = editor.latest();
    if (!hasPictureRoom(current)) { toast.error(t('examPaper.insert.noRoom')); return; }
    const place = openQuestionId ? findQuestion(current, openQuestionId) : null;
    const partId = place?.part.id ?? current.parts.at(-1)?.id ?? null;
    const beforeQuestionId = place?.part.questions[place.index + 1]?.id ?? null;
    const at = selection.current ?? { partId, beforeQuestionId, start: 0, end: 0 };
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/png,image/jpeg,image/webp,image/*';
    input.onchange = () => {
      const file = input.files?.[0];
      if (file) void onPaper.writing?.image?.insert(at, file);
    };
    input.click();
  };

  // The Plan's page buttons and headings: the sheet (or the heading on it) scrolled to the top; a phone's sheet closes to show it.
  const jumpTo = (page: number, entry?: OutlineEntry) => {
    if (inDocument) {
      const block = entry?.key ?? pageKeys?.[page - 1]?.[0];
      if (!docked) setPanel(null);
      if (block) requestAnimationFrame(() => onSheet.current?.show(readKey(block).key));
      return;
    }
    const sheet = paperRef.current?.children[page - 1];
    if (!sheet) return;
    const block = entry ? sheet.querySelector(`[data-block="${CSS.escape(entry.key)}"]`) : null;
    const target = (entry?.kind === 'heading' ? block?.querySelector(`.free-copy [data-paragraph="${entry.offset}"]`) : block) ?? sheet;
    if (!docked) setPanel(null);
    requestAnimationFrame(() => target.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  };

  // Insérer → Saut de page: in the text at the caret, as Ctrl+Enter there; at a paragraph's start, again, it is taken away.
  const insertWritingPageBreak = () => {
    const at = selection.current;
    const current = editor.latest();
    const block = at?.id ? current.freeBlocks?.find((item) => item.id === at.id) : undefined;
    if (!at || block?.kind !== 'text') { toast.error(t('examPaper.writing.pageBreakNoCaret')); return; }
    const { block: next, caret } = breakPage(block, at);
    const paper = withWritingBlock(current, next);
    if (!paper || !writingRequestFits(paper)) { toast.error(t('examPaper.writing.limit')); return; }
    change(() => paper, { undoable: true });
    openQuestion(null);
    setWritingFocus({ partId: block.partId, beforeQuestionId: block.beforeQuestionId, id: block.id, start: caret, end: caret });
  };

  // Lignes de réponse from the menu: under the instruction at the caret, else at the end of the chosen question's place.
  const insertAnswerLines = () => {
    const current = editor.latest();
    const place = openQuestionId ? findQuestion(current, openQuestionId) : null;
    const partId = place?.part.id ?? current.parts.at(-1)?.id ?? null;
    const beforeQuestionId = place?.part.questions[place.index + 1]?.id ?? null;
    onPaper.writing?.lines?.insert(caret() ?? { partId, beforeQuestionId, start: 0, end: 0 });
  };

  // A click is a step of its own to undo; a margin or a running line being typed, one while it goes on.
  const onPaperLayout = (patch: PaperLayout, typingId?: string) => {
    change((current) => ({ ...current, header: { ...current.header, ...patch } }), typingId ? { typingId } : { undoable: true });
  };
  // A size or a room set by a click, taken back by Ctrl+Z one click at a time.
  const onQuestionLayout = (patch: QuestionLayout) => { if (openQuestionId) actions.changeQuestion(openQuestionId, patch, { undoable: true }); };

  const open = openQuestionId ? findQuestion(paper, openQuestionId) : null;
  // In the open question's part's language, as its form: a French part's « Tableau », « 10 p ».
  const openLanguage = open ? partCode(open.part) : null;
  // The exercise it is in, when it has sub-questions: they are labelled alike, whichever of them is chosen.
  const group = open && groupEnd(open.part, open.index) > groupStart(open.part, open.index) ? open.part.questions[groupStart(open.part, open.index)] : null;
  const questionActions = open && {
    question: open.question,
    target: group === open.question ? { value: group.planned ?? 0, sum: groupPoints(open.part, open.index), onChange: (planned: number) => actions.changeQuestion(group.id, ({ planned: _planned, ...question }) => (planned > 0 ? { ...question, planned } : question)) } : null,
    subLabels: group && { value: group.subLabels, onChange: (subLabels: ExamPaperSubLabels | undefined) => actions.changeQuestion(group.id, { subLabels }, { undoable: true }) },
    canMoveUp: moveQuestionBy(paper, open.question.id, -1) !== paper,
    canMoveDown: moveQuestionBy(paper, open.question.id, 1) !== paper,
    onPoints: (mark: Pick<ExamPaperQuestion, 'points' | 'ungraded'>) => actions.changeQuestion(open.question.id, mark, { undoable: true }),
    onMove: (delta: -1 | 1) => {
      const before = editor.latest();
      const moved = moveQuestionBy(before, open.question.id, delta);
      if (moved !== before) actions.move(moved, 'question');
    },
    onDuplicate: () => actions.duplicateQuestion(open.question.id),
    onDetach: () => { void detach(open.question.id); },
    onSaveToBank: () => setBankSaving(open.question.id),
    onDelete: () => actions.deleteQuestion(open.question.id),
    onEdit: () => setPanel('question'),
    onClose: () => openQuestion(null),
    onChange: (...change: Parameters<OnQuestionChange>) => actions.changeQuestion(open.question.id, ...change),
    onWords: () => openQuestion(open.question.id, { field: { at: 'prompt' } }),
  };
  // A figure or a table has its own tools on the paper, the form and letting go among them: no dark bar over it.
  const toolsOnPaper = open !== null && ON_PAPER_TOOLS.includes(open.question.type);
  // On najm-editor's sheet nothing floats over a question: its tools are in the ribbon.
  const questionTools = questionActions && !toolsOnPaper && !inDocument && (
    <PartLanguage language={openLanguage}><QuestionTools {...questionActions} number={names.get(questionActions.question.id)} /></PartLanguage>
  );
  // The reading text is typed on the sheet: what else it has is over it, as a question's.
  const textTools = inDocument && canEdit && panel === 'text' && !paper.text.none && (
    <TextBar lineNumbers={paper.text.lineNumbers === true} onLineNumbers={(lineNumbers) => changeText({ lineNumbers })} onRemove={() => changeText({ none: true })} onClose={() => setPanel(null)} />
  );
  // On a computer, in the ribbon, which speaks the interface's language.
  const questionRibbon = questionActions && (
    <QuestionRibbonTools {...questionActions} name={String(names.get(questionActions.question.id) ?? '')} onPaper={toolsOnPaper} />
  );

  // ---- find and replace ---------------------------------------------------

  const { bar: findBar, onKey: onFindKey } = usePaperFind({
    paper, latest: editor.latest, readOnly: !canEdit, pages: paperRef, showKey, onShowKey: setShowKey,
    change: (next) => { change(() => next, { undoable: true }); },
    from: () => {
      if (!inDocument && activeCell) return { key: `${BLOCK.table(activeCell.id)}:${activeCell.row}:${activeCell.column}`, start: 0 };
      const at = inDocument ? onSheet.current?.writing() : selection.current;
      const cell = cellOfId(at?.id);
      if (cell && at) return { key: `${BLOCK.table(cell.tableId)}:${cell.row}:${cell.column}`, start: at.start };
      if (at?.id) return { key: BLOCK.free(at.id), start: at.start };
      return openQuestionId ? { key: BLOCK.question(openQuestionId), start: 0 } : null;
    },
    // As Word does: the words found are the ones selected once the bar is gone.
    onLeave: ({ place, start, end }) => {
      if (!canEdit) return;
      if (place.kind === 'grid') {
        const table = editor.latest().freeBlocks?.find((item) => item.id === place.blockId);
        if (!table) return;
        chooseCell({ id: place.blockId, row: place.row, column: place.column });
        setWritingFocus({ id: cellId(place.blockId, place), partId: table.partId, beforeQuestionId: table.beforeQuestionId, start, end });
      }
      else if (place.kind === 'question') openQuestion(place.questionId, { panel: false });
      else if (place.kind === 'writing') {
        const block = editor.latest().freeBlocks?.find((item) => item.id === place.blockId);
        if (!block) return;
        openQuestion(null);
        setWritingFocus({ id: block.id, partId: block.partId, beforeQuestionId: block.beforeQuestionId, start, end });
      }
    },
    onUndo: () => { if (undo()) notify(t('examPaper.toast.undone')); },
    onReplaced: (message) => notify(message, undo),
  });

  // ---- keyboard -----------------------------------------------------------

  // The Word import's preview is a dialog too: the paper's shortcuts wait while it is open.
  const wordOpen = word !== null;
  const keys = useRef({ save, chooseDocument, requestPrint, undo, redo, actions, openQuestionId, openQuestion, addQuestionOf, facts, dialog, wordOpen, converting, recognising, inserting, bankSaving, reusing, equation, marking, panel, docked, notify, canEdit, canSpellcheck, onFindKey });
  useEffect(() => { keys.current = { save, chooseDocument, requestPrint, undo, redo, actions, openQuestionId, openQuestion, addQuestionOf, facts, dialog, wordOpen, converting, recognising, inserting, bankSaving, reusing, equation, marking, panel, docked, notify, canEdit, canSpellcheck, onFindKey }; });
  // The pages of a paper imported here are this paper's: another exam's builder does not cut from them.
  useEffect(() => forgetImportPages, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const k = keys.current;
      const mod = event.ctrlKey || event.metaKey;
      const key = shortcutKey(event);
      // In the document, its own keys first: what it did with one is done.
      if (inDocument && event.defaultPrevented) return;
      if (event.isComposing || k.dialog || k.wordOpen || k.converting || k.recognising || k.inserting || k.bankSaving || k.reusing || k.equation || k.marking) return;
      if (mod && !event.shiftKey && key === 'o' && k.canEdit) { event.preventDefault(); k.chooseDocument(); return; }
      if (mod && key === 's') { event.preventDefault(); if (k.canEdit) void k.save(); return; }
      // The pupils' paper, even with the answer key shown: the key is printed from its own menu entry only.
      if (mod && key === 'p') { event.preventDefault(); k.requestPrint('pupil'); return; }
      if (k.onFindKey(event)) return;
      if (event.key === '?' && !isTyping(event.target)) { event.preventDefault(); setDialog('shortcuts'); return; }
      if (!k.canEdit) return;
      if (event.key === 'F7' && k.canSpellcheck) { event.preventDefault(); setDialog('spelling'); return; }
      if (mod && event.key === 'Enter' && k.openQuestionId) {
        event.preventDefault();
        const place = findQuestion(editor.latest(), k.openQuestionId);
        if (place) k.addQuestionOf(place.part.id, place.question.type, place.question.id, nextQuestionPoints(pointsLeft(withExamFacts(editor.latest(), k.facts), place.part.id)));
        return;
      }
      if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown') && k.openQuestionId) {
        event.preventDefault();
        const id = k.openQuestionId;
        const before = editor.latest();
        const moved = moveQuestionBy(before, id, event.key === 'ArrowUp' ? -1 : 1);
        if (moved !== before) k.actions.move(moved, 'question');
        return;
      }
      // Ctrl Y, or Ctrl Shift Z as on a Mac, brings back what Ctrl Z took away.
      if (mod && (key === 'y' || (event.shiftKey && key === 'z')) && !isTyping(event.target)) {
        event.preventDefault();
        if (k.redo()) k.notify(t('examPaper.toast.redone'));
        return;
      }
      if (mod && !event.shiftKey && key === 'z' && !isTyping(event.target)) {
        event.preventDefault();
        if (k.undo()) k.notify(t('examPaper.toast.undone'));
        return;
      }
      // Escape lets go of the open question, then closes the panel beside the paper (a sheet closes itself).
      if (event.key === 'Escape' && !event.defaultPrevented) {
        // The document's question stays selected on the sheet: its panel goes.
        if (k.openQuestionId && !inDocument) { k.openQuestion(null); return; }
        if (k.panel && k.docked) setPanel(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editor, inDocument, t]);

  // ---- layout -------------------------------------------------------------

  const origin = typeof window === 'undefined' ? 'http://localhost' : window.location.origin;
  const logo = branding.logo ? new URL(branding.logo, origin).href : null;
  // The Ministry's emblem, as on the school's other printed documents.
  const ministry = new URL(MINISTRY_EMBLEM, origin).href;

  // The paper as it is now, as an editable Word file: the pupils' copy, or the answer key for those who write the paper.
  const exportWord = async (kind: PrintKind) => {
    if (exporting || (kind === 'key' && !canEdit)) return;
    if (kind !== 'key' && paperCorrection(editor.latest()) && !window.confirm(t('examPaper.export.correctionConfirm'))) return;
    setExporting(true);
    const working = toast.loading(t('examPaper.export.preparing'));
    try {
      const key = kind === 'key';
      // As it prints: the exam's subject, level, control and total, and the school's name.
      const current = describe(editor.latest());
      const title = current.title.trim() || suggestedTitle;
      const notes = await downloadPaperWord(current, { key, title, name: key ? `${title} – ${t('examPaper.export.keySuffix')}` : title, logo, ministry });
      if (notes.length) setExported({ key, notes });
      else toast.success(t(key ? 'examPaper.export.keyDone' : 'examPaper.export.done'));
    } catch {
      toast.error(t('examPaper.export.failed'));
    } finally {
      toast.dismiss(working);
      setExporting(false);
    }
  };
  const summary = (
    <PaperSummary duration={paper.header.duration} count={count} points={points} total={paper.header.totalPoints} showPoints={showsPoints(paper)}
      onFit={canEdit ? fitPoints : undefined} sections={sections && { line: sectionLine(sections, paper), match: sectionsMatch(sections) }} />
  );
  const canAddImage = paperImageCount(paper) < EXAM_PAPER_LIMITS.images;
  const canAddItemPicture = paperItemPictureCount(paper) < EXAM_PAPER_LIMITS.itemPictures;

  // The panel's view: what `panel` names, while it still has something to show.
  const openNumber = open ? names.get(open.question.id) : undefined;
  const panelView: PanelView | null = (() => {
    if (!canEdit) return null;
    if (panel === 'question' && open) {
      return {
        title: t('examPaper.panel.question', { number: openNumber ?? '', type: t(`examPaper.types.${open.question.type}`) }),
        lead: (
          <span className={cn('flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums',
            questionIssueMap.has(open.question.id) ? 'bg-amber-500 text-white' : 'bg-primary text-primary-foreground')}>{openNumber}</span>
        ),
        // Its content only: the format is the whole paper's (the bar's Format), the bank and the checklist are on the paper's bars.
        body: (
          <InPartLanguage language={openLanguage}>
            <QuestionEditor key={open.question.id} bare question={open.question} focusPrompt={focusQuestionId === open.question.id} focusIssue={focusIssue}
              onShowKey={() => setShowKey(true)}
              onChange={(update, options) => actions.changeQuestion(open.question.id, update, options)}
              canAddImage={canAddImage} canAddItemPicture={canAddItemPicture} mathPaper={mathPaper} language={partLanguage(open.part, paper.language)} />
          </InPartLanguage>
        ),
        footer: <PanelTip />,
      };
    }
    if (panel === 'format') {
      return {
        title: t('examPaper.panel.format'),
        body: <FormatChoices header={paper.header} onPaper={onPaperLayout} />,
      };
    }
    if (panel === 'details') return { title: t('examPaper.tabs.infos'), body: examForm, wide: true };
    if (panel === 'plan') {
      return {
        title: t('examPaper.panel.plan'),
        body: (
          <>
          <PaperOutline entries={outline} pages={pageCount} onPage={(page) => jumpTo(page)} onEntry={(entry) => jumpTo(entry.page, entry)} onRecognise={canEdit ? recogniseExercises : undefined} />
          <QuestionsTab paper={paper} numbers={numbers} issues={questionIssueMap} openQuestionId={null} focusQuestionId={null}
            folded={folded} actions={actions} onText={changeText}
            bankFor={(part, close) => (
              <BankBrowser context={{ ...bankFiling, language: partLanguage(part, paper.language) }} paperHasText={paperHasText}
                onInsert={(entry, text) => { close(); insertFromBank(part.id, entry, undefined, text); }} />
            )} />
          </>
        ),
      };
    }
    // A question's picture or shape: where it prints (before or after the answer) and its own settings, apart from the question.
    if ((panel === 'image' || panel === 'shape') && open && open.question.type !== 'label' && (panel === 'image' ? open.question.image : open.question.shape)) {
      const onMediaChange = (update: Parameters<typeof updateQuestion>[2], options?: { undoable?: boolean }) => actions.changeQuestion(open.question.id, update, options);
      return {
        title: `${t(panel === 'image' ? 'examPaper.insert.picture' : 'examPaper.insert.shape')} · ${t('examPaper.insert.inQuestion', { number: openNumber ?? '' })}`,
        body: (
          <InPartLanguage language={openLanguage}>
            <div className="grid gap-4">
              <MediaPlaceChoice question={open.question} onChange={onMediaChange} />
              {panel === 'image'
                ? <PictureEditor question={open.question} onChange={onMediaChange} canAddImage={canAddImage} points={false} />
                : <ShapeEditor question={open.question} onChange={onMediaChange} />}
            </div>
          </InPartLanguage>
        ),
      };
    }
    // The reading text: its words and line numbers, and its removal, which the toast's Undo brings back.
    if (panel === 'text' && !paper.text.none && !inDocument) {
      return {
        title: t('examPaper.text.title'),
        lead: <BookOpenText className="size-5 shrink-0 text-primary" aria-hidden />,
        body: <ReadingTextFields paper={paper} onText={changeText} />,
        actions: (
          <SimpleTooltip content={t('examPaper.text.remove')}>
            <button type="button" onClick={() => changeText({ none: true })} aria-label={t('examPaper.text.remove')}
              className="flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-muted-foreground hover:bg-destructive/10 hover:text-destructive">
              <Trash2 className="size-4" aria-hidden />{t('examPaper.text.removeShort')}
            </button>
          </SimpleTooltip>
        ),
      };
    }
    return null;
  })();
  // Beside the paper, closing the question's form lets go of it; a phone's sheet closes on the question still chosen, its tools over it.
  const closePanel = () => { if (panel === 'question' && docked && !inDocument) openQuestion(null); else setPanel(null); };

  const canCreate = canEdit && can(PAPER_OWNERS[owner].create);
  const startNew = async () => { if (await saveNow()) router.push(`${PAPER_OWNERS[owner].list}/new`); };
  const saveAs = async (title: string) => {
    if (!(await saveNow())) return;
    try { await copy(title, editor.latest()); } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : t('examPaper.file.saveAsFailed'));
    }
  };
  const file: PaperFile = {
    owner, examLabel, status,
    onDetails: canEdit ? () => { openQuestion(null); setPanel('details'); } : undefined,
    save: { status: editor.status, at: editor.savedAt, retry: () => { if (editor.isConflicting()) setChoosing(true); else void editor.flush(); } },
    onTemplates: canEdit ? () => setDialog('templates') : undefined,
    onVersions: canEdit ? () => setDialog('versions') : undefined,
    // Who plans no exam of their own starts this paper again from a template, and keeps it as one.
    onNew: canCreate ? () => void startNew() : canEdit ? () => setDialog('templates') : undefined,
    onOpenWord: canEdit ? chooseDocument : undefined,
    onDropFile: canEdit ? (dropped) => void openDocument(dropped) : undefined,
    onSaveAs: canEdit ? () => setDialog(canCreate ? 'saveAs' : 'saveTemplate') : undefined,
    asTemplate: !canCreate,
    onOptions: () => setDialog('options'),
    notice: canEdit && opened?.told && stillOpened ? (
      <WordOpenedNotice correction={opened.result.correction !== null} header={opened.result.header} changed={opened.result.notes.length > 0}
        scale={opened.result.scale !== null && opened.result.scale !== paper.header.totalPoints ? { file: opened.result.scale, exam: paper.header.totalPoints } : undefined}
        onRestore={written.wordHeader?.length ? originalHeader : undefined}
        onBack={opened.replaced ? backToWork : undefined} onOptions={() => setDialog('options')} onClose={closeOpened} />
    ) : null,
    onPublish: canPublish ? () => setDialog('publish') : undefined,
  };
  const panelProps: Omit<PreviewPanelProps, 'numbers' | 'onSelectQuestion' | 'onPageCount' | 'onPages' | 'paperRef' | 'find'> = {
    file, paper, activeQuestionId: openQuestionId, showKey, onShowKeyChange: (next) => { void editor.flush(); setShowKey(next); },
    onPrint: requestPrint, onExport: can('read:exam-papers') ? (kind) => void exportWord(kind) : undefined, exportKey: canEdit, logo, ministry, onShortcuts: () => setDialog('shortcuts'), summary,
    aside: canEdit && docked && panelView ? { wide: panelView.wide === true, node: <BuilderPanel docked view={panelView} onClose={closePanel} />, onClose: closePanel } : null,
    edit: canEdit ? {
        canUndo: editor.canUndo, canRedo: editor.canRedo,
        onSpellcheck: canSpellcheck ? () => setDialog('spelling') : undefined,
        onUndo: () => { if (undo()) notify(t('examPaper.toast.undone')); },
        onRedo: () => { if (redo()) notify(t('examPaper.toast.redone')); },
        onPaper,
        onLayout: onPaperLayout,
        onQuestionLayout,
        onInsert: () => startInsert(),
        onWriting: addWriting,
        onTable: () => setDialog('table'),
        onImage: insertFreePicture,
        onLines: insertAnswerLines,
        onWritingPageBreak: insertWritingPageBreak,
        onAddPart: addPartOnPaper,
        onRecognise: recogniseExercises,
        onAiConvert: canReadPaper ? convertWithAi : undefined,
        onAiRead: canReadPaper ? () => setDialog('import') : undefined,
        onInsertWord: insertWord,
        onCheck: () => { if (checks.length) nextIssue(); else toast.success(t('examPaper.assessmentTab.nothingToCheck')); },
        onAddText: paper.text.none ? addTextOnPaper : undefined,
        onAddSub: startSubQuestion,
        onDiagram: () => {
          const { partId, afterId, at } = insertPlace();
          addQuestionOf(partId, 'label', afterId, nextQuestionPoints(pointsLeft(withExamFacts(editor.latest(), facts), partId)), at);
        },
        onBank: () => startInsert(true),
        onExpected: writeExpected,
        onShowPoints: paper.header.kind === 'continuous' ? () => { change((current) => ({ ...current, header: { ...current.header, showPoints: !current.header.showPoints } }), { undoable: true }); } : undefined,
        onInsertPicture: insertPicture,
        onMedia: (questionId, kind) => showMedia(questionId, kind),
        onInsertShape: insertShape,
        onDetails: () => { openQuestion(null); setPanel((current) => (current === 'details' && docked ? null : 'details')); },
        onText: docked || inDocument ? showTextPanel : undefined,
        onPlan: () => { openQuestion(null); setPanel((current) => (current === 'plan' && docked ? null : 'plan')); },
        onFormat: () => setPanel('format'),
        review: checks.length ? { checks, onNext: nextIssue, onGo: fix } : null,
        panel,
        tools: questionTools,
        ribbonTools: questionRibbon,
      } : undefined,
  };
  /** The writing at the caret, or selected in one text. */
  const onWriting = (act: (at: FreeSelection) => void) => { const at = onSheet.current?.place(); if (at?.id) act(at); };
  const nowhere: FreeSelection = { partId: null, beforeQuestionId: null, start: 0, end: 0 };
  // On najm-editor's sheet: what is selected there turned into a question, or kept for another paper.
  const writingActions = {
    onConvert: () => {
      const over = spanSource();
      if (over !== undefined) {
        if (over) setConverting({ source: over }); else toast.error(t('examPaper.convert.mixed'));
        return;
      }
      onPaper.writing?.toQuestion?.(caret() ?? nowhere);
    },
    onKeep: () => {
      const latest = editor.latest();
      const span = onSheet.current?.span();
      const range = span && spanRange(latest, span);
      if (!range) { onPaper.writing?.toBank?.(caret() ?? nowhere); return; }
      const { at, keys } = spanKept(latest, range);
      onPaper.writing?.span?.toBank(at, keys);
    },
    onBoxes: () => onWriting((at) => {
      const next = withBoxes(editor.latest(), at);
      if (!next) { toast.error(t('examPaper.writing.limit')); return; }
      change(() => next.paper, { undoable: true });
      setWritingFocus(next.at);
    }),
    onInclude: () => onWriting((at) => {
      const next = includeWriting(editor.latest(), at);
      if ('refused' in next) { toast.error(t(`examPaper.assessmentTab.refused.${next.refused}`)); return; }
      if (!rearrange(() => next.paper)) return;
      openQuestion(next.questionId, { panel: false, field: { at: 'prompt' } });
      notify(t('examPaper.assessmentTab.included'), undo);
    }),
    onPoints: () => {
      const at = onSheet.current?.place();
      const block = at?.id ? writingOf(editor.latest(), at.id) : undefined;
      if (at && block) setMarking({ at, state: writingState(block, at) });
    },
    onEquation: () => onPaper.writing?.equation?.(onSheet.current?.writing() ?? nowhere),
    onLines: (id: string, command: LinesCommand) => {
      onPaper.writing?.lines?.action(id, command);
      // Moved, still chosen and in sight.
      if (command === 'up' || command === 'down') onSheet.current?.select(`${BLOCK_ID.free}${id}`);
    },
    onLinesCount: (id: string, count: number, typed: boolean) => { onPaper.writing?.lines?.count(id, count, typed ? `lines:${id}` : undefined); },
  };
  const clipboard = canEdit ? sheetClipboard(() => onSheet.current, () => onPaper.writing?.span) : undefined;
  const preview = inDocument ? (
    <DocumentPanel {...panelProps} newEditing={state.newEditing !== false} documentId={`${owner}:${examId}`} editor={editor} describe={describe} handle={onSheet} onPages={onSheetPages} paperRef={paperRef} find={findBar} onFindKey={onFindKey}
      onSelectQuestion={selectFromPaper} onChoose={chooseOnSheet} question={questionActions || null} writing={canEdit ? writingActions : null} clipboard={clipboard}
      textTools={textTools || null} onTextClose={() => setPanel(null)} />
  ) : (
    <PreviewPanel {...panelProps} numbers={numbers} onSelectQuestion={selectFromPaper} onPageCount={setPageCount} onPages={setPageKeys} paperRef={paperRef} find={findBar} />
  );

  const insertPart = inserting?.partId ? paper.parts.find((part) => part.id === inserting.partId) : undefined;
  // With no part yet, the paper's language and the name its first part will have.
  const insertLanguage = insertPart ? partLanguage(insertPart, paper.language) : paper.language;
  const insertPartName = insertPart
    ? insertPart.title.trim() || t('examPaper.part.untitled', { number: paper.parts.indexOf(insertPart) + 1 })
    : t('examPaper.part.untitled', { number: paper.parts.length + 1 });

  return (
    <div className="flex h-full min-h-0 w-full flex-col">
      {/* The paper is the page, as in a word processor; what changes it floats over its edge (a sheet from the bottom on a phone). */}
      <div className="min-h-0 flex-1">{preview}</div>
      {canEdit && !docked && <BuilderPanel docked={false} view={panelView} onClose={closePanel} />}

      {dialog === 'table' && canEdit && (
        <TableDialog onClose={() => setDialog(null)} onInsert={(rows, columns, header) => {
          const current = editor.latest();
          const place = openQuestionId ? findQuestion(current, openQuestionId) : null;
          const partId = place?.part.id ?? current.parts.at(-1)?.id ?? null;
          const beforeQuestionId = place?.part.questions[place.index + 1]?.id ?? null;
          const at = selection.current ?? { partId, beforeQuestionId, start: 0, end: 0 };
          setDialog(null);
          onPaper.writing?.table?.paste(at, { table: { ...blankTable(rows, columns), header } });
        }} />
      )}

      {inserting && (inserting.partId === null || insertPart) && (
        <PartLanguage language={insertLanguage === interfaceLanguage ? null : insertLanguage}>
          <QuestionTypesDialog open partName={insertPartName}
            math={mathPaper} selected={Boolean(inserting.source)} fromBank={inserting.bank} onClose={() => setInserting(null)}
            onCancel={() => { if (inserting.was) restoreSelection(inserting.was); }}
            onType={(type) => (inserting.source ? setConverting({ source: inserting.source, as: type }) : addQuestionOf(insertPart?.id ?? null, type, inserting.afterId,
              nextQuestionPoints(pointsLeft(withExamFacts(editor.latest(), facts), insertPart?.id ?? null)), inserting.at, inserting.sub))}
            onText={paper.text.none ? addTextOnPaper : undefined}
            bank={(
              <BankBrowser context={{ ...bankFiling, language: insertLanguage }} paperHasText={paperHasText}
                onInsert={(entry, text) => { setInserting(null); insertFromBank(insertPart?.id ?? null, entry, inserting.afterId, text, inserting.at, inserting.sub); }} />
            )} />
        </PartLanguage>
      )}
      {bankSaving && (() => {
        const place = findQuestion(paper, bankSaving);
        if (!place) return null;
        const language = partLanguage(place.part, paper.language);
        return (
          <PartLanguage language={partCode(place.part)}>
            <SaveToBankDialog question={place.question} part={place.part} paper={paper} context={{ ...bankFiling, language }}
              onClose={() => setBankSaving(null)} />
          </PartLanguage>
        );
      })()}
      {reusing && (() => {
        const part = paper.parts.find((item) => item.id === reusing.at.partId);
        // The paper did not change: on najm-editor's sheet, what was selected still is.
        const close = () => { setReusing(null); if (inDocument) onSheet.current?.focus(); else setWritingFocus(reusing.at); };
        return (
          <PartLanguage language={part ? partCode(part) : paper.language === interfaceLanguage ? null : paper.language}>
            <ReuseDialog paper={paper} at={reusing.at} keys={reusing.keys} context={{ ...bankFiling, language: part ? partLanguage(part, paper.language) : paper.language }} onClose={close} />
          </PartLanguage>
        );
      })()}
      {rescaling && canEdit && <RescaleDialog paper={paper} mode={rescaling} onApply={(keepMarks) => rescale(rescaling, keepMarks)} onClose={() => setRescaling(null)} />}
      {marking && (
        <PointsDialog state={marking.state} onClose={() => { setMarking(null); onSheet.current?.focus(); }}
          onApply={(points) => {
            const { at } = marking;
            const block = writingOf(editor.latest(), at.id);
            setMarking(null);
            if (!block) return;
            const marked = applyInstructionPoints(block, at, points);
            if (onPaper.writing?.commit(marked.block, true)) setWritingFocus({ ...at, ...marked.caret });
          }} />
      )}
      {equation && (
        <EquationDialog text={equation.found.text} start={equation.start}
          onClose={() => { setEquation(null); if (inDocument) onSheet.current?.focus(); else setWritingFocus(equation.at); }}
          onApply={(text) => {
            const { at, found } = equation;
            const gap = { partId: at.partId, beforeQuestionId: at.beforeQuestionId };
            const block: FreeTextBlock = writingOf(editor.latest(), at.id) ?? { kind: 'text', id: newPaperId(), ...gap, paragraphs: [''] };
            const placed = placeEquation(block, found, text);
            // One change: Ctrl+Z gives the equation back as it was.
            if (!onPaper.writing?.commit(placed.block, true, at.beforeBlockId)) return;
            setEquation(null);
            setWritingFocus({ ...gap, id: block.id, start: placed.caret, end: placed.caret });
          }} />
      )}
      <PublishDialog open={dialog === 'publish'} onClose={() => setDialog(null)} issues={checks} points={points} total={paper.header.totalPoints}
        targets={targetsLabel} questions={count} pages={pageCount} keyed={keyCount.keyed} partialKey={keyCount.partial}
        publishing={isPublishing} onFix={fix} onPublish={() => void publish()} />
      <PrintCheckDialog open={dialog === 'print'} onClose={() => setDialog(null)} issues={printChecks(pendingPrint)} answerKey={pendingPrint === 'key'}
        onFix={canEdit ? fix : undefined} onPrint={() => { setDialog(null); void printNow(pendingPrint, pendingPdf); }} />
      {canReadPaper && (
        <ImportPaperDialog open={dialog === 'import'} onClose={() => setDialog(null)} language={paper.language} read={readPaper} onRead={importRead} given={givenWord ? null : given}
          onWord={(file) => void openDocument(file)} />
      )}
      {canReadPaper && (
        <AiConvertDialog open={dialog === 'aiConvert'} paper={paper} logo={logo} ministry={ministry} read={readPaper} onClose={() => setDialog(null)}
          onApply={(next, questions) => {
            setDialog(null);
            // One change: Ctrl+Z, or the toast's Undo, gives the writing back as it was.
            if (!change(() => next, { undoable: true, before: 'convert' })) return;
            selection.current = null;
            setWritingFocus(null);
            openQuestion(null);
            notify(t('examPaper.aiConvert.done', { count: questions }), undo);
          }} />
      )}
      {canEdit && (
        <WordImportDialog word={word} paper={paper} blank={isPaperBlank(written)} logo={logo} ministry={ministry}
          onClose={() => setWord(null)} onImport={importWord} />
      )}
      {canEdit && (
        <ConvertQuestionDialog source={converting?.source ?? null} as={converting?.as} paper={paper} logo={logo} ministry={ministry} onClose={() => setConverting(null)}
          onRestoreSelection={inDocument ? (at) => onSheet.current?.goTo(at) : undefined}
          onConvert={(next, question) => {
            setConverting(null);
            // One change: Ctrl+Z, or the toast's Undo, gives the words back as they were.
            if (!change(() => next, { undoable: true })) return;
            selection.current = null;
            setWritingFocus(null);
            openQuestion(question.id, { panel: docked });
            notify(t('examPaper.convert.done', { number: questionNames(next).get(question.id) }), undo);
          }} />
      )}
      {canEdit && (
        <WrittenExercisesDialog open={recognising} paper={paper} logo={logo} ministry={ministry} onClose={() => setRecognising(false)}
          onApply={(result) => {
            setRecognising(false);
            // One change: Ctrl+Z, or the toast's Undo, gives the writing back as it was.
            if (!change(() => result.paper, { undoable: true, before: 'convert' })) return;
            selection.current = null;
            setWritingFocus(null);
            openQuestion(null);
            notify(t('examPaper.exercises.done', { exercises: result.exercises, questions: result.questions.size }), undo);
          }} />
      )}
      {canEdit && (
        <PaperConflictDialog open={choosing} conflict={editor.conflict} paper={written} suggestedTitle={suggestedTitle}
          context={{ ...bankFiling, language: paper.language }} describe={describe} logo={logo} ministry={ministry} onClose={() => setChoosing(false)}
          onReplace={() => { setChoosing(false); void editor.replaceNewer().then((saved) => { if (saved) notify(t('examPaper.toast.saved')); }); }}
          onTake={(copy) => {
            setChoosing(false);
            selection.current = null;
            setWritingFocus(null);
            openQuestion(null);
            void editor.takeNewer(copy);
            notify(t('examPaper.conflict.taken'), undo);
          }} />
      )}
      {canEdit && (
        <PaperVersionsDialog open={dialog === 'versions'} onClose={() => setDialog(null)} examId={examId} owner={owner} current={written} describe={describe} asKept={asKept} logo={logo} ministry={ministry}
          sections={state.targets.length > 1 ? state.targets.flatMap((target) => target.section?.name ?? []) : []}
          onRestore={(version, held) => void restoreVersion(version, held)} />
      )}
      <WordExportDialog exported={exported} onClose={() => setExported(null)} />
      <ShortcutsDialog readOnly={!canEdit} spelling={canSpellcheck} open={dialog === 'shortcuts'} onClose={() => setDialog(null)} />
      <PaperOptionsDialog open={dialog === 'options'} paper={written} word={stillOpened && opened ? { name: opened.file.name, page: opened.file.page, notes: opened.result.notes } : null}
        onClose={() => setDialog(null)} onOriginalHeader={canEdit ? originalHeader : undefined} onSchoolHeader={canEdit ? schoolHeader : undefined}
        onWordPage={(page) => { if (change((current) => withWordPage(current, page), { undoable: true })) notify(t('examPaper.file.pageApplied'), undo); }}
        onDetails={file.onDetails} onTemplates={file.onTemplates && (() => setDialog('templates'))} onVersions={file.onVersions}
        onPrintKey={() => requestPrint('key')} onExportKey={canEdit && can('read:exam-papers') ? () => void exportWord('key') : undefined} onShortcuts={() => setDialog('shortcuts')} />
      <SaveAsDialog open={dialog === 'saveAs'} owner={owner} title={t('exams.copyTitle', { title: examLabel })} saving={copying} onSave={(title) => void saveAs(title)} onClose={() => setDialog(null)} />
      <TemplatesDialog key={dialog === 'saveTemplate' ? 'save' : 'choose'} open={dialog === 'templates' || dialog === 'saveTemplate'} saving={dialog === 'saveTemplate'} onClose={() => setDialog(null)} onTemplate={loadTemplate}
        paper={paper} suggestedTitle={suggestedTitle} context={{ ...bankFiling, language: paper.language }} onSaved={loadSavedTemplate} />
      {canSpellcheck && (
        <SpellingDialog open={dialog === 'spelling'} onClose={() => setDialog(null)} paper={editor.latest} check={spellcheckPaper}
          onCorrect={correctSpelling} onShow={showSpelling} />
      )}
    </div>
  );
}

/** Évaluations › Examens (or Évaluations) › its paper. */
/** `start`: what the exam's creation chose for its first paper, read once when it has none yet. */
export default function ExamPaperBuilder({ examId, start = null, owner = 'exams', view = 'document' }: { examId: string; start?: PaperStart | null; owner?: PaperOwner; view?: PaperView }) {
  const { data, isLoading, isFresh, error, refetch } = useExamPaper(examId, owner);
  // Written from the server's paper as it is now, never the tab's older reading of it. Once open, the
  // builder stays through a refresh that fails: what is typed is on the page.
  const [opened, setOpened] = useState<string | null>(null);
  const key = `${owner}:${examId}`;
  if (data && isFresh && !error && opened !== key) setOpened(key);
  // A first paper takes the school's name from the settings: they are read first.
  const { isSettingsLoading } = useSchoolPrintBranding('fr');
  if (isLoading || (opened !== key && !isFresh) || (data && !data.draft && isSettingsLoading)) return <NLoadingState surface="panel" />;
  if (!data || (error && (opened !== key || isAuthorizationError(error)))) return isAuthorizationError(error) ? <NForbiddenState surface="panel" /> : <NErrorState surface="panel" />;
  return <Builder key={key} owner={owner} state={data} examId={examId} start={start} view={view} onExamChanged={refetch} />;
}
