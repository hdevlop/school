'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { BookmarkPlus } from 'lucide-react';
import { cn, NErrorState, NForbiddenState, NLoadingState, SimpleTooltip, toast, useMediaQuery, useNSidebar } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { EXAM_PAPER_LIMITS, EXAM_QUESTION_TYPE_VALUES, examPaperFacts, subjectPaperLanguage, withExamFacts, type ExamPaper, type ExamPaperPart, type ExamPaperImport, type ExamPaperHeader, type ExamPaperKind, type ExamPaperLanguage, type ExamPaperNumbering, type ExamPaperQuestion, type ExamPaperState, type ExamPaperStatus, type ExamQuestionType } from '@sms/contracts';
import { isAuthorizationError } from '@/services/apiError';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { useSchoolPrintBranding } from '@/hooks/useSchoolPrintOptions';
import { printSchoolDocument } from '@/shared/schoolPrintDocument';
import {
  addPart, addQuestion, copySavedQuestion, createQuestion, duplicatePart, duplicateQuestion, emptyPaper, findQuestion, isMathSubject, isPaperBlank, MATH_QUESTION_TYPES,
  nextQuestionPoints, partLanguage, pointsLeft, scalePaperPoints, spreadPartPoints,
  moveQuestionBy, nextPaperIssue, normalizePaper, paperExamLabel, paperIssueKey, paperIssues, paperKeyCount, paperTakesText, showsPoints, paperPoints, questionCount, questionNumbers, removePart, removeQuestion, tabIssueCounts,
  TEXT_FOLD, updatePart, updateQuestion, type IssuePlace, type PaperIssue, type QuestionIssue,
} from '../config/examPaperModel';
import { applyTemplate, type ExamPaperTemplate } from '../config/examPaperTemplates';
import { paperImageCount, paperItemPictureCount } from '../config/paperImage';
import { withImportedPaper } from '../config/paperImport';
import { forgetImportPages } from '../config/paperImportPictures';
import { PAPER_LABELS, assessmentKind } from '../config/paperLabels';
import { MINISTRY_EMBLEM, paperPrintHtml } from '../config/paperDocument';
import { useExamPaper, useExamPaperMutations, useExamSave } from '../hooks/useExamPaper';
import { useExams } from '../../hooks/useExams';
import { examTypeForPaperKind } from '../../config/examOptions';
import ExamForm from '../../components/ExamForm';
import AssessmentForm from '@/features/Assessments/components/AssessmentForm';
import { useAssessments } from '@/features/Assessments/hooks/useAssessments';
import { PAPER_OWNERS, type PaperOwner } from '../config/paperOwner';
import { useExamPaperEditor } from '../hooks/useExamPaperEditor';
import { TemplatesDialog } from './TemplatesDialog';
import { usePaperHeaderFields } from './PaperHeaderForm';
import { BuilderHeader, PaperSummary } from './BuilderHeader';
import { PrintCheckDialog, PublishDialog, ShortcutsDialog } from './BuilderDialogs';
import { ImportPaperDialog } from './ImportPaperDialog';
import { SpellingDialog } from './SpellingDialog';
import { applyCorrection, type SpellFinding, type SpellPlace } from '../config/paperSpelling';
import { patchText, withTextStyleToggled } from '../config/paperBold';
import { PreviewPanel, type PrintKind } from './PreviewPanel';
import { PartLanguage } from './partLanguage';
import { InsertHere, QuestionTools, type PaperEdit } from './PaperEditing';
import type { PaperLayout, QuestionLayout } from './PaperFormat';
import { BuilderPanel, FormatChoices, InPartLanguage, PanelTabs, PanelTip, type BuilderPanelKind, type PanelView } from './BuilderPanel';
import { QuestionEditor } from './QuestionRow';
import { QuestionsTab } from './QuestionsTab';
import { QuestionTypesDialog } from './QuestionTypesDialog';
import { BankBrowser, SaveToBankDialog } from './QuestionBank';

/** A subject read as Arabic: its name in Arabic letters, or named "Arabe". */
const subjectLanguage = (subject: ExamPaperState['exam']['subject']): ExamPaperLanguage => subjectPaperLanguage(subject?.name);

