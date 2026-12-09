"use client";

import { FEATURE_ICONS } from '@/shared/featureIcons';
import React, { useMemo } from 'react';
import { Banknote, Briefcase, BriefcaseBusiness, Calendar, Eye, Hash, IdCard, MapPinned, Pencil, Phone, Trash2, UserRound, Wallet, Plus } from 'lucide-react';
import { SchoolPageHeader as NPageHeader } from '@/components/SchoolPageHeader';
import { Badge, NAvatar, NFullscreenToggle, NPageHeaderActions, NStatCard, NErrorState, NForbiddenState, NEmptyState, NButton, NStatCardSkeleton } from 'najm-kit';
import { useDialog } from '@/shared/useDialog';
import { SchoolTable as NTable } from '@/components/SchoolTable';
import { TablePrintButton } from '@/components/TablePrintButton';
import { useTranslation } from 'najm-i18n/react';
import { toast } from 'sonner';
import { useStaff } from '../hooks/useStaff';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { useResetLogin } from '@/features/Users/hooks/useResetLogin';
import { useStaffRoles } from '../hooks/useStaffRoles';
import { hasFailedToLoad, isCountUnknown, isAuthorizationError } from '@/services/apiError';
import StaffForm from './StaffForm';
import StaffCard from './StaffCard';
import { StaffCardSkeleton } from '@/shared/PersonCardSkeleton';
import ManageScopesDialog from './ManageScopesDialog';
import ManageRolesDialog from './ManageRolesDialog';
import { formatAssignments } from '../utils/staffAssignments';
import { useCoversWholeSchool } from '../hooks/useCoversWholeSchool';
import { WholeSchoolTag } from './WholeSchoolTag';
import { getStaffAvatar } from '../utils/staffAvatar';
import { useSchoolFormat } from '@/hooks/useSchoolFormat';
import { useRememberedTableMode } from '@/hooks/useRememberedTableMode';
import { avatarVersion } from '@/lib/avatarVersion';
import { exportLabel } from '@/shared/tableExport';

const calculateStaffPay = (row) => {
  if (row?.compensationMode === 'hourly') {
    return Number(row?.hourlyRate || 0) * Number(row?.workloadHours || 0);
  }
  return Number(row?.salary || 0);
};

const resolveRoleLabel = (row, language, t) => {
  if (!row?.role) return '—';
  if (row.role === 'monitor') return t('staff.roles.monitor');
  const localized = row?.roleLabels?.[language];
  if (localized) return localized;
  if (row?.roleLabel) return row.roleLabel;
  const key = `staff.roles.${row.role}`;
  return t(key) === key ? row.role : t(key);
};

// Teacher keeps its own academic workflow; every other staff role is managed here.
const STAFF_LIST_EXCLUDED_ROLES = new Set(['teacher']);

