"use client"

import { PermissionButton } from '@/components/PermissionButton';
import { FEATURE_ICONS } from '@/shared/featureIcons';
import { SchoolPageHeader as NPageHeader } from '@/components/SchoolPageHeader';
import { NPageHeaderActions, NErrorState, NForbiddenState, NEmptyState, useMediaQuery, type NTableProps } from 'najm-kit';
import { useDialog } from '@/shared/useDialog';
import { SchoolTable as NTable } from '@/components/SchoolTable';
import { Plus } from 'lucide-react';
import React, { useMemo, useState } from 'react';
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
import { useTranslation } from 'najm-i18n/react';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { useAssessmentsTableColumns } from '../hooks/useAssessmentsTableColumns';
import { useAssessmentsTableFilters } from '../hooks/useAssessmentsTableFilters';
import { useClassSectionTableScope } from '@/features/Classes/hooks/useClassSectionTableScope';
import PageHeaderGlobalActions from '@/shared/PageHeaderGlobalActions';
import { hasFailedToLoad, isCountUnknown, isAuthorizationError } from '@/services/apiError';

const AssessmentSkeleton = withPhoneSkeleton(AssessmentCardSkeleton);

function AssessmentsTable() {
  const { t } = useTranslation();
  // Parents and students read these records; they change none of them.
  const viewer = useViewerRole();
  const { isFamily } = viewer;
  const router = useRouter();
  // The exam builder opens from each assessment's paper column, with the exam papers' permissions.
  const canReadPaper = !isFamily && viewer.can('read:exam-papers');
  const paperAccess = useMemo(() => ({ canRead: canReadPaper, canWrite: viewer.can('update:exam-papers') }), [canReadPaper, viewer]);
  const columns = useAssessmentsTableColumns(paperAccess);
  // A phone lists compact cards under one filter button, as the Exams list does; the search is in the top bar.
  const isPhone = useMediaQuery('(max-width: 767px)');
  const [desktopMode, setDesktopMode] = useState<NonNullable<NTableProps['mode']>>('table');
  const [search, setSearch] = useState('');
  const [phoneType, setPhoneType] = useState('');
  const [phoneStatus, setPhoneStatus] = useState('');
  const scope = useClassSectionTableScope();
  const typeFilters = useAssessmentsTableFilters();
  const rawFilters = useMemo(() => [...scope.filters, ...typeFilters], [scope.filters, typeFilters]);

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

  const handleAddClick = () => {
    // Where its paper can be written, a new assessment is made in the exam builder: its first tab is this form.
    if (canReadPaper) {
      router.push('/assessments/new');
      return;
    }
    openDialog({
      title: t('assessments.dialogs.createTitle'),
      children: <AssessmentForm />,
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

      {isPhone && <ExamMobileControls filters={phoneFilters} count={countUnknown ? undefined : filteredAssessments.length} action={phoneAction} />}

      <AssessmentCardPaperContext.Provider value={paperAccess}>
      <NTable
        exportTitle={t('navigation.assessments')}
        permissionResource="assessments"
        responsiveSkeleton
        className={`min-h-0 flex-1 ${styles.table}`}
        data={filteredAssessments}
        columns={columns}
        filters={isPhone ? undefined : rawFilters}
        showCheckbox={isPhone ? false : undefined}
        onCreate={isFamily ? undefined : handleAddClick}
        onView={handleView}
        onEdit={isFamily ? undefined : handleEdit}
        onDelete={isFamily ? undefined : handleDelete}
        loading={isAssessmentsLoading}
        error={hasFailedToLoad(error, assessments) ? error : null}
        renderError={(currentError) => (
          isAuthorizationError(currentError)
            ? <NForbiddenState surface="panel" />
            : <NErrorState surface="panel" />
        )}
        renderCard={isPhone ? AssessmentMobileCard : AssessmentCard}
        renderCardSkeleton={AssessmentSkeleton}
        isFilteredEmpty={hasSelection && total > 0 && filteredAssessments.length === 0}
        addButtonText={t('assessments.dialogs.createButton')}
        renderEmpty={() => (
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
        )}
        renderFilteredEmpty={() => (
          <NEmptyState
            surface="panel"
            icon={FEATURE_ICONS.assessments}
            title={t('emptyStates.filtered.title')}
            description={t('emptyStates.filtered.description')}
          />
        )}
        mode={isPhone ? 'cards' : desktopMode}
        onModeChange={setDesktopMode}
        dynamicHeight={true}
      />
      </AssessmentCardPaperContext.Provider>
    </div>
  );
}

export default AssessmentsTable;
