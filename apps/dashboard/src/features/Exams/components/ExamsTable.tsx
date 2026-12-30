"use client"

import { PermissionButton } from '@/components/PermissionButton';
import { FEATURE_ICONS } from '@/shared/featureIcons';
import { SchoolPageHeader as NPageHeader } from '@/components/SchoolPageHeader';
import { NButton, NPageHeaderActions, NErrorState, NForbiddenState, NEmptyState, toast, useMediaQuery } from 'najm-kit';
import { useDialog } from '@/shared/useDialog';
import { SchoolTable as NTable } from '@/components/SchoolTable';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BookOpenCheck, CopyPlus, FilePenLine, Plus } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import ExamForm from './ExamForm';
import ExamCard from './ExamCard';
import { FileDropZone } from '@/components/FileDropZone';
import { TableFilesView } from '@/components/TableFilesView';
import { usePaperImport } from '../import/usePaperImport';
import { usePaperFileExport } from '../paper/hooks/usePaperFileExport';
import { FilesViewButton } from '@/components/FilesViewButton';
import { useExamPaperDelete } from '../paper/hooks/useExamPaper';
import { canDeletePaper, isExamFile, useExamFiles } from '../hooks/useExamFiles';
import { useFolderPath } from '@/hooks/useFolderPath';
import { useRememberedTableMode } from '@/hooks/useRememberedTableMode';
import { NO_FOLDER } from '@/shared/folderTree';
import { ExamCardPaperContext, ExamMobileCard, withPhoneSkeleton } from './ExamMobileCard';
import { ExamMobileControls, ExamSearchButton, type ExamPhoneFilter } from './ExamMobileControls';
import styles from './ExamsMobile.module.css';
import { HeaderActionsMenu } from '@/components/HeaderActionsMenu';
import { normalizeSearch } from '@/components/HeaderSearchButton';
import { ExamCardSkeleton } from '@/shared/CardSkeletons';
import { useExams } from '../hooks/useExams';
import { useTranslation } from 'najm-i18n/react';
import { useSchoolToday } from '@/hooks/useSchoolFormat';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { examName, examTeacherNames, examTitle, groupPlannedExams, useExamsTableColumns, type ExamRow } from '../hooks/useExamsTableColumns';
import { compareClassNames } from '@sms/contracts';
import { useExamsTableFilters } from '../hooks/useExamsTableFilters';
import { useExamCycleTeacherFilters } from '../hooks/useExamCycleTeacherFilters';
import { useClassSectionTableScope } from '@/features/Classes/hooks/useClassSectionTableScope';
import PageHeaderGlobalActions from '@/shared/PageHeaderGlobalActions';
import { hasFailedToLoad, isCountUnknown, isAuthorizationError, isConflictError } from '@/services/apiError';
import { permissionMenuItem } from '@/shared/actionPermissions';
import { useAcademicYearScope } from '@/features/AcademicYears/hooks/useYearScopedQuery';
import { withAcademicYear } from '@/features/AcademicYears/utils/yearScope';
import * as examApi from '@/services/examApi';
import { examCopyInput, type CopiedExam } from '../config/examCopy';

const ExamSkeleton = withPhoneSkeleton(ExamCardSkeleton);
const EXAM_VIEWS = ['table', 'cards', 'files'] as const;

