"use client"

import { PermissionButton } from '@/components/PermissionButton';
import { FEATURE_ICONS } from '@/shared/featureIcons';
import { SchoolPageHeader as NPageHeader } from '@/components/SchoolPageHeader';
import { NButton, NPageHeaderActions, NErrorState, NForbiddenState, NEmptyState, useMediaQuery } from 'najm-kit';
import { useDialog } from '@/shared/useDialog';
import { SchoolTable as NTable } from '@/components/SchoolTable';
import { FilePenLine, Plus } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import { FileDropZone } from '@/components/FileDropZone';
import { TableFilesView } from '@/components/TableFilesView';
import { usePaperImport } from '@/features/Exams/import/usePaperImport';
import { usePaperFileExport } from '@/features/Exams/paper/hooks/usePaperFileExport';
import { FilesViewButton } from '@/components/FilesViewButton';
import { useFolderPath } from '@/hooks/useFolderPath';
import { useRememberedTableMode } from '@/hooks/useRememberedTableMode';
import { NO_FOLDER } from '@/shared/folderTree';
import { permissionMenuItem } from '@/shared/actionPermissions';
import { useRouter } from 'next/navigation';
import AssessmentForm from './AssessmentForm';
import AssessmentCard from './AssessmentCard';
import { AssessmentCardPaperContext, AssessmentMobileCard } from './AssessmentMobileCard';
import { withPhoneSkeleton } from '@/features/Exams/components/ExamMobileCard';
import { ExamMobileControls, type ExamPhoneFilter } from '@/features/Exams/components/ExamMobileControls';
import styles from '@/features/Exams/components/ExamsMobile.module.css';
import { HeaderActionsMenu } from '@/components/HeaderActionsMenu';
import { HeaderSearchButton, normalizeSearch } from '@/components/HeaderSearchButton';
import { AssessmentCardSkeleton } from '@/shared/CardSkeletons';
import { useAssessments } from '../hooks/useAssessments';
import { useAssessmentFiles, type AssessmentRow } from '../hooks/useAssessmentFiles';
import { isExamFile } from '@/features/Exams/hooks/useExamFiles';
import { useTranslation } from 'najm-i18n/react';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { useAssessmentsTableColumns } from '../hooks/useAssessmentsTableColumns';
import { useAssessmentsTableFilters } from '../hooks/useAssessmentsTableFilters';
import { useClassSectionTableScope } from '@/features/Classes/hooks/useClassSectionTableScope';
import PageHeaderGlobalActions from '@/shared/PageHeaderGlobalActions';
import { hasFailedToLoad, isCountUnknown, isAuthorizationError } from '@/services/apiError';

const AssessmentSkeleton = withPhoneSkeleton(AssessmentCardSkeleton);
const ASSESSMENT_VIEWS = ['table', 'cards', 'files'] as const;