/** The paper a first opening starts from; the exam's own facts (subject, level, session, duration, total) are laid over it. */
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
  // A dictation, a writing or a mathematics paper starts without a reading text.
  const takesText = paperTakesText({ component: state.exam.title, subject: state.exam.subject?.nameAr || state.exam.subject?.name || '' });
  return takesText ? paper : { ...paper, text: { ...paper.text, none: true } };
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

/**
 * The builder takes the sidebar's room for the questions and the paper: it
 * folds the sidebar while it is open and opens it again on leaving, unless it
 * was folded already. The sidebar's own button still opens it meanwhile.
 */
function useRoomFromSidebar() {
  const sidebar = useNSidebar();
  const latest = useRef(sidebar);
  useEffect(() => { latest.current = sidebar; });
  useEffect(() => {
    const start = latest.current;
    if (!start || start.collapsed) return;
    start.setCollapsed(true);
    return () => latest.current?.setCollapsed(false);
  }, []);
}

function useUndoToast() {
  const { t } = useTranslation();
  return useCallback((message: string, undo?: () => void) => {
    toast(message, {
      position: 'bottom-center',
      duration: undo ? 5000 : 2000,
      className: '!border-neutral-800 !bg-neutral-900 !text-white',
      action: undo ? { label: t('examPaper.undo'), onClick: undo } : undefined,
    });
  }, [t]);
}


const isTyping = (target: EventTarget | null) => target instanceof HTMLElement
  && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