const StaffTable = () => {
  const { t, language } = useTranslation();
  const coversWholeSchool = useCoversWholeSchool();
  const { can, role } = useViewerRole();
  const canCreate = can('create:staff');
  const canUpdate = can('update:staff');
  const canDelete = can('delete:staff');
  // Zones are written by the staff permissions; job titles stay with the admin,
  // as `@isAdmin()` on StaffRoleController decides.
  const canManageZones = canCreate || canUpdate || canDelete;
  const canManageJobTitles = role?.toLowerCase() === 'admin';
  const { resetItems } = useResetLogin();
  const { majorMoney } = useSchoolFormat();
  const {
    staff,
    createStaff,
    updateStaff,
    deleteStaff,
    bulkDeleteStaff,
    isStaffLoading,
    isError,
    error,
    isDeleting,
    isBulkDeleting,
  } = useStaff();
  const { activeStaffRoles } = useStaffRoles({ activeOnly: true });
  const { openDialog, confirmDelete } = useDialog();
  const tableMode = useRememberedTableMode('staff');
  const rows = useMemo(() => Array.isArray(staff) ? staff : [], [staff]);

  const totalPayroll = rows.reduce((sum, row) => sum + calculateStaffPay(row), 0);
  const activeCount = rows.filter((row) => row?.status === 'active').length;
  const uniqueRoles = new Set(rows.map((row) => row?.role).filter(Boolean));

  // Creating the profile prepares access; sending its invitation is separate.
  const createPendingStaff = async (data) => {
    const response = await createStaff(data);
    if (response?.data?.invitationPending) toast.info(t('staff.invitation.pending'));
    return response;
  };

  // A new job title can give a staff member with no login a pending one.
  const saveStaff = async (data) => {
    const response = await updateStaff(data);
    if (response?.data?.invitationPending) toast.info(t('staff.invitation.pendingAfterRoleChange'));
    return response;
  };

  const handleAdd = () => {
    openDialog({
      title: t('staff.dialogs.createTitle'),
      children: <StaffForm onSubmitStaff={createPendingStaff} />,
      width: '4xl',
      height: 'xxl',
      showButtons: false,
    });
  };

  const handleEdit = (staffMember) => {
    openDialog({
      title: `${t('staff.dialogs.editTitle')} - ${staffMember.name}`,
      children: <StaffForm staff={staffMember} onSubmitStaff={saveStaff} />,
      width: '4xl',
      height: 'xxl',
      showButtons: false,
    });
  };

  const handleManageZones = () => {
    openDialog({
      title: t('staffScopes.dialogs.manageTitle'),
      children: <ManageScopesDialog />,
      width: 'lg',
      showButtons: false,
    });
  };

  const handleManageJobTitles = () => {
    openDialog({
      title: t('staffRoles.dialogs.manageTitle'),
      children: <ManageRolesDialog />,
      width: 'lg',
      showButtons: false,
    });
  };

  const handleView = (staffMember) => {
    openDialog({
      title: t('staff.dialogs.viewTitle'),
      children: <StaffCard data={staffMember} details />,
      showButtons: false,
    });
  };

  const handleDelete = (staffMember) => {
    confirmDelete({
      title: t('common.delete'),
      warningText: t('common.deleteConfirm'),
      cancelText: t('common.cancel'),
      itemName: staffMember.name,
      confirmText: t('staff.dialogs.deleteButton'),
      loading: isDeleting,
      onConfirm: async () => { await deleteStaff(staffMember.id); },
    });
  };

  // NTable's built-in View/Edit/Delete exist only while no `menu.row` is
  // supplied, so they are restated when the access reset joins them.
  const rowMenu = (staffMember) => [
    { label: t('common.view'), icon: Eye, onSelect: () => handleView(staffMember) },
    { label: t('common.edit'), permission: 'update:staff', icon: Pencil, onSelect: () => handleEdit(staffMember) },
    ...resetItems(staffMember.userId, { invitationApproval: staffMember.loginStatus === 'pending', name: staffMember.name }),
    { label: t('common.delete'), permission: 'delete:staff', icon: Trash2, danger: true, separatorBefore: true, onSelect: () => handleDelete(staffMember) },
  ];

  const handleBulkDelete = (ids) => {
    confirmDelete({
      title: t('common.delete'),
      warningText: t('common.deleteConfirm'),
      cancelText: t('common.cancel'),
      itemName: t('staff.dialogs.bulkDeleteItemName', { count: ids.length }),
      confirmText: t('staff.dialogs.deleteButton'),
      loading: isBulkDeleting,
      onConfirm: async () => { await bulkDeleteStaff(ids); },
    });
  };

  const columns = useMemo(() => [
    {
      accessorKey: 'employeeCode',
      header: t('staff.table.employeeCode'),
      enableSorting: true,
      cell: ({ getValue }) => (
        <div className="flex items-center gap-1 font-mono text-slate-600">
          <Hash className="h-3 w-3" />
          {getValue() || '-'}
        </div>
      ),
    },
    {
      accessorKey: 'name',
      header: t('staff.table.name'),
      enableSorting: true,
      cell: ({ row }) => {
        const staffMember = row.original;
        return (
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <NAvatar
              src={staffMember?.image}
              fallbackSrc={getStaffAvatar(staffMember?.role, staffMember?.gender)}
              title={staffMember?.name || '-'}
              size="sm"
              version={avatarVersion(staffMember?.image, staffMember?.updatedAt)}
            />
            {staffMember.loginStatus === 'pending' && <Badge variant="secondary" className="bg-amber-100 font-medium text-amber-900 ring-1 ring-inset ring-amber-300 dark:bg-amber-950 dark:text-amber-200 dark:ring-amber-700">{t('staff.invitation.accessPending')}</Badge>}
          </div>
        );
      },
    },
    {
      accessorKey: 'roleCategory',
      header: t('staffRoles.table.category'),
      enableSorting: false,
      enableHiding: true,
      enableColumnFilter: true,
      cell: ({ getValue }) => getValue() || '-',
    },
    {
      accessorKey: 'role',
      header: t('staff.table.role'),
      enableSorting: true,
      cell: ({ row }) => (
        <Badge className="gap-1 border-transparent bg-indigo-600 text-white shadow-sm">
          <Briefcase className="h-3 w-3" />
          {resolveRoleLabel(row.original, language, t)}
        </Badge>
      ),
    },
    {
      accessorKey: 'cin',
      header: t('staff.table.cin'),
      enableSorting: true,
      cell: ({ getValue }) => (
        <div className="flex items-center gap-1 text-slate-600">
          <IdCard className="h-3 w-3" />
          {getValue() || <span className="text-slate-400">-</span>}
        </div>
      ),
    },
    {
      accessorKey: 'phone',
      header: t('staff.table.phone'),
      cell: ({ getValue }) => (
        <div className="flex items-center gap-1 text-slate-600">
          <Phone className="h-3 w-3" />
          {getValue() || <span className="text-slate-400">-</span>}
        </div>
      ),
    },
    {
      accessorKey: 'salary',
      header: t('staff.table.salary'),
      enableSorting: true,
      cell: ({ getValue }) => (
        <span className="font-semibold text-slate-800">{majorMoney(getValue() as number)}</span>
      ),
    },
    {
      accessorKey: 'compensationMode',
      meta: { exportValue: exportLabel(code => t(`staff.compensationModes.${code}`)) },
      header: t('staff.table.compensationMode'),
      enableSorting: true,
      cell: ({ getValue }) => t(`staff.compensationModes.${getValue() || 'monthly'}`),
    },
    {
      accessorKey: 'assignments',
      header: t('staff.table.assignments'),
      enableSorting: false,
      enableHiding: true,
      cell: ({ row }) => (
        <div className="flex max-w-56 items-center gap-1 truncate text-slate-600">
          <MapPinned className="h-3 w-3 shrink-0" />
          {coversWholeSchool(row.original) ? <WholeSchoolTag /> : <span className="truncate">{formatAssignments(row.original, language)}</span>}
        </div>
      ),
    },
    {
      accessorKey: 'licenseExpiry',
      header: t('drivers.form.licenseExpiry'),
      enableSorting: true,
      enableHiding: true,
      cell: ({ row, getValue }) => {
        if (row.original?.role !== 'driver') return <span className="text-slate-400">-</span>;
        return (
          <div className="flex items-center gap-1 text-slate-600">
            <Calendar className="h-3 w-3" />
            {getValue() || <span className="text-slate-400">-</span>}
          </div>
        );
      },
    },
    {
      accessorKey: 'status',
      meta: { exportValue: exportLabel(code => t(`staff.status.${code}`)) },
      header: t('staff.table.status'),
      enableSorting: true,
      cell: ({ getValue }) => {
        const status = getValue() as string;
        const tone = status === 'active' ? 'bg-emerald-600' : status === 'onLeave' ? 'bg-amber-500' : status === 'suspended' ? 'bg-rose-600' : 'bg-slate-600';
        return <Badge className={`border-transparent text-white shadow-sm ${tone}`}>{status ? t(`staff.status.${status}`) : t('common.notSpecified')}</Badge>;
      },
    },
  ], [t, language, majorMoney, coversWholeSchool]);

  const roleOptions = useMemo(() => {
    return (activeStaffRoles || [])
      .filter((role) => !STAFF_LIST_EXCLUDED_ROLES.has(role.code))
      .map((role) => ({
        value: role.code,
        label: role?.labels?.[language] || role.label || role.code,
      }));
  }, [activeStaffRoles, language]);

  const categoryOptions = useMemo(() => {
    const set = new Set();
    (activeStaffRoles || []).forEach((role) => { if (role.category) set.add(role.category); });
    return Array.from(set).map((cat) => ({ value: cat, label: t(`staffRoles.categories.${cat}`) || cat }));
  }, [activeStaffRoles, t]);

  const filters = useMemo(() => [
    {
      name: 'name',
      type: 'text',
      placeholder: t('staff.filters.search'),
      className: 'w-full lg:w-64',
    },
    {
      name: 'role',
      type: 'select',
      showIcon: false,
      placeholder: t('staff.filters.filterByRole'),
      className: 'w-full lg:w-48',
      options: roleOptions,
    },
    {
      name: 'roleCategory',
      type: 'select',
      showIcon: false,
      placeholder: t('staff.filters.filterByCategory'),
      className: 'w-full lg:w-48',
      options: categoryOptions,
    },
  ], [t, roleOptions, categoryOptions]);

  return (
    <div data-list-loading={isStaffLoading || undefined} className="flex flex-col gap-2 w-full h-full">
      <NPageHeader
        mobileBack
        icon={FEATURE_ICONS.staff}
        title={t('navigation.staff')}
        subtitle={isCountUnknown(isError ? error : null, rows, isStaffLoading) ? undefined : t('staff.subtitle.count', { count: rows.length })}
      >
        <NPageHeaderActions>
          {/* Icon only at phone width, where the label left no room for the title. */}
          {canManageZones && (
            <NButton
              variant="outline"
              onClick={handleManageZones}
              aria-label={t('staff.actions.manageZones')}
              title={t('staff.actions.manageZones')}
            >
              <MapPinned className="h-4 w-4 sm:me-2" aria-hidden />
              <span className="max-sm:hidden">{t('staff.actions.manageZones')}</span>
            </NButton>
          )}
          {canManageJobTitles && (
            <NButton
              variant="outline"
              onClick={handleManageJobTitles}
              aria-label={t('staff.actions.manageJobTitles')}
              title={t('staff.actions.manageJobTitles')}
            >
              <BriefcaseBusiness className="h-4 w-4 sm:me-2" aria-hidden />
              <span className="max-sm:hidden">{t('staff.actions.manageJobTitles')}</span>
            </NButton>
          )}
          <NFullscreenToggle label={t('common.toggleFullscreen')} />
        </NPageHeaderActions>
      </NPageHeader>

      {/* Figures from a list that failed or was refused are unknown, not zero;
          the table below shows why. */}
      {isStaffLoading ? (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => <NStatCardSkeleton key={index} />)}
        </div>
      ) : hasFailedToLoad(isError ? error : null, rows) ? null : (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <NStatCard
            icon={UserRound}
            label={t('staff.stats.total')}
            value={rows.length}
          />
          <NStatCard
            icon={Banknote}
            label={t('staff.stats.payroll')}
            value={majorMoney(totalPayroll)}
          />
          <NStatCard
            icon={Briefcase}
            label={t('staff.stats.activeRoles')}
            value={activeCount}
          />
          <NStatCard
            icon={Wallet}
            label={t('staff.stats.uniqueRoles')}
            value={uniqueRoles.size}
          />
        </div>
      )}

      <NTable
        exportTitle={t('navigation.staff')}
        permissionResource="staff"
        dataActions
        toolbarActionDisplay="settings"
        headerSlot={<TablePrintButton loading={isStaffLoading} />}
        data={rows}
        columns={columns}
        filters={filters}
        onCreate={handleAdd}
        onView={handleView}
        onEdit={handleEdit}
        onDelete={handleDelete}
        onBulkDelete={handleBulkDelete}
        menu={{ row: rowMenu }}
        loading={isStaffLoading}
        error={hasFailedToLoad(isError ? error : null, rows) ? isError ? error : null : null}
        renderError={(currentError) => (
          isAuthorizationError(currentError)
            ? <NForbiddenState surface="panel" />
            : <NErrorState surface="panel" />
        )}
        showViewToggle={true}
        renderCard={StaffCard}
        renderCardSkeleton={StaffCardSkeleton}
        addButtonText={t('staff.dialogs.createButton')}
        renderEmpty={() => (
          <NEmptyState
            surface="panel"
            icon={FEATURE_ICONS.staff}
            title={t('emptyStates.staff.title')}
            description={t('emptyStates.staff.description')}
            action={canCreate ? (
              <NButton size="sm" onClick={handleAdd}>
                <Plus className="h-4 w-4" />
                {t('staff.dialogs.createButton')}
              </NButton>
            ) : undefined}
          />
        )}
        renderFilteredEmpty={() => (
          <NEmptyState
            surface="panel"
            icon={FEATURE_ICONS.staff}
            title={t('emptyStates.filtered.title')}
            description={t('emptyStates.filtered.description')}
          />
        )}
        {...tableMode}
        showColumnVisibility={true}
        loadingText={t('staff.loading')}
        noDataText={t('staff.noData')}
      />
    </div>
  );
};

export default StaffTable;