function ExamsTable() {
  const { t } = useTranslation();
  // Parents and students read these records; they change none of them.
  const viewer = useViewerRole();
  const { isFamily } = viewer;
  const { openDialog, confirmDelete } = useDialog();
  const router = useRouter();
  // A teacher fills in their subjects' lessons in Planning, the one place they plan, which writes
  // each exam to this list once saved.
  const plansInPlanning = !isFamily && !viewer.can('create:exams') && viewer.can('update:exam-planning');
  const planExamButton = plansInPlanning ? (
    <NButton size="sm" asChild autoLoading={false}><Link href="/exam-planning"><BookOpenCheck className="size-4" aria-hidden />{t('examPlanning.myLessons')}</Link></NButton>
  ) : null;
  // The exam builder opens from each exam's paper column, or a phone card's paper chip.
  const paperAccess = useMemo(() => ({ canRead: !isFamily && viewer.can('read:exam-papers'), canWrite: viewer.can('update:exam-papers') }), [isFamily, viewer]);
  const columns = useExamsTableColumns(paperAccess);
  // A phone lists compact cards under one filter button, as Homework does; the search is in the top bar.
  const isPhone = useMediaQuery('(max-width: 767px)');
  // Every role starts on the folders. The view chosen since, table, cards or files, and the open folder
  // are found again on coming back from an exam.
  const { mode: chosenMode, onModeChange } = useRememberedTableMode('exams', 'files');
  const mode = isPhone && chosenMode !== 'files' ? 'cards' : chosenMode;
  const { path, setPath } = useFolderPath('exams');
  const files = useExamFiles(paperAccess.canRead, isFamily);
  const [search, setSearch] = useState('');
  const [phoneType, setPhoneType] = useState('');
  const [phoneStatus, setPhoneStatus] = useState('');
  const scope = useClassSectionTableScope();
  const typeFilters = useExamsTableFilters();

  const {
    exams,
    createExam,
    updateExam,
    deleteExam,
    error,
    isExamsLoading,
    isUpdating,
    isCreating,
    isDeleting,
  } = useExams();
  // Coming exams first, soonest on top; past ones after, latest first. Within
  // a day, by time, class (CP, CE1…), then name. One Planning exam is one row,
  // whatever its number of sections.
  const today = useSchoolToday();
  const examRows = useMemo(() => groupPlannedExams((exams || []) as ExamRow[]), [exams]);
  // Cycle and teacher, offered from the exams listed, beside the class and section.
  const people = useExamCycleTeacherFilters(examRows);
  const { matches: inScope } = scope, { matches: inPeople } = people;
  const rawFilters = useMemo(() => [...people.cycleFilters, ...scope.filters, ...people.teacherFilters, ...typeFilters],
    [people.cycleFilters, people.teacherFilters, scope.filters, typeFilters]);
  // The Files view is browsed by folder: it leaves out the search and the type.
  const fileFilters = useMemo(() => rawFilters.filter(({ name }) => name !== 'title' && name !== 'type'), [rawFilters]);
  // On a phone the type, status and search are filtered here: the table's own filters are not shown.
  const query = isPhone ? normalizeSearch(search.trim()) : '';
  const type = isPhone ? phoneType : '', status = isPhone ? phoneStatus : '';
  const filteredExams = useMemo(() => examRows.filter((row) => inScope(row) && inPeople(row)
    && (!type || row.type === type) && (!status || row.status === status)
    && (!query || [examName(row), row.class?.name, ...examTeacherNames(row)].some((value) => value && normalizeSearch(value).includes(query))),
  ).sort((a, b) => {
    const aPast = a.date < today, bPast = b.date < today;
    if (aPast !== bPast) return aPast ? 1 : -1;
    if (a.date !== b.date) return aPast ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date);
    // Within a day: by start time (untimed last), then class, then name.
    const time = (row: ExamRow) => row.startTime?.slice(0, 5) ?? '99:99';
    return time(a).localeCompare(time(b)) || compareClassNames(a.class?.name ?? '', b.class?.name ?? '') || examTitle(a).localeCompare(examTitle(b));
  }), [examRows, inScope, inPeople, today, type, status, query]);

  // From a Files folder, the new exam starts with that folder's class.
  const createExamIn = ([folder]: readonly string[] = []) => {
    const classId = folder === NO_FOLDER ? undefined : folder;
    // Where its paper can be written, a new exam is made in the exam builder: its first tab is this form.
    if (viewer.can('read:exam-papers')) {
      router.push(classId ? `/exams/new?class=${encodeURIComponent(classId)}` : '/exams/new');
      return;
    }
    openDialog({
      title: t('exams.dialogs.createTitle'),
      children: <ExamForm initialClass={classId} />,
      primaryButton: {
        form: 'exam-form',
        text: t('exams.dialogs.createButton'),
        loading: isCreating,
        // A new exam opens in the exam builder, where its paper is written.
        onClick: async (data) => {
          const response = await createExam(data);
          const id = response?.data?.id;
          if (id && viewer.can('read:exam-papers')) router.push(`/exams/${id}/paper`);
        },
      },
    });
  };

  // The add button too, once a folder is open: its class must still be the list's.
  const handleAddClick = () => createExamIn(mode === 'files' && examRows.some((exam) => exam.class?.id === path[0]) ? path : []);

  const handleView = (exam) => {
    openDialog({
      title: t('exams.dialogs.viewTitle'),
      children: <ExamCard data={exam} />,
      showButtons: false,
    });
  };

  const handleEdit = (exam) => {
    openDialog({
      title: `${t('exams.dialogs.editTitle')} - ${exam.title}`,
      children: <ExamForm exam={exam} />,
      primaryButton: {
        form: 'exam-form',
        text: t('exams.dialogs.updateButton'),
        loading: isUpdating,
        // A Planning row stands for each section's exam: the change goes to all of them.
        onClick: async (data) => {
          for (const member of exam.members ?? [exam]) await updateExam({ ...data, id: member.id });
        },
      },
    });
  };

  // A copy of the exam and of its paper's draft, opened in the builder to change its name or class.
  const yearScope = useAcademicYearScope();
  const handleDuplicate = async (exam: CopiedExam) => {
    try {
      const response = await createExam(examCopyInput(exam, t('exams.copyTitle', { title: examTitle(exam) })));
      const id = response?.data?.id as string | undefined;
      if (!id) return;
      const source = (exam.members ?? [exam])[0];
      if (viewer.can('read:exam-papers') && viewer.can('update:exam-papers')) {
        await withAcademicYear(yearScope.academicYear, async () => {
          const paper = (await examApi.getExamPaperApi(source.id))?.data?.draft;
          if (paper) await examApi.saveExamPaperApi({ id, paper, revision: { updatedAt: null } });
        });
      }
      toast.success(t('exams.duplicated'));
      if (viewer.can('read:exam-papers')) router.push(`/exams/${id}/paper`);
    } catch (error) {
      toast.error(error instanceof Error && error.message ? error.message : t('exams.duplicateFailed'));
    }
  };
  const duplicateAction = (exam: CopiedExam) => [permissionMenuItem(viewer, 'create:exams', {
    label: t('exams.duplicate'), icon: CopyPlus, onSelect: () => { void handleDuplicate(exam); },
  })];

  // A paper never written opens only for whoever may write it.
  const canOpenPaper = (exam: ExamRow) => paperAccess.canRead && ((exam.paperStatus ?? 'none') !== 'none' || paperAccess.canWrite);
  const openPaper = (exam: ExamRow) => router.push(`/exams/${exam.id}/paper`);
  const { exportActions, element: paperExport } = usePaperFileExport('exams');
  const openActions = (exam: ExamRow) => [...(canOpenPaper(exam) ? [{
    label: t((exam.paperStatus ?? 'none') === 'none' ? 'examPaper.prepare' : 'examPaper.open'), icon: FilePenLine, onSelect: () => openPaper(exam),
  }] : []),
  // A paper with something written in it is a file: it exports as one.
  ...(paperAccess.canRead && isExamFile(exam) ? exportActions(exam.id) : [])];
  const paperImport = usePaperImport();
  const importPlace = (folder: readonly string[]) => ({ owner: 'exams' as const, classId: folder[0] === NO_FOLDER ? undefined : folder[0] });
  // A teacher who plans in Planning adds there, not here.
  const folderMenu = (folder: readonly string[]) => (isFamily ? [] : [...paperImport.menuItem(importPlace(folder)), ...(plansInPlanning ? [{
    label: t('examPlanning.myLessons'), icon: BookOpenCheck, onSelect: () => router.push('/exam-planning'),
  }] : [permissionMenuItem(viewer, 'create:exams', {
    label: t('exams.newHere'), icon: Plus, onSelect: () => createExamIn(folder),
  })])]);

  const paperDelete = useExamPaperDelete();
  const confirmPaperDelete = (exam, warningText: string) => confirmDelete({
    title: t('exams.deletePaper.title'),
    warningText,
    cancelText: t('common.cancel'),
    itemName: [examTitle(exam), exam.class?.name].filter(Boolean).join(' · '),
    confirmText: t('common.delete'),
    loading: paperDelete.isPending,
    onConfirm: async () => {
      try {
        await paperDelete.mutateAsync(exam.id);
        toast.success(t('exams.success.paperDeleted'));
      } catch (error) {
        toast.error(error instanceof Error && error.message ? error.message : t('exams.deletePaper.failed'));
      }
    },
  });
  const handleDelete = async (exam) => {
    // In the folders a file is a paper: it can always leave them, whatever keeps its exam.
    const paperCanGo = mode === 'files' && canDeletePaper(exam, paperAccess);
    // Planning owns its exams: one deleted here would come back with the next
    // Planning save, so the entry is deleted there.
    if (exam.planningEntryId) {
      if (paperCanGo) void confirmPaperDelete(exam, t('exams.deletePaper.planned'));
      else openDialog({ title: t('common.delete'), children: <p className="text-sm">{t('exams.deleteInPlanning')}</p>, showButtons: false });
      return;
    }
    let hasMarks = false;
    await confirmDelete({
      title: t('common.delete'),
      warningText: t('common.deleteConfirm'),
      cancelText: t('common.cancel'),
      itemName: exam.title,
      confirmText: t('exams.dialogs.deleteButton'),
      loading: isDeleting,
      onConfirm: async () => {
        try {
          await deleteExam(exam.id);
        } catch (error) {
          // An exam with marks stays, with them; its paper can still go.
          if (!paperCanGo || !isConflictError(error)) throw error;
          hasMarks = true;
        }
      },
    });
    if (hasMarks) void confirmPaperDelete(exam, t('exams.deletePaper.marked'));
  };

  const total = examRows.length;
  const hasSelection = scope.hasSelection || people.hasSelection || Boolean(type || status || query);
  const countUnknown = isCountUnknown(error, exams, isExamsLoading);
  const typeFilter = typeFilters.find((filter) => filter.name === 'type');
  const statusFilter = typeFilters.find((filter) => filter.name === 'status');
  const phoneFilters: ExamPhoneFilter[] = [
    ...(rawFilters.filter((filter) => 'onChange' in filter) as ExamPhoneFilter[]),
    { name: 'type', placeholder: typeFilter?.placeholder ?? '', options: typeFilter?.options, value: phoneType, onChange: setPhoneType },
    { name: 'status', placeholder: statusFilter?.placeholder ?? '', options: statusFilter?.options, value: phoneStatus, onChange: setPhoneStatus },
  ];
  const createLabel = t('exams.dialogs.createButton');
  const phoneAction = isFamily ? undefined : plansInPlanning ? (
    <NButton size="icon" asChild autoLoading={false} className="size-10 shrink-0 p-0">
      <Link href="/exam-planning" aria-label={t('examPlanning.myLessons')} title={t('examPlanning.myLessons')}><BookOpenCheck className="size-5" aria-hidden /></Link>
    </NButton>
  ) : (
    <PermissionButton permission="create:exams" onClick={handleAddClick} aria-label={createLabel} title={createLabel} className="size-10 shrink-0 p-0">
      <Plus className="size-5" aria-hidden />
    </PermissionButton>
  );

  // The Files view shows the same states: NTable leaves them to it.
  const renderError = (currentError: unknown) => (
    isAuthorizationError(currentError)
      ? <NForbiddenState surface="panel" />
      : <NErrorState surface="panel" />
  );
  const renderEmpty = () => (
    <NEmptyState
      surface="panel"
      icon={FEATURE_ICONS.exams}
      title={hasSelection ? t('emptyStates.filtered.title') : t('emptyStates.exams.title')}
      description={hasSelection ? t('emptyStates.filtered.description') : isFamily ? t('emptyStates.familyDescription') : t('emptyStates.exams.description')}
      action={hasSelection || isFamily ? undefined : planExamButton ?? (
        <PermissionButton permission="create:exams" size="sm" onClick={handleAddClick}>
          <Plus className="h-4 w-4" />
          {t('exams.dialogs.createButton')}
        </PermissionButton>
      )}
    />
  );
  const renderFilteredEmpty = () => (
    <NEmptyState
      surface="panel"
      icon={FEATURE_ICONS.exams}
      title={t('emptyStates.filtered.title')}
      description={t('emptyStates.filtered.description')}
    />
  );

  // Every exam listed is only planned: they are read, and their papers begun, in the list.
  const renderNoFiles = () => (
    <NEmptyState
      surface="panel"
      icon={FEATURE_ICONS.exams}
      title={t('exams.noPapers.title')}
      description={t('exams.noPapers.description')}
      action={(
        <NButton type="button" size="sm" variant="outline" onClick={() => onModeChange(isPhone ? 'cards' : 'table')}>{t('exams.noPapers.showAll')}</NButton>
      )}
    />
  );
  const listed = mode === 'files' ? filteredExams.filter(files.include) : filteredExams;

  return (
    <div className='flex flex-col gap-2 w-full h-full min-h-0'>
      <NPageHeader
        icon={FEATURE_ICONS.exams}
        title={t('navigation.exams')}
        subtitle={countUnknown ? undefined : t('exams.subtitle.count', { count: total })}
        compactActions={isPhone ? (
          <div className="flex shrink-0 items-center">
            <ExamSearchButton search={search} onSearch={setSearch} />
            <HeaderActionsMenu contentClassName="md:hidden" hasOwnActions={false}><PageHeaderGlobalActions /></HeaderActionsMenu>
          </div>
        ) : undefined}
      >
        <NPageHeaderActions>
          <PageHeaderGlobalActions />
        </NPageHeaderActions>
      </NPageHeader>

      {isPhone && <ExamMobileControls filters={phoneFilters} count={countUnknown ? undefined : listed.length} action={<><FilesViewButton isFiles={mode === 'files'} onChange={onModeChange} />{phoneAction}</>} />}

      <ExamCardPaperContext.Provider value={paperAccess}>
      <NTable
        exportTitle={t('navigation.exams')}
        permissionResource="exams"
        responsiveSkeleton
        className={`min-h-0 flex-1 ${styles.table}`}
        data={filteredExams}
        columns={columns}
        filters={isPhone ? undefined : mode === 'files' ? fileFilters : rawFilters}
        showCheckbox={isPhone ? false : undefined}
        onCreate={isFamily ? undefined : handleAddClick}
        onView={handleView}
        onEdit={isFamily ? undefined : handleEdit}
        onDelete={isFamily ? undefined : handleDelete}
        rowOpenActions={openActions}
        rowActions={isFamily ? undefined : duplicateAction}
        loading={isExamsLoading}
        error={hasFailedToLoad(error, exams) ? error : null}
        renderError={renderError}
        renderCard={isPhone ? ExamMobileCard : ExamCard}
        renderCardSkeleton={ExamSkeleton}
        isFilteredEmpty={hasSelection && total > 0 && filteredExams.length === 0}
        addButtonText={t('exams.dialogs.createButton')}
        renderToolbar={planExamButton ? () => planExamButton : undefined}
        renderEmpty={renderEmpty}
        renderFilteredEmpty={renderFilteredEmpty}
        mode={mode}
        onModeChange={onModeChange}
        availableModes={EXAM_VIEWS}
        showPagination={mode !== 'files'}
        renderCustomMode={{ files: () => (
          <FileDropZone label={t('examPaper.folderImport.drop')} onFiles={paperImport.can('exams') ? (files) => paperImport.start(importPlace(path), files) : undefined}>
          <TableFilesView<ExamRow>
            rootLabel={t('navigation.exams')}
            {...files}
            path={path}
            onPathChange={setPath}
            onOpenFile={(exam) => (canOpenPaper(exam) ? openPaper(exam) : handleView(exam))}
            folderMenu={folderMenu}
            filterNames={{ cycleScope: t('classes.form.cycle'), teacherScope: t('exams.table.teacher'), status: t('exams.table.status') }}
            searching={Boolean(query)}
            renderError={renderError}
            renderEmpty={renderEmpty}
            renderFilteredEmpty={renderFilteredEmpty}
            renderNoFiles={renderNoFiles}
          />
          </FileDropZone>
        ) }}
        dynamicHeight={true}
      />
      </ExamCardPaperContext.Provider>
      {paperExport}
      {paperImport.element}
    </div>
  );
}

export default ExamsTable;