function Builder({ owner, state, examId, start, onExamChanged }: { owner: PaperOwner; state: ExamPaperState; examId: string; start: PaperStart | null; onExamChanged: () => Promise<unknown> }) {
  const { t, language: interfaceLanguage } = useTranslation();
  const { can } = useViewerRole();
  const canEdit = can('update:exam-papers');
  // Publishing is an edit: whoever writes the paper publishes it.
  const canPublish = canEdit;
  const notify = useUndoToast();
  useRoomFromSidebar();
  const { savePaper, publishPaper, isPublishing, spellcheckPaper, readPaper } = useExamPaperMutations(examId, owner);
  const canSpellcheck = canEdit && state.spellcheck;
  const canReadPaper = canEdit && state.paperImport;
  const [status, setStatus] = useState<ExamPaperStatus>(state.status);
  const startLanguage = state.draft?.language ?? subjectLanguage(state.exam.subject);
  const { school } = useSchoolPrintBranding(startLanguage);
  const [initial] = useState(() => (state.draft ? normalizePaper(state.draft) : startingPaper(state, school, start, owner)));
  const editor = useExamPaperEditor({
    initial,
    save: canEdit ? savePaper : null,
    onSaved: (saved) => setStatus(saved.status),
    // An assessment's undo steps are kept apart from an exam's, whatever their ids.
    keep: { examId: owner === 'exams' ? examId : `${owner}:${examId}`, version: state.updatedAt },
  });
  const { paper: written, change, undo, redo } = editor;
  const targetIds = useMemo(() => [...new Set([examId, ...state.targets.map((target) => target.id)])], [examId, state.targets]);
  // What the exam says (name, subject, level, session, duration, total) is set on the exam only:
  // the paper shows and prints it as the exam has it now, whatever a template or an old draft holds.
  const facts = useMemo(() => examPaperFacts(state.exam), [state.exam]);
  // The school's name is the settings', in the paper's language.
  const branding = useSchoolPrintBranding(written.language).school;
  const paper = useMemo(() => {
    const described = withExamFacts(written, facts);
    const school = (described.language === 'ar' ? branding.nameAr : null) || branding.name;
    // An assessment's paper with no line typed heads with its type (« Arrêt bilan »), never « Contrôle continu ».
    const session = described.header.session.trim() || (owner === 'assessments' ? assessmentKind(state.exam.type, described.language) : '');
    return { ...described, header: { ...described.header, session, ...(school ? { school } : {}) } };
  }, [written, facts, branding.name, branding.nameAr, owner, state.exam.type]);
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
  const [questionTab, setQuestionTab] = useState<'content' | 'format'>('content');
  const [openQuestionId, setOpenQuestionId] = useState<string | null>(null);
  const [focusQuestionId, setFocusQuestionId] = useState<string | null>(null);
  const [folded, setFolded] = useState<ReadonlySet<string>>(() => new Set());
  const [showKey, setShowKey] = useState(false);
  // Templates open from their button only, never by themselves.
  const [dialog, setDialog] = useState<'publish' | 'print' | 'import' | 'shortcuts' | 'templates' | 'spelling' | null>(null);
  // The types offered for a new question, and where it goes: after the open question, or at its part's end.
  const [inserting, setInserting] = useState<{ partId: string; afterId?: string } | null>(null);
  // The question being saved to the bank, its dialog open.
  const [bankSaving, setBankSaving] = useState<string | null>(null);
  // The print asked for while the paper still has something to check.
  const [pendingPrint, setPendingPrint] = useState<PrintKind>('pupil');
  const paperRef = useRef<HTMLDivElement>(null);
  // Room for a panel beside the paper; narrower, the panel is a sheet from the bottom.
  const docked = useMediaQuery('(min-width: 1024px)');

  const numbers = useMemo(() => questionNumbers(paper), [paper]);
  const issues = useMemo(() => paperIssues(paper), [paper]);
  const counts = useMemo(() => tabIssueCounts(issues), [issues]);
  const questionIssueMap = useMemo(() => new Map<string, QuestionIssue[]>(
    issues.flatMap((issue) => (issue.kind === 'question' ? [[issue.questionId, issue.issues] as const] : [])),
  ), [issues]);
  const points = paperPoints(paper);
  const count = questionCount(paper);
  const keyCount = useMemo(() => paperKeyCount(paper), [paper]);
  // As the paper lays its pages out: the publish summary says how many the team prints.
  const [pageCount, setPageCount] = useState(1);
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
  const suggestedTitle = `${PAPER_LABELS[paper.language].kinds[paper.header.kind]} – ${paper.header.subject || state.exam.subject?.name || ''}`.replace(/ – $/u, '');
  // A paper without a subject yet offers every type; another subject's keeps operations, figures and charts under "Other types".
  const mathPaper = !paper.header.subject.trim() || isMathSubject(paper.header.subject);
  const types = mathPaper ? EXAM_QUESTION_TYPE_VALUES : EXAM_QUESTION_TYPE_VALUES.filter((type) => !MATH_QUESTION_TYPES.includes(type));
  const otherTypes = mathPaper ? [] : MATH_QUESTION_TYPES;
  // A part's own language, when it is not the interface's: its form and its type picker speak it.
  const partCode = (part: ExamPaperPart) => {
    const own = partLanguage(part, paper.language);
    return own === interfaceLanguage ? null : own;
  };

  // ---- actions ------------------------------------------------------------

  const unfold = (id: string) => setFolded((current) => (current.has(id) ? new Set([...current].filter((key) => key !== id)) : current));

  /**
   * The question chosen, and its form opened (`panel`, the default): beside
   * the paper, or in a sheet on a phone. A click on the paper only chooses it
   * on a phone, where its tools' Edit opens the form. None closes the form.
   */
  const openQuestion = useCallback((questionId: string | null, options: { focus?: boolean; panel?: boolean } = {}) => {
    setOpenQuestionId(questionId);
    setFocusQuestionId(options.focus ? questionId : null);
    if (!questionId) { setPanel((current) => (current === 'question' ? null : current)); return; }
    if (options.panel ?? true) setPanel('question');
    const place = findQuestion(editor.latest(), questionId);
    if (place) setFolded((current) => (current.has(place.part.id) ? new Set([...current].filter((id) => id !== place.part.id)) : current));
  }, [editor]);

  const addQuestionOf = useCallback((partId: string, type: ExamQuestionType, afterId?: string, points?: number) => {
    const question = createQuestion(type, points !== undefined ? { points } : {});
    change((current) => addQuestion(current, partId, question, afterId));
    setQuestionTab('content');
    openQuestion(question.id, { focus: true });
  }, [change, openQuestion]);

  // A question from the bank: a copy after the open question or at its part's end, chosen on the paper; undone from its toast.
  const insertFromBank = useCallback((partId: string, saved: ExamPaperQuestion, afterId?: string) => {
    const { question, lostPictures } = copySavedQuestion(editor.latest(), saved);
    if (!change((current) => addQuestion(current, partId, question, afterId), { undoable: true })) return;
    setQuestionTab('content');
    openQuestion(question.id, { panel: docked });
    notify(t(lostPictures ? 'examPaper.bank.insertedWithoutPicture' : 'examPaper.bank.inserted'), undo);
  }, [change, docked, editor, notify, openQuestion, t, undo]);

  const deleteQuestion = useCallback((questionId: string) => {
    const number = numbers.get(questionId);
    if (change((current) => removeQuestion(current, questionId), { undoable: true })) {
      if (openQuestionId === questionId) openQuestion(null);
      notify(t('examPaper.toast.questionDeleted', { number }), undo);
    }
  }, [change, notify, numbers, openQuestion, openQuestionId, t, undo]);

  const loadTemplate = useCallback((template: ExamPaperTemplate) => {
    const replacing = !isPaperBlank(editor.latest());
    change((current) => applyTemplate(current, template), { undoable: true });
    setOpenQuestionId(null);
    setFolded(new Set());
    // A template sets the paper's details: shown beside it where there is room.
    setPanel(template !== 'blank' && docked ? 'details' : null);
    notify(t(`examPaper.toast.template.${template}`), replacing ? undo : undefined);
  }, [change, docked, editor, notify, t, undo]);

  const actions = useMemo(() => ({
    openQuestion: (questionId: string | null, options?: { focus?: boolean }) => openQuestion(questionId, options),
    changeQuestion: (questionId: string, update: Parameters<typeof updateQuestion>[2], options?: { undoable?: boolean }) => {
      change((current) => updateQuestion(current, questionId, update), options);
    },
    duplicateQuestion: (questionId: string) => {
      let copy: string | null = null;
      change((current) => { const result = duplicateQuestion(current, questionId); copy = result.id; return result.paper; });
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
      if (change((current) => removePart(current, partId), { undoable: true })) {
        notify(t('examPaper.toast.partDeleted', { name: part?.title.trim() || t('examPaper.part.untitledShort') }), undo);
      }
    },
    addPart: () => change((current) => addPart(current)),
    duplicatePart: (partId: string) => {
      let copy: string | null = null;
      change((current) => { const result = duplicatePart(current, partId); copy = result.id; return result.paper; }, { undoable: true });
      if (copy) notify(t('examPaper.toast.partDuplicated'), undo);
      else toast.error(t('examPaper.toast.partNotDuplicated'));
    },
    setNumbering: (numbering: ExamPaperNumbering) => change((current) => ({ ...current, header: { ...current.header, numbering } })),
    move: (next: ExamPaper, kind: 'question' | 'part') => {
      change(() => next, { undoable: true });
      notify(kind === 'part' ? t('examPaper.toast.partMoved') : t('examPaper.toast.questionMoved'), undo);
    },
    toggleFold: (partId: string, fold?: boolean) => setFolded((current) => {
      const next = new Set(current);
      if (fold ?? !current.has(partId)) next.add(partId); else next.delete(partId);
      return next;
    }),
  }), [addQuestionOf, change, deleteQuestion, docked, editor, facts, notify, openQuestion, t, undo]);

  // A new question goes after the open one, or at the end of the last part; a paper without a part takes one first.
  const startInsert = useCallback(() => {
    const latest = editor.latest();
    const place = openQuestionId ? findQuestion(latest, openQuestionId) : null;
    if (place) { setInserting({ partId: place.part.id, afterId: place.question.id }); return; }
    const last = latest.parts.at(-1);
    if (last) { setInserting({ partId: last.id }); return; }
    let partId: string | undefined;
    change((current) => { const next = addPart(current); partId = next.parts.at(-1)?.id; return next; });
    if (partId) setInserting({ partId });
  }, [change, editor, openQuestionId]);

  // A paper the AI import read: added as one change to undo, to check before saving.
  const importRead = (read: ExamPaperImport) => {
    const outcome = withImportedPaper(editor.latest(), read);
    change(() => outcome.paper, { undoable: true });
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

  const print = useCallback(async () => {
    if (!paperRef.current) return;
    const origin = window.location.origin;
    try {
      await printSchoolDocument(paperPrintHtml(paperRef.current, { title: paper.title.trim() || suggestedTitle, language: paper.language, origin }));
    } catch {
      toast.error(t('examPaper.toast.printFailed'));
    }
  }, [paper.language, paper.title, suggestedTitle, t]);

  // The pupils' paper or its answer key, as asked, never as it happens to be shown: the preview turns to what is printed.
  const printNow = useCallback((kind: PrintKind) => {
    flushSync(() => setShowKey(kind === 'key'));
    void print();
  }, [print]);

  // A writer is told first what is left to check: an empty question is printed for the whole class.
  const requestPrint = useCallback((kind: PrintKind) => {
    if (canEdit && issues.length) {
      setPendingPrint(kind);
      setDialog('print');
      return;
    }
    printNow(kind);
  }, [canEdit, issues.length, printNow]);

  // The questions' points brought to the exam's total, by their weight; undone from its toast.
  const fitPoints = useCallback(() => {
    const total = paper.header.totalPoints;
    if (change((current) => scalePaperPoints(current, total), { undoable: true })) {
      notify(t('examPaper.toast.pointsFitted', { total }), undo);
    }
  }, [change, notify, paper.header.totalPoints, t, undo]);

  const save = useCallback(async () => {
    if (await editor.flush()) notify(t('examPaper.toast.saved'));
    else toast.error(t('examPaper.save.failed'));
  }, [editor, notify, t]);

  const publish = async () => {
    if (!(await editor.flush())) { toast.error(t('examPaper.save.failed')); return; }
    try {
      const published = await publishPaper();
      setStatus(published.status);
      editor.adopt(published.updatedAt);
      setDialog(null);
      notify(t('examPaper.toast.published', { targets: targetsLabel }));
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : t('examPaper.toast.publishFailed'));
    }
  };

  // Adding or removing the reading text is one change to undo; typing in it is not.
  const changeText = (patch: Partial<ExamPaper['text']>) => {
    change((current) => ({ ...current, text: patchText(current.text, patch) }), patch.none === undefined ? undefined : { undoable: true });
    if (patch.none === false) unfold(TEXT_FOLD);
    if (patch.none === true) notify(t('examPaper.toast.textRemoved'), undo);
  };

  // The plan holds what is not typed on the paper: a part's planned points, the reading text's options, the order.
  const showPlan = (unfolded?: string) => {
    if (unfolded) unfold(unfolded);
    openQuestion(null);
    setPanel('plan');
  };

  // Each warning opens where it is mended: the question's form, the exam's details (its total), the plan.
  const fix = (issue: PaperIssue) => {
    setDialog(null);
    if (issue.kind === 'question') { openQuestion(issue.questionId, { focus: true }); return; }
    if (issue.kind === 'total') { openQuestion(null); setPanel('details'); return; }
    if (issue.kind === 'empty') { startInsert(); return; }
    showPlan(issue.kind === 'text' ? TEXT_FOLD : issue.partId);
  };

  // The next warning after the open question's, or after the last one gone to (nextPaperIssue), round to the first.
  const lastIssue = useRef<IssuePlace | null>(null);
  const nextIssue = () => {
    const open = openQuestionId ? issues.findIndex((issue) => issue.kind === 'question' && issue.questionId === openQuestionId) : -1;
    const next = nextPaperIssue(issues, open >= 0 ? { key: paperIssueKey(issues[open]), index: open } : lastIssue.current);
    if (!next) return;
    lastIssue.current = next.place;
    fix(next.issue);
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
    if (place.kind === 'question') openQuestion(place.questionId, { focus: true });
    else showPlan(place.kind === 'text' ? TEXT_FOLD : place.partId);
  };

  // A click on the paper chooses the question: its form opens beside the paper where there is room;
  // on a phone the paper stays, to type on, and the tools' Edit opens the form.
  const selectFromPaper = (questionId: string) => {
    if (!canEdit) return;
    openQuestion(questionId, { panel: docked });
  };

  // A text typed on the paper is one change, taken back whole by Ctrl+Z: its field is gone by then.
  const onPaper = useMemo<PaperEdit>(() => ({
    question: (questionId, update) => { change((current) => updateQuestion(current, questionId, update), { undoable: true }); },
    part: (partId, patch) => { change((current) => updatePart(current, partId, patch), { undoable: true }); },
    text: (body) => { change((current) => ({ ...current, text: patchText(current.text, { body }) }), { undoable: true }); },
    textStyle: (body, style, start, end) => {
      change((current) => ({ ...current, text: withTextStyleToggled(current.text, body, style, start, end) }), { undoable: true });
    },
  }), [change]);

  const onPaperLayout = (patch: PaperLayout) => { change((current) => ({ ...current, header: { ...current.header, ...patch } }), { undoable: true }); };
  // A size or a room set by a click, taken back by Ctrl+Z one click at a time.
  const onQuestionLayout = (patch: QuestionLayout) => { if (openQuestionId) actions.changeQuestion(openQuestionId, patch, { undoable: true }); };

  const open = openQuestionId ? findQuestion(paper, openQuestionId) : null;
  // In the open question's part's language, as its form: a French part's « Tableau », « 10 p ».
  const openLanguage = open ? partCode(open.part) : null;
  const questionTools = open && (
    <PartLanguage language={openLanguage}>
      <QuestionTools
        question={open.question}
        header={paper.header}
        number={numbers.get(open.question.id)}
        canMoveUp={moveQuestionBy(paper, open.question.id, -1) !== paper}
        canMoveDown={moveQuestionBy(paper, open.question.id, 1) !== paper}
        onPoints={(value) => actions.changeQuestion(open.question.id, { points: value })}
        onLayout={onQuestionLayout}
        onMove={(delta) => {
          const before = editor.latest();
          const moved = moveQuestionBy(before, open.question.id, delta);
          if (moved !== before) actions.move(moved, 'question');
        }}
        onDuplicate={() => actions.duplicateQuestion(open.question.id)}
        onSaveToBank={() => setBankSaving(open.question.id)}
        onDelete={() => actions.deleteQuestion(open.question.id)}
        onEdit={() => { setQuestionTab('content'); setPanel('question'); }}
        onClose={() => openQuestion(null)}
      />
    </PartLanguage>
  );
  const insertHere = open && (
    <PartLanguage language={openLanguage}><InsertHere onInsert={startInsert} /></PartLanguage>
  );

  // ---- keyboard -----------------------------------------------------------

  const keys = useRef({ save, requestPrint, undo, redo, actions, openQuestionId, openQuestion, addQuestionOf, facts, dialog, inserting, bankSaving, panel, docked, notify, canEdit, canSpellcheck });
  useEffect(() => { keys.current = { save, requestPrint, undo, redo, actions, openQuestionId, openQuestion, addQuestionOf, facts, dialog, inserting, bankSaving, panel, docked, notify, canEdit, canSpellcheck }; });
  // The pages of a paper imported here are this paper's: another exam's builder does not cut from them.
  useEffect(() => forgetImportPages, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const k = keys.current;
      const mod = event.ctrlKey || event.metaKey;
      if (k.dialog || k.inserting || k.bankSaving) return;
      if (mod && event.key.toLowerCase() === 's') { event.preventDefault(); if (k.canEdit) void k.save(); return; }
      // The pupils' paper, even with the answer key shown: the key is printed from its own menu entry only.
      if (mod && event.key.toLowerCase() === 'p') { event.preventDefault(); k.requestPrint('pupil'); return; }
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
      if (mod && (event.key.toLowerCase() === 'y' || (event.shiftKey && event.key.toLowerCase() === 'z')) && !isTyping(event.target)) {
        event.preventDefault();
        if (k.redo()) k.notify(t('examPaper.toast.redone'));
        return;
      }
      if (mod && !event.shiftKey && event.key.toLowerCase() === 'z' && !isTyping(event.target)) {
        event.preventDefault();
        if (k.undo()) k.notify(t('examPaper.toast.undone'));
        return;
      }
      // Escape lets go of the open question, then closes the panel beside the paper (a sheet closes itself).
      if (event.key === 'Escape' && !event.defaultPrevented) {
        if (k.openQuestionId) { k.openQuestion(null); return; }
        if (k.panel && k.docked) { setPanel(null); return; }
      }
      if (event.key === '?' && !isTyping(event.target)) { event.preventDefault(); setDialog('shortcuts'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editor, t]);

  // ---- layout -------------------------------------------------------------

  const origin = typeof window === 'undefined' ? 'http://localhost' : window.location.origin;
  const logo = branding.logo ? new URL(branding.logo, origin).href : null;
  // The Ministry's emblem, as on the school's other printed documents.
  const ministry = new URL(MINISTRY_EMBLEM, origin).href;
  const summary = (
    <PaperSummary duration={paper.header.duration} count={count} points={points} total={paper.header.totalPoints} showPoints={showsPoints(paper)}
      onFit={canEdit ? fitPoints : undefined} />
  );
  const canAddImage = paperImageCount(paper) < EXAM_PAPER_LIMITS.images;
  const canAddItemPicture = paperItemPictureCount(paper) < EXAM_PAPER_LIMITS.itemPictures;

  // The panel's view: what `panel` names, while it still has something to show.
  const openNumber = open ? numbers.get(open.question.id) : undefined;
  const panelView: PanelView | null = (() => {
    if (!canEdit) return null;
    if (panel === 'question' && open) {
      return {
        title: t('examPaper.panel.question', { number: openNumber ?? '', type: t(`examPaper.types.${open.question.type}`) }),
        lead: (
          <span className={cn('flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums',
            questionIssueMap.has(open.question.id) ? 'bg-amber-500 text-white' : 'bg-primary text-primary-foreground')}>{openNumber}</span>
        ),
        tabs: (
          <PanelTabs<'content' | 'format'> value={questionTab} onValue={setQuestionTab}
            options={[{ value: 'content', label: t('examPaper.panel.content') }, { value: 'format', label: t('examPaper.panel.format') }]} />
        ),
        body: questionTab === 'content' ? (
          <InPartLanguage language={openLanguage}>
            <QuestionEditor key={open.question.id} bare question={open.question} focusPrompt={focusQuestionId === open.question.id}
              onChange={(update, options) => actions.changeQuestion(open.question.id, update, options)}
              canAddImage={canAddImage} canAddItemPicture={canAddItemPicture} mathPaper={mathPaper} language={partLanguage(open.part, paper.language)} />
          </InPartLanguage>
        ) : (
          <FormatChoices question={open.question} number={openNumber} header={paper.header} language={openLanguage}
            onQuestion={onQuestionLayout} onPaper={onPaperLayout} />
        ),
        footer: <PanelTip />,
        actions: (
          <SimpleTooltip content={t('examPaper.bank.save')}>
            <button type="button" onClick={() => setBankSaving(open.question.id)}
              className="flex h-8 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground">
              <BookmarkPlus className="size-4" aria-hidden />{t('examPaper.bank.saveShort')}
            </button>
          </SimpleTooltip>
        ),
      };
    }
    if (panel === 'format') {
      return {
        title: t('examPaper.panel.format'),
        body: <FormatChoices question={open?.question ?? null} number={openNumber} header={paper.header} language={openLanguage}
          onQuestion={onQuestionLayout} onPaper={onPaperLayout} />,
      };
    }
    if (panel === 'details') return { title: t('examPaper.tabs.infos'), body: examForm, wide: true };
    if (panel === 'plan') {
      return {
        title: t('examPaper.panel.plan'),
        body: (
          <QuestionsTab paper={paper} numbers={numbers} issues={questionIssueMap} openQuestionId={null} focusQuestionId={null}
            folded={folded} actions={actions} onText={changeText} />
        ),
      };
    }
    return null;
  })();
  // Beside the paper, closing the question's form lets go of it; a phone's sheet closes on the question still chosen, its tools over it.
  const closePanel = () => { if (panel === 'question' && docked) openQuestion(null); else setPanel(null); };

  const preview = (
    <PreviewPanel paper={paper} numbers={numbers} activeQuestionId={openQuestionId} showKey={showKey} onShowKeyChange={setShowKey}
      onSelectQuestion={selectFromPaper} onPrint={requestPrint} onPageCount={setPageCount} paperRef={paperRef} logo={logo} ministry={ministry}
      onShortcuts={() => setDialog('shortcuts')} summary={summary}
      edit={canEdit ? {
        canUndo: editor.canUndo, canRedo: editor.canRedo, onSave: () => void save(),
        onSpellcheck: canSpellcheck ? () => setDialog('spelling') : undefined,
        onUndo: () => { if (undo()) notify(t('examPaper.toast.undone')); },
        onRedo: () => { if (redo()) notify(t('examPaper.toast.redone')); },
        onPaper,
        onLayout: onPaperLayout,
        onQuestionLayout,
        onInsert: startInsert,
        onAddPart: actions.addPart,
        onAddText: paper.text.none ? () => changeText({ none: false }) : undefined,
        onDetails: () => { openQuestion(null); setPanel((current) => (current === 'details' && docked ? null : 'details')); },
        detailsToFix: counts.infos,
        onPlan: () => { openQuestion(null); setPanel((current) => (current === 'plan' && docked ? null : 'plan')); },
        onFormat: () => setPanel('format'),
        review: issues.length ? { count: issues.length, onNext: nextIssue } : null,
        panel,
        tools: questionTools,
        insertHere,
      } : undefined} />
  );

  const insertPart = inserting ? paper.parts.find((part) => part.id === inserting.partId) : undefined;

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-2">
      <BuilderHeader
        owner={owner}
        examLabel={examLabel}
        onDetails={canEdit ? () => { openQuestion(null); setPanel('details'); } : undefined}
        status={status}
        save={{ status: editor.status, at: editor.savedAt, retry: () => void editor.flush() }}
        canEdit={canEdit}
        canPublish={canPublish}
        onTemplates={() => setDialog('templates')}
        onImport={canReadPaper ? () => setDialog('import') : undefined}
        onPublish={() => setDialog('publish')}
      />

      {/* The paper is the page, as in a word processor; what changes it opens beside it. */}
      <div className="flex min-h-0 flex-1 gap-2">
        <div className="min-h-0 min-w-0 flex-1">{preview}</div>
        {canEdit && <BuilderPanel docked={docked} view={panelView} onClose={closePanel} />}
      </div>

      {inserting && insertPart && (
        <PartLanguage language={partCode(insertPart)}>
          <QuestionTypesDialog open partName={insertPart.title.trim() || t('examPaper.part.untitled', { number: paper.parts.indexOf(insertPart) + 1 })}
            types={types} otherTypes={otherTypes} onClose={() => setInserting(null)}
            onType={(type) => addQuestionOf(insertPart.id, type, inserting.afterId, nextQuestionPoints(pointsLeft(withExamFacts(editor.latest(), facts), insertPart.id)))}
            onText={paper.text.none ? () => changeText({ none: false }) : undefined}
            bank={(
              <BankBrowser context={{ ...bankFiling, language: partLanguage(insertPart, paper.language) }}
                onInsert={(saved) => { setInserting(null); insertFromBank(insertPart.id, saved, inserting.afterId); }} />
            )} />
        </PartLanguage>
      )}
      {bankSaving && (() => {
        const place = findQuestion(paper, bankSaving);
        if (!place) return null;
        const language = partLanguage(place.part, paper.language);
        return (
          <PartLanguage language={partCode(place.part)}>
            <SaveToBankDialog question={place.question} context={{ ...bankFiling, language }} onClose={() => setBankSaving(null)} />
          </PartLanguage>
        );
      })()}
      <PublishDialog open={dialog === 'publish'} onClose={() => setDialog(null)} issues={issues} points={points} total={paper.header.totalPoints}
        targets={targetsLabel} questions={count} pages={pageCount} keyed={keyCount.keyed}
        publishing={isPublishing} onFix={fix} onPublish={() => void publish()} />
      <PrintCheckDialog open={dialog === 'print'} onClose={() => setDialog(null)} issues={issues} answerKey={pendingPrint === 'key'}
        onFix={fix} onPrint={() => { setDialog(null); printNow(pendingPrint); }} />
      {canReadPaper && (
        <ImportPaperDialog open={dialog === 'import'} onClose={() => setDialog(null)} language={paper.language} read={readPaper} onRead={importRead} />
      )}
      <ShortcutsDialog open={dialog === 'shortcuts'} onClose={() => setDialog(null)} />
      <TemplatesDialog open={dialog === 'templates'} onClose={() => setDialog(null)} onTemplate={loadTemplate} />
      {canSpellcheck && (
        <SpellingDialog open={dialog === 'spelling'} onClose={() => setDialog(null)} paper={editor.latest} check={spellcheckPaper}
          onCorrect={correctSpelling} onShow={showSpelling} />
      )}
    </div>
  );
}

/** Évaluations › Examens (or Évaluations) › its paper. */
/** `start`: what the exam's creation chose for its first paper, read once when it has none yet. */
export default function ExamPaperBuilder({ examId, start = null, owner = 'exams' }: { examId: string; start?: PaperStart | null; owner?: PaperOwner }) {
  const { data, isLoading, error, refetch } = useExamPaper(examId, owner);
  // A first paper takes the school's name from the settings: they are read first.
  const { isSettingsLoading } = useSchoolPrintBranding('fr');
  if (isLoading || (data && !data.draft && isSettingsLoading)) return <NLoadingState surface="panel" />;
  if (error || !data) return isAuthorizationError(error) ? <NForbiddenState surface="panel" /> : <NErrorState surface="panel" />;
  return <Builder key={`${owner}:${examId}`} owner={owner} state={data} examId={examId} start={start} onExamChanged={refetch} />;
}