function AssessmentsTable() {
  const { t } = useTranslation();
  // Parents and students read these records; they change none of them.
  const viewer = useViewerRole();
  const { isFamily } = viewer;
  const router = useRouter();
  // The exam builder opens from each assessment's paper column: read with its own permission, written with the exam papers'.
  const canReadPaper = !isFamily && viewer.can('read:assessment-papers');
  const paperAccess = useMemo(() => ({ canRead: canReadPaper, canWrite: viewer.can('update:exam-papers') }), [canReadPaper, viewer]);
  const columns = useAssessmentsTableColumns(paperAccess);
  // A phone lists compact cards under one filter button, as the Exams list does; the search is in the top bar.
  const isPhone = useMediaQuery('(max-width: 767px)');
  // Every role starts on the folders, as in the Exams list. The view chosen since, table, cards or files,
  // and the open folder are found again on coming back from an assessment.
  const { mode: chosenMode, onModeChange } = useRememberedTableMode('assessments', 'files');
  const mode = isPhone && chosenMode !== 'files' ? 'cards' : chosenMode;
  const { path, setPath } = useFolderPath('assessments');
  const files = useAssessmentFiles(canReadPaper, isFamily);
  const [search, setSearch] = useState('');
  const [phoneType, setPhoneType] = useState('');
  const [phoneStatus, setPhoneStatus] = useState('');
  const scope = useClassSectionTableScope();
  const typeFilters = useAssessmentsTableFilters();
  const rawFilters = useMemo(() => [...scope.filters, ...typeFilters], [scope.filters, typeFilters]);
  // The Files view is browsed by folder: it leaves out the search and the type.
  const fileFilters = useMemo(() => rawFilters.filter(({ name }) => name !== 'title' && name !== 'type'), [rawFilters]);

  const {
    assessments,
    createAssessment,
    updateAssessment,
    deleteAssessment,
    error,
    isAssessmentsLoading,
    isUpdating,
    isCreating,
    isDeleting,
  } = useAssessments();
  // On a phone the type, status and search are filtered here: the table's own filters are not shown.
  const query = isPhone ? normalizeSearch(search.trim()) : '';
  const type = isPhone ? phoneType : '', status = isPhone ? phoneStatus : '';
  const filteredAssessments = useMemo(() => (assessments || []).filter((row) => scope.matches(row)
    && (!type || row.type === type) && (!status || row.status === status)
    && (!query || [row.title, row.subject?.name, row.class?.name, row.teacher?.name].some((value) => value && normalizeSearch(value).includes(query)))),
  [assessments, scope, type, status, query]);

  const { openDialog, confirmDelete } = useDialog();

  // From a Files folder, the new assessment starts with that folder's class.
  const createAssessmentIn = ([folder]: readonly string[] = []) => {
    const classId = folder === NO_FOLDER ? undefined : folder;
    // Where its paper can be written, a new assessment is made in the exam builder: its first tab is this form.
    if (canReadPaper) {
      router.push(classId ? `/assessments/new?class=${encodeURIComponent(classId)}` : '/assessments/new');
      return;
    }
    openDialog({
      title: t('assessments.dialogs.createTitle'),
      children: <AssessmentForm initialClass={classId} />,
      primaryButton: {
        form: 'assessment-form',
        text: t('assessments.dialogs.createButton'),
        loading: isCreating,
        onClick: async (data) => {
          await createAssessment(data);
        },
      },
    });
  };

  // The add button too, once a folder is open: its class must still be the list's.
  const handleAddClick = () => createAssessmentIn(
    mode === 'files' && (assessments || []).some((assessment) => assessment.class?.id === path[0]) ? path : []);

  const handleView = (assessment) => {
    openDialog({
      title: t('assessments.dialogs.viewTitle'),
      children: <AssessmentCard data={assessment} />,
      showButtons: false,
    });
  };

  const handleEdit = (assessment) => {
    openDialog({
      title: `${t('assessments.dialogs.editTitle')} - ${assessment.title}`,
      children: <AssessmentForm assessment={assessment} />,
      primaryButton: {
        form: 'assessment-form',
        text: t('assessments.dialogs.updateButton'),
        loading: isUpdating,
        onClick: async (data) => {
          await updateAssessment({ ...data, id: assessment.id });
        },
      },
    });
  };

  // A paper never written opens only for whoever may write it.
  const canOpenPaper = (assessment: AssessmentRow) => canReadPaper && ((assessment.paperStatus ?? 'none') !== 'none' || paperAccess.canWrite);
  const openPaper = (assessment: AssessmentRow) => router.push(`/assessments/${assessment.id}/paper`);
  const { exportActions, element: paperExport } = usePaperFileExport('assessments');
  const openActions = (assessment: AssessmentRow) => [...(canOpenPaper(assessment) ? [{
    label: t((assessment.paperStatus ?? 'none') === 'none' ? 'examPaper.prepare' : 'examPaper.open'), icon: FilePenLine, onSelect: () => openPaper(assessment),
  }] : []),
  // A paper with something written in it is a file: it exports as one.
  ...(paperAccess.canRead && isExamFile(assessment) ? exportActions(assessment.id) : [])];
  const paperImport = usePaperImport();
  const importPlace = (folder: readonly string[]) => ({ owner: 'assessments' as const, classId: folder[0] === NO_FOLDER ? undefined : folder[0] });
  const folderMenu = (folder: readonly string[]) => (isFamily ? [] : [permissionMenuItem(viewer, 'create:assessments', {
    label: t('assessments.newHere'), icon: Plus, onSelect: () => createAssessmentIn(folder),
  }), ...paperImport.menuItem(importPlace(folder))]);

  const handleDelete = (assessment) => {
    confirmDelete({
      title: t('common.delete'),
      warningText: t('common.deleteConfirm'),
      cancelText: t('common.cancel'),
      itemName: assessment.title,
      confirmText: t('assessments.dialogs.deleteButton'),
      loading: isDeleting,
      onConfirm: async () => {
        await deleteAssessment(assessment.id);
      },
    });
  };

  const total = assessments?.length ?? 0;
  const countUnknown = isCountUnknown(error, assessments, isAssessmentsLoading);
  const hasSelection = scope.hasSelection || Boolean(type || status || query);
  const typeFilter = typeFilters.find((filter) => filter.name === 'type');
  const statusFilter = typeFilters.find((filter) => filter.name === 'status');
  const phoneFilters: ExamPhoneFilter[] = [
    ...(scope.filters.filter((filter) => 'onChange' in filter) as ExamPhoneFilter[]),
    { name: 'type', placeholder: typeFilter?.placeholder ?? '', options: typeFilter?.options, value: phoneType, onChange: setPhoneType },
    { name: 'status', placeholder: statusFilter?.placeholder ?? '', options: statusFilter?.options, value: phoneStatus, onChange: setPhoneStatus },
  ];
  const createLabel = t('assessments.dialogs.createButton');
  const phoneAction = isFamily ? undefined : (
    <PermissionButton permission="create:assessments" onClick={handleAddClick} aria-label={createLabel} title={createLabel} className="size-10 shrink-0 p-0">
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
      icon={FEATURE_ICONS.assessments}
      title={hasSelection ? t('emptyStates.filtered.title') : t('emptyStates.assessments.title')}
      description={hasSelection ? t('emptyStates.filtered.description') : isFamily ? t('emptyStates.familyDescription') : t('emptyStates.assessments.description')}
      action={hasSelection || isFamily ? undefined : (
        <PermissionButton permission="create:assessments" size="sm" onClick={handleAddClick}>
          <Plus className="h-4 w-4" />
          {t('assessments.dialogs.createButton')}
        </PermissionButton>
      )}
    />
  );
  const renderFilteredEmpty = () => (
    <NEmptyState
      surface="panel"
      icon={FEATURE_ICONS.assessments}
      title={t('emptyStates.filtered.title')}
      description={t('emptyStates.filtered.description')}
    />
  );

  // No assessment listed has a paper yet: they are read, and their papers begun, in the list.
  const renderNoFiles = () => (
    <NEmptyState
      surface="panel"
      icon={FEATURE_ICONS.assessments}
      title={t('assessments.noPapers.title')}
      description={t('assessments.noPapers.description')}
      action={(
        <NButton type="button" size="sm" variant="outline" onClick={() => onModeChange(isPhone ? 'cards' : 'table')}>{t('assessments.noPapers.showAll')}</NButton>
      )}
    />
  );
  const listed = mode === 'files' ? filteredAssessments.filter(files.include) : filteredAssessments;

  return (
    <div className='flex flex-col gap-2 w-full h-full min-h-0'>
      <NPageHeader
        icon={FEATURE_ICONS.assessments}
        title={t('navigation.assessments')}
        subtitle={countUnknown ? undefined : t('assessments.subtitle.count', { count: total })}
        compactActions={isPhone ? (
          <div className="flex shrink-0 items-center">
            <HeaderSearchButton search={search} onSearch={setSearch} label={t('assessments.mobile.search')} placeholder={t('assessments.mobile.searchPlaceholder')} />
            <HeaderActionsMenu contentClassName="md:hidden" hasOwnActions={false}><PageHeaderGlobalActions /></HeaderActionsMenu>
          </div>
        ) : undefined}
      >
        <NPageHeaderActions>
          <PageHeaderGlobalActions />
        </NPageHeaderActions>
      </NPageHeader>

      {isPhone && <ExamMobileControls filters={phoneFilters} count={countUnknown ? undefined : listed.length} action={<><FilesViewButton isFiles={mode === 'files'} onChange={onModeChange} />{phoneAction}</>} />}

      <AssessmentCardPaperContext.Provider value={paperAccess}>
      <NTable
        exportTitle={t('navigation.assessments')}
        permissionResource="assessments"
        responsiveSkeleton
        className={`min-h-0 flex-1 ${styles.table}`}
        data={filteredAssessments}
        columns={columns}
        filters={isPhone ? undefined : mode === 'files' ? fileFilters : rawFilters}
        showCheckbox={isPhone ? false : undefined}
        onCreate={isFamily ? undefined : handleAddClick}
        onView={handleView}
        onEdit={isFamily ? undefined : handleEdit}
        onDelete={isFamily ? undefined : handleDelete}
        rowOpenActions={openActions}
        loading={isAssessmentsLoading}
        error={hasFailedToLoad(error, assessments) ? error : null}
        renderError={renderError}
        renderCard={isPhone ? AssessmentMobileCard : AssessmentCard}
        renderCardSkeleton={AssessmentSkeleton}
        isFilteredEmpty={hasSelection && total > 0 && filteredAssessments.length === 0}
        addButtonText={t('assessments.dialogs.createButton')}
        renderEmpty={renderEmpty}
        renderFilteredEmpty={renderFilteredEmpty}
        mode={mode}
        onModeChange={onModeChange}
        availableModes={ASSESSMENT_VIEWS}
        showPagination={mode !== 'files'}
        renderCustomMode={{ files: () => (
          <FileDropZone label={t('examPaper.folderImport.drop')} onFiles={paperImport.can('assessments') ? (files) => paperImport.start(importPlace(path), files) : undefined}>
          <TableFilesView<AssessmentRow>
            rootLabel={t('navigation.assessments')}
            {...files}
            path={path}
            onPathChange={setPath}
            onOpenFile={(assessment) => (canOpenPaper(assessment) ? openPaper(assessment) : handleView(assessment))}
            folderMenu={folderMenu}
            filterNames={{ status: t('assessments.table.status') }}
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
      </AssessmentCardPaperContext.Provider>
      {paperExport}
      {paperImport.element}
    </div>
  );
}

export default AssessmentsTable;
