'use client';

import { useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { BookOpenCheck, Download, FilePenLine, FilePlus2, FileUp, FolderOpen, Loader2, Pencil, Plus, Trash2, Upload } from 'lucide-react';
import { NButton, NEmptyState, NErrorState, NForbiddenState, NPageHeaderActions, toast, useMediaQuery } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { TEACHER_FILE_ACCEPT, TEACHER_FILE_TYPES, isUploadedFile, opensInBrowser, type TeacherFile, type TeacherFileIcon, type UploadedTeacherFile } from '@sms/contracts';
import { SchoolPageHeader as NPageHeader } from '@/components/SchoolPageHeader';
import { SchoolTable as NTable } from '@/components/SchoolTable';
import { TableFilesView, type FileTile } from '@/components/TableFilesView';
import { TypedFileIcon, WordFileIcon } from '@/components/FileIcons';
import { FileDropZone } from '@/components/FileDropZone';
import { HeaderActionsMenu } from '@/components/HeaderActionsMenu';
import { useAssessments } from '@/features/Assessments/hooks/useAssessments';
import { useAssessmentFiles } from '@/features/Assessments/hooks/useAssessmentFiles';
import AssessmentCard from '@/features/Assessments/components/AssessmentCard';
import { downloadRoutineFile } from '@/features/ClassRoutines/utils/routineExport';
import ExamCard from '@/features/Exams/components/ExamCard';
import { useExams } from '@/features/Exams/hooks/useExams';
import { useExamFiles } from '@/features/Exams/hooks/useExamFiles';
import type { ExamRow } from '@/features/Exams/hooks/useExamsTableColumns';
import { usePaperImport } from '@/features/Exams/import/usePaperImport';
import { usePaperFileExport } from '@/features/Exams/paper/hooks/usePaperFileExport';
import { openReceipt } from '@/features/Fleet/components/ReceiptPicker';
import { useTeachers } from '@/features/Teachers/hooks/useTeachers';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { useFolderPath } from '@/hooks/useFolderPath';
import { useSchoolFormat } from '@/hooks/useSchoolFormat';
import { hasFailedToLoad, isAuthorizationError } from '@/services/apiError';
import { getTeacherFileContentApi } from '@/services/teacherFileApi';
import { permissionMenuItem } from '@/shared/actionPermissions';
import { FEATURE_ICONS } from '@/shared/featureIcons';
import { readsAllDocuments } from '@/shared/pageAccess';
import PageHeaderGlobalActions from '@/shared/PageHeaderGlobalActions';
import { useDialog } from '@/shared/useDialog';
import { DOCUMENT_KINDS, documentEntries, documentFolder, documentLevels, type DocumentEntry, type DocumentKind } from '../config/teacherFolders';
import { useAddFiles } from '../hooks/useAddFiles';
import { useLessonExport } from '../hooks/useLessonExport';
import { useRenameFile } from '../hooks/useRenameFile';
import { useTeacherFiles } from '../hooks/useTeacherFiles';
import { NewLessonForm } from './NewLessonForm';

const FILES_ONLY = ['files'] as const;
const NO_COLUMNS = [{ id: 'name', accessorFn: (entry: DocumentEntry) => entry.id }];
const ICONS: Record<Exclude<TeacherFileIcon, 'word'>, { type: string; color: string }> = {
  pdf: { type: 'PDF', color: '#c9302c' },
  sheet: { type: 'XLS', color: '#1d7a45' },
  slides: { type: 'PPT', color: '#c8501f' },
  image: { type: 'IMG', color: '#6d4fc2' },
};

const LESSON_COLOR = '#0f766e';

const fileIcon = (file: UploadedTeacherFile) => {
  const { icon } = TEACHER_FILE_TYPES[file.extension];
  return icon === 'word' ? <WordFileIcon /> : <TypedFileIcon {...ICONS[icon]} />;
};
const fullName = (file: TeacherFile) => (isUploadedFile(file) ? `${file.name}.${file.extension}` : file.name);
const fileSize = (bytes: number) => (bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`);

/**
 * Documents: a folder for each teacher, holding their exams' papers, their
 * assessments' papers, and « Divers », the files they keep (worksheets,
 * photos) and the lessons they write here. A teacher, or the secretary, opens
 * straight on their own; the principal and the administrator, on everyone's.
 * The registrar reads the whole school's papers, by class, and keeps no files.
 */
export default function TeacherFilesPage() {
  const { t } = useTranslation();
  const router = useRouter();
  const viewer = useViewerRole();
  const { openDialog, confirmDelete } = useDialog();
  const { displayDateOnly } = useSchoolFormat();
  const isPhone = useMediaQuery('(max-width: 767px)');
  const { path, setPath } = useFolderPath('teacher-files');

  const byOwner = readsAllDocuments(viewer.role);
  const canWritePaper = viewer.can('update:exam-papers');
  // Whoever may add no file and has none is shown no empty Divers.
  const keepsFiles = viewer.can('create:teacher-files');
  // A folder of papers is for who may open them: the secretary, the assessments' and not the exams'.
  const canReadExams = viewer.can('read:exams') && viewer.can('read:exam-papers');
  const canReadPaper = viewer.can('read:assessment-papers'), canReadAssessments = viewer.can('read:assessments');
  // A teacher's exams come from Planning, as in the Exams list.
  const plansInPlanning = !viewer.can('create:exams') && viewer.can('update:exam-planning');

  const exams = useExams({ enabled: canReadExams });
  const assessments = useAssessments({ enabled: canReadAssessments });
  const teachers = useTeachers({ enabled: byOwner });
  const { list: files, createLesson, remove } = useTeacherFiles();
  const renameFile = useRenameFile();
  const { addFiles, progress } = useAddFiles();
  const examFiles = useExamFiles(true), assessmentFiles = useAssessmentFiles(canReadPaper);
  const examExport = usePaperFileExport('exams'), assessmentExport = usePaperFileExport('assessments'), lessonExport = useLessonExport();
  const paperImport = usePaperImport();

  const people = useMemo(() => (byOwner
    ? ((teachers.teachers ?? []) as Array<{ id: string; staffId: string; name?: string | null }>)
      .map(({ id, staffId, name }) => ({ key: staffId, label: name || id, teacherId: id }))
      .sort((left, right) => left.label.localeCompare(right.label))
    : null), [byOwner, teachers.teachers]);
  const entries = useMemo(() => documentEntries({
    exams: canReadExams ? (exams.exams ?? []) as ExamRow[] : [],
    assessments: canReadAssessments ? (assessments.assessments ?? []) as ExamRow[] : [],
    files: files.data ?? [],
    staffOf: people && new Map(people.map(({ key, teacherId }) => [teacherId, key])),
  }), [people, canReadExams, canReadAssessments, exams.exams, assessments.assessments, files.data]);

  const hasFiles = keepsFiles || Boolean(files.data?.length);
  const levels = useMemo(() => documentLevels({
    teachers: people,
    kinds: DOCUMENT_KINDS
      .filter((kind) => (kind === 'exams' ? canReadExams : kind === 'assessments' ? canReadAssessments : hasFiles))
      .map((kind) => ({ key: kind, label: t(`teacherFiles.folders.${kind}`) })),
  }), [people, canReadExams, canReadAssessments, hasFiles, t]);

  const sources = [
    ...(canReadExams ? [{ error: exams.error, rows: exams.exams, isLoading: exams.isExamsLoading }] : []),
    ...(canReadAssessments ? [{ error: assessments.error, rows: assessments.assessments, isLoading: assessments.isAssessmentsLoading }] : []),
    ...(byOwner ? [{ error: teachers.error, rows: teachers.teachers, isLoading: teachers.isTeachersLoading }] : []),
    { error: files.error, rows: files.data, isLoading: files.isPending },
  ];
  // One list that failed is not an empty folder: the page says so rather than show the others alone.
  const error = sources.find((source) => hasFailedToLoad(source.error, source.rows))?.error ?? null;
  const isLoading = sources.some((source) => source.isLoading);

  // Files go in one person's Divers: the open folder's, or one's own. A paper goes to the exam or assessment it is for.
  const here = documentFolder(path, byOwner);
  const canAddTo = (ownerId: string | undefined) => viewer.can('create:teacher-files') && (!byOwner || Boolean(ownerId));
  const canAddHere = canAddTo(here.ownerId) && (!here.kind || here.kind === 'other');
  const importPlace = (owner: 'exams' | 'assessments', { ownerId, classId }: { ownerId?: string; classId?: string }) =>
    ({ owner, classId, teacherId: people?.find(({ key }) => key === ownerId)?.teacherId });
  const importsHere = here.kind && here.kind !== 'other' && paperImport.can(here.kind) ? importPlace(here.kind, here) : null;
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<string | undefined>(undefined);
  const chooseFiles = (ownerId: string | undefined) => {
    target.current = ownerId;
    input.current?.click();
  };
  const showDivers = (ownerId: string | undefined) => setPath([...(ownerId ? [ownerId] : []), 'other']);
  const addTo = async (chosen: File[], ownerId: string | undefined) => {
    if (await addFiles(chosen, ownerId)) showDivers(ownerId);
  };
  const drop = importsHere ? (chosen: File[]) => paperImport.start(importsHere, chosen)
    : canAddHere ? (chosen: File[]) => { void addTo(chosen, here.ownerId); } : undefined;
  const openLesson = (id: string) => router.push(`/teacher-files/${id}`);
  const newLesson = (ownerId: string | undefined) => openDialog({
    title: t('teacherFiles.lesson.new'),
    children: <NewLessonForm />,
    primaryButton: {
      form: 'lesson-form',
      text: t('teacherFiles.lesson.create'),
      onClick: async ({ name, language }) => {
        const { blankLesson } = await import('../config/lessonDocument');
        const { id } = await createLesson.mutateAsync({ name, staffId: ownerId, content: blankLesson(language) });
        // The lesson is found again where it was written.
        showDivers(ownerId);
        openLesson(id);
      },
    },
  });
  /** A Word file opened in the editor as a lesson of its own: the file kept stays as it is. */
  const editCopy = async (file: UploadedTeacherFile) => {
    const working = toast.loading(t('teacherFiles.lesson.reading'));
    try {
      const word = await getTeacherFileContentApi(file.id);
      const { lessonFromWord, wordRefusal } = await import('../config/lessonDocument');
      const read = await lessonFromWord(word).catch(async (error) => {
        toast.error(t(`examPaper.word.refused.${await wordRefusal(error)}`));
        return null;
      });
      if (!read) return;
      const { id } = await createLesson.mutateAsync({ name: file.name, staffId: byOwner ? file.staffId : undefined, content: read.document });
      if (read.lost) toast.warning(t('teacherFiles.lesson.copiedPart', { count: read.lost }), { duration: 10_000 });
      else toast.success(t('teacherFiles.lesson.copied'));
      openLesson(id);
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : t('teacherFiles.openFailed'));
    } finally {
      toast.dismiss(working);
    }
  };

  const folderMenu = (folder: readonly string[]) => {
    const { ownerId, kind, classId } = documentFolder(folder, byOwner);
    if (byOwner && !ownerId) return [];
    const withClass = (page: string) => (classId ? `${page}?class=${encodeURIComponent(classId)}` : page);
    return [
      ...(kind === 'exams' ? [...paperImport.menuItem(importPlace('exams', { ownerId, classId })), ...(viewer.can('create:exams') || viewer.can('update:exam-planning') ? [plansInPlanning
        ? { label: t('examPlanning.myLessons'), icon: BookOpenCheck, onSelect: () => router.push('/exam-planning') }
        : permissionMenuItem(viewer, 'create:exams', { label: t('exams.newHere'), icon: Plus, onSelect: () => router.push(withClass('/exams/new')) })] : [])] : []),
      ...(kind === 'assessments' && viewer.can('create:assessments') ? [permissionMenuItem(viewer, 'create:assessments', {
        label: t('assessments.newHere'), icon: Plus, onSelect: () => router.push(withClass('/assessments/new')),
      }), ...paperImport.menuItem(importPlace('assessments', { ownerId, classId }))] : []),
      ...(!kind || kind === 'other' ? [permissionMenuItem(viewer, 'create:teacher-files', {
        label: t('teacherFiles.lesson.new'), icon: FilePlus2, onSelect: () => newLesson(ownerId),
      }), permissionMenuItem(viewer, 'create:teacher-files', {
        label: t('teacherFiles.add'), icon: Upload, onSelect: () => chooseFiles(ownerId),
      })] : []),
    ];
  };

  const download = async (file: UploadedTeacherFile) => {
    try {
      downloadRoutineFile(await getTeacherFileContentApi(file.id), fullName(file));
    } catch {
      toast.error(t('teacherFiles.openFailed'));
    }
  };
  const opensPaper = (kind: 'exams' | 'assessments') => kind === 'exams' || canReadPaper;
  const openEntry = (entry: DocumentEntry) => {
    if (entry.kind === 'other') {
      const { file } = entry;
      // A browser shows a PDF or a picture; anything else but a lesson opens in the computer's own program.
      if (!isUploadedFile(file)) openLesson(file.id);
      else if (opensInBrowser(file.extension)) void openReceipt(() => getTeacherFileContentApi(file.id), t('teacherFiles.openFailed'));
      else void download(file);
      return;
    }
    const { paper, kind } = entry;
    if (opensPaper(kind) && ((paper.paperStatus ?? 'none') !== 'none' || canWritePaper)) {
      router.push(`/${kind}/${paper.id}/paper`);
      return;
    }
    openDialog({
      title: t(kind === 'exams' ? 'exams.dialogs.viewTitle' : 'assessments.dialogs.viewTitle'),
      children: kind === 'exams' ? <ExamCard data={paper} /> : <AssessmentCard data={paper} />,
      showButtons: false,
    });
  };
  const removeFile = (file: TeacherFile) => confirmDelete({
    warningText: t('common.deleteConfirm'),
    itemName: fullName(file),
    onConfirm: async () => {
      await remove.mutateAsync(file.id);
      toast.success(t('teacherFiles.deleted'));
    },
  });

  const fileMenu = (file: TeacherFile, open: () => void) => [
    ...(isUploadedFile(file) ? [
      ...(opensInBrowser(file.extension) ? [{ label: t('teacherFiles.open'), icon: FolderOpen, onSelect: open }] : []),
      { label: t('teacherFiles.download'), icon: Download, onSelect: () => { void download(file); } },
      ...(file.extension === 'docx' && viewer.can('create:teacher-files')
        ? [{ label: t('teacherFiles.lesson.editCopy'), icon: FilePenLine, onSelect: () => { void editCopy(file); } }] : []),
    ] : [
      { label: t(viewer.can('update:teacher-files') ? 'teacherFiles.lesson.edit' : 'teacherFiles.open'), icon: FilePenLine, onSelect: open },
      ...lessonExport.exportActions(file),
    ]),
    permissionMenuItem(viewer, 'update:teacher-files', { label: t('teacherFiles.rename'), icon: Pencil, separatorBefore: true, onSelect: () => renameFile(file) }),
    permissionMenuItem(viewer, 'delete:teacher-files', {
      label: t('common.delete'), icon: Trash2, danger: true, separatorBefore: true, onSelect: () => removeFile(file),
    }),
  ];

  const entryMenu = (entry: DocumentEntry) => {
    if (entry.kind === 'other') return fileMenu(entry.file, () => openEntry(entry));
    const { exportActions } = entry.kind === 'exams' ? examExport : assessmentExport;
    return [
      { label: t(opensPaper(entry.kind) ? 'examPaper.open' : 'common.view'), icon: FilePenLine, onSelect: () => openEntry(entry) },
      ...(opensPaper(entry.kind) ? exportActions(entry.paper.id) : []),
    ];
  };

  const tile = (entry: DocumentEntry): FileTile => {
    if (entry.kind !== 'other') return (entry.kind === 'exams' ? examFiles : assessmentFiles).file(entry.paper);
    const { file } = entry;
    const day = file.createdAt ? displayDateOnly(file.createdAt.slice(0, 10)) : undefined;
    return {
      icon: isUploadedFile(file) ? fileIcon(file) : <TypedFileIcon type={t('teacherFiles.lesson.type')} color={LESSON_COLOR} />, title: file.name, distinction: day,
      details: [fullName(file), fileSize(file.size), day].filter(Boolean).join('\n'),
    };
  };

  const addButtons = (ownerId: string | undefined) => (
    <div className="flex flex-wrap justify-center gap-2">
      <NButton type="button" size="sm" onClick={() => newLesson(ownerId)}>
        <FilePlus2 className="size-4" aria-hidden />{t('teacherFiles.lesson.new')}
      </NButton>
      <NButton type="button" size="sm" variant="outline" loading={Boolean(progress)} onClick={() => chooseFiles(ownerId)}>
        <Upload className="size-4" aria-hidden />{t('teacherFiles.add')}
      </NButton>
    </div>
  );
  const paperButtons = (owner: 'exams' | 'assessments', ownerId: string | undefined, label: string) => (
    <div className="flex flex-wrap justify-center gap-2">
      {paperImport.can(owner) && (
        <NButton type="button" size="sm" onClick={() => paperImport.choose(importPlace(owner, { ownerId }))}>
          <FileUp className="size-4" aria-hidden />{t('examPaper.folderImport.title')}
        </NButton>
      )}
      <NButton type="button" size="sm" variant="outline" onClick={() => router.push(`/${owner}`)}>{label}</NButton>
    </div>
  );
  const EMPTY: Record<DocumentKind, (ownerId: string | undefined) => { title: string; description?: string; action?: React.ReactNode }> = {
    exams: (ownerId) => ({ title: t('teacherFiles.empty.exams'), description: t('teacherFiles.empty.examsHint'), action: paperButtons('exams', ownerId, t('teacherFiles.showExams')) }),
    assessments: (ownerId) => ({ title: t('teacherFiles.empty.assessments'), description: t('teacherFiles.empty.assessmentsHint'), action: paperButtons('assessments', ownerId, t('teacherFiles.showAssessments')) }),
    other: (ownerId) => ({ title: t('teacherFiles.empty.other'), description: t('teacherFiles.lesson.addHint'), action: canAddTo(ownerId) ? addButtons(ownerId) : undefined }),
  };
  const renderEmptyFolder = (folder: readonly string[]) => {
    const { ownerId, kind } = documentFolder(folder, byOwner);
    const empty = kind ? EMPTY[kind](ownerId) : { title: t('teacherFiles.empty.teachers'), description: t('teacherFiles.empty.teachersHint') };
    return <NEmptyState surface="panel" icon={FEATURE_ICONS.teacherFiles} {...empty} />;
  };
  const renderError = (currentError: unknown) => (
    isAuthorizationError(currentError) ? <NForbiddenState surface="panel" /> : <NErrorState surface="panel" />
  );
  const rootLabel = t(byOwner ? 'teacherFiles.all' : keepsFiles ? 'teacherFiles.mine' : 'navigation.teacherFiles');

  return (
    <div className="flex h-full min-h-0 w-full flex-col gap-2">
      <NPageHeader
        icon={FEATURE_ICONS.teacherFiles}
        title={rootLabel}
        subtitle={t(`teacherFiles.subtitle.${byOwner ? 'all' : !keepsFiles ? 'papers' : canReadExams ? 'mine' : 'assessments'}`)}
        compactActions={isPhone ? (
          <div className="flex shrink-0 items-center">
            {canAddHere && (
              <NButton type="button" variant="ghost" size="icon" loading={Boolean(progress)} onClick={() => chooseFiles(here.ownerId)}
                aria-label={t('teacherFiles.add')} title={t('teacherFiles.add')}>
                <Upload className="size-5" aria-hidden />
              </NButton>
            )}
            <HeaderActionsMenu contentClassName="md:hidden" hasOwnActions={false}><PageHeaderGlobalActions /></HeaderActionsMenu>
          </div>
        ) : undefined}
      >
        <NPageHeaderActions>
          <PageHeaderGlobalActions />
        </NPageHeaderActions>
      </NPageHeader>

      <input ref={input} type="file" multiple accept={TEACHER_FILE_ACCEPT} className="hidden" aria-label={t('teacherFiles.add')}
        onChange={(event) => {
          const chosen = [...(event.target.files ?? [])];
          // Emptied, so the same file can be chosen again.
          event.target.value = '';
          void addTo(chosen, target.current);
        }} />

      <FileDropZone label={t(importsHere ? 'examPaper.folderImport.drop' : 'teacherFiles.drop')} onFiles={drop}>
        <NTable<DocumentEntry>
          className="min-h-0 flex-1"
          data={entries}
          columns={NO_COLUMNS}
          menu={{ row: entryMenu }}
          showCheckbox={false}
          showAddButton={false}
          loading={isLoading}
          error={error}
          renderError={renderError}
          mode="files"
          availableModes={FILES_ONLY}
          showPagination={false}
          renderCustomMode={{ files: () => (
            <TableFilesView<DocumentEntry>
              rootLabel={rootLabel}
              levels={levels}
              path={path}
              onPathChange={setPath}
              file={tile}
              onOpenFile={openEntry}
              folderMenu={folderMenu}
              renderError={renderError}
              renderEmpty={() => renderEmptyFolder([])}
              renderFilteredEmpty={() => renderEmptyFolder([])}
              renderEmptyFolder={renderEmptyFolder}
            />
          ) }}
          dynamicHeight
        />
        {progress && (
          <p role="status" className="pointer-events-none absolute inset-x-0 bottom-4 mx-auto flex w-fit items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-lg">
            <Loader2 className="size-4 animate-spin" aria-hidden />{t('teacherFiles.adding', progress)}
          </p>
        )}
      </FileDropZone>
      {examExport.element}
      {assessmentExport.element}
      {lessonExport.element}
      {paperImport.element}
    </div>
  );
}
