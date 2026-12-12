"use client"

import { PermissionButton } from '@/components/PermissionButton';
import { FEATURE_ICONS } from '@/shared/featureIcons';
import { SchoolPageHeader as NPageHeader } from '@/components/SchoolPageHeader';
import { NPageHeaderActions, NErrorState, NForbiddenState, NEmptyState } from 'najm-kit';
import { useDialog } from '@/shared/useDialog';
import { SchoolTable as NTable } from '@/components/SchoolTable';
import { Plus } from 'lucide-react';
import React, { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import AssessmentForm from './AssessmentForm';
import AssessmentCard from './AssessmentCard';
import { AssessmentCardSkeleton } from '@/shared/CardSkeletons';
import { useAssessments } from '../hooks/useAssessments';
import { useTranslation } from 'najm-i18n/react';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { useAssessmentsTableColumns } from '../hooks/useAssessmentsTableColumns';
import { useAssessmentsTableFilters } from '../hooks/useAssessmentsTableFilters';
import { useClassSectionTableScope } from '@/features/Classes/hooks/useClassSectionTableScope';
import PageHeaderGlobalActions from '@/shared/PageHeaderGlobalActions';
import { hasFailedToLoad, isCountUnknown, isAuthorizationError } from '@/services/apiError';

function AssessmentsTable() {
  const { t } = useTranslation();
  // Parents and students read these records; they change none of them.
  const viewer = useViewerRole();
  const { isFamily } = viewer;
  const router = useRouter();
  // The exam builder opens from each assessment's paper column, with the exam papers' permissions.
  const canReadPaper = !isFamily && viewer.can('read:exam-papers');
  const columns = useAssessmentsTableColumns({ canRead: canReadPaper, canWrite: viewer.can('update:exam-papers') });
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
  const filteredAssessments = useMemo(() => (assessments || []).filter(scope.matches), [assessments, scope.matches]);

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

  return (
    <div className='flex flex-col gap-2 w-full h-full min-h-0'>
      <NPageHeader
        icon={FEATURE_ICONS.assessments}
        title={t('navigation.assessments')}
        subtitle={isCountUnknown(error, assessments, isAssessmentsLoading) ? undefined : t('assessments.subtitle.count', { count: total })}
      >
        <NPageHeaderActions>
          <PageHeaderGlobalActions />
        </NPageHeaderActions>
      </NPageHeader>

      <NTable
        exportTitle={t('navigation.assessments')}
        permissionResource="assessments"
        responsiveSkeleton
        className='min-h-0 flex-1'
        data={filteredAssessments}
        columns={columns}
        filters={rawFilters}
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
        renderCard={AssessmentCard}
        renderCardSkeleton={AssessmentCardSkeleton}
        addButtonText={t('assessments.dialogs.createButton')}
        renderEmpty={() => (
          <NEmptyState
            surface="panel"
            icon={FEATURE_ICONS.assessments}
            title={scope.hasSelection ? t('emptyStates.filtered.title') : t('emptyStates.assessments.title')}
            description={scope.hasSelection ? t('emptyStates.filtered.description') : isFamily ? t('emptyStates.familyDescription') : t('emptyStates.assessments.description')}
            action={scope.hasSelection || isFamily ? undefined : (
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
        defaultMode='table'
        dynamicHeight={true}
      />
    </div>
  );
}

export default AssessmentsTable;
