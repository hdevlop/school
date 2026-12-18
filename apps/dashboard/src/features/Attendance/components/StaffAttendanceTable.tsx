'use client';

import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { FEATURE_ICONS } from '@/shared/featureIcons';
import { SchoolPageHeader as NPageHeader } from '@/components/SchoolPageHeader';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, NButton, NPageHeaderActions, NErrorState, NForbiddenState, NEmptyState } from 'najm-kit';
import { Clock4, Fingerprint, Settings } from 'lucide-react';
import { useDialog } from '@/shared/useDialog';
import { SchoolTable as NTable } from '@/components/SchoolTable';

import { useCallback, useMemo, useState } from 'react';
import RosterHeader from './RosterHeader';
import { HeaderActionsMenu } from '@/components/HeaderActionsMenu';
import RosterMobileSubmit from './RosterMobileSubmit';
import RosterPrintMenu from './RosterPrintMenu';
import { useRosterPrint } from '../hooks/useRosterPrint';
import type { RosterPrintChoice } from '../config/rosterPrint';
import RosterFilters from './RosterFilters';
import { StaffRosterCardSkeleton, ROSTER_LOADING_TABLE_HEADER } from './RosterLoading';
import { filterRoster } from '../config/filterRoster';
import RosterCard from './RosterCard';
import { useStaffAttendance } from '../hooks/useAttendance';
import { useAttendanceRoster } from '../hooks/useAttendanceRoster';
import { useStaffRosterColumns } from '../hooks/useAttendanceTableColumns';
import { useStaffRosterFilters } from '../hooks/useAttendanceTableFilters';
import { useStaff } from '@/features/Staff/hooks/useStaff';
import { useStaffRoles } from '@/features/Staff/hooks/useStaffRoles';
import { useTranslation } from 'najm-i18n/react';
import { hasFailedToLoad, isCountUnknown, isAuthorizationError } from '@/services/apiError';
import { getStaffAvatar } from '@/features/Staff/utils/staffAvatar';
import { useViewingYearDate } from '@/features/AcademicYears/hooks/useViewingAcademicYear';
import { useSchoolToday } from '@/hooks/useSchoolFormat';
import StaffAttendanceDetails from './StaffAttendanceDetails';
import AttendanceDevicePanel from './AttendanceDevicePanel';
import StaffHoursPanel from './StaffHoursPanel';
import StaffNotesButton from './StaffNotesButton';
import { STAFF_ROSTER_STATUSES, isAbsence } from '../config/rosterMarks';
import { useStaffDayHours, useStaffHours } from '../hooks/useStaffHours';
import { filterStaffByKind, orderStaffRoster, type StaffKind } from '../config/staffRosterOrder';
import styles from './StudentAttendanceTable.module.css';

function StaffAttendanceTable() {
  const { t, language } = useTranslation();
  const { can, role } = useViewerRole();
  // The time clock and the working hours are set up by the admin alone.
  const isAdmin = role === 'admin';
  const canEdit = can('update:staff-attendance');
  // The supervisor writes a justification on a mark, nothing else.
  const notesOnly = !canEdit && can('note:staff-attendance');
  const { openDialog } = useDialog();
  const openDevices = () => openDialog({
    title: t('attendanceDevices.title'),
    children: <AttendanceDevicePanel canEdit={canEdit} />,
    width: '4xl',
    showButtons: false,
  });
  const openHours = () => openDialog({
    title: t('attendanceDevices.hours.title'),
    children: <StaffHoursPanel canEdit={canEdit} />,
    width: '4xl',
    showButtons: false,
  });
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [kind, setKind] = useState<StaffKind>('');
  const [cycleId, setCycleId] = useState('');
  // The school's cycles, in its own order: they sort the register (collège last) and filter it.
  const { hours: staffHours } = useStaffHours();
  const cycles = useMemo(() => (staffHours?.cycles ?? []).filter((cycle) => cycle.active), [staffHours]);
  const cycleOrder = useMemo(() => cycles.map((cycle) => cycle.id), [cycles]);
  const [selectedDate, setSelectedDate] = useViewingYearDate(useSchoolToday());
  const { staff, error: staffError, isStaffLoading } = useStaff({ attendanceRoster: true, attendanceDate: selectedDate });
  const { activeStaffRoles, isStaffRolesLoading } = useStaffRoles({ activeOnly: true });
  const { attendance, submitRoster, isSubmittingRoster, isAttendanceLoading, error: attendanceError } = useStaffAttendance({ date: selectedDate });
  const staffRows = staff || [];

  const roster = useAttendanceRoster({
    kind: 'staff',
    roster: staffRows,
    existingAttendance: attendance || [],
    onSubmitBatch: submitRoster,
    selectedDate,
    onDateChange: setSelectedDate,
  });

  const isRosterLoading = isStaffLoading || isAttendanceLoading || isStaffRolesLoading;
  const canMark = canEdit && !isSubmittingRoster && !isRosterLoading && !attendanceError && !staffError;
  const canSubmit = canMark && staffRows.length > 0;
  const { getDetails, getStatus, setDetails, getSaved } = roster;
  const setMark = roster.setStatus;
  const renderDetails = useCallback((person: any) => (notesOnly
    ? <StaffNotesButton name={person.name} mark={getSaved(person.id)} />
    : (
      <StaffAttendanceDetails name={person.name} details={getDetails(person.id)} noteOnly
        absence={isAbsence(getStatus(person.id))} justified={getStatus(person.id) === 'excused'}
        onJustify={(justified) => setMark(person.id, justified ? 'excused' : 'absent')}
        disabled={!canMark || getStatus(person.id) === 'unmarked'}
        onChange={(details) => setDetails(person.id, details)} />
    )), [notesOnly, canMark, getDetails, getSaved, getStatus, setDetails, setMark]);
  // The arrival time has its own column, so a scan's time shows whoever looks.
  const getArrivalTime = useCallback((id: string) => getDetails(id).arrivalTime, [getDetails]);
  const getDepartureTime = useCallback((id: string) => getDetails(id).departureTime, [getDetails]);
  // A time typed in the row waits, like a mark, for "Save attendance".
  const onTimeChange = useCallback((id: string, field: 'arrivalTime' | 'departureTime', value: string) => {
    setDetails(id, { ...getDetails(id), [field]: value });
  }, [getDetails, setDetails]);
  // When the hours expect each person that day: their level's, their own arrangement, or the school's.
  const expectedHours = useStaffDayHours(selectedDate);
  const getExpected = useCallback((id: string) => expectedHours.get(id), [expectedHours]);
  const columns = useStaffRosterColumns({
    readOnly: !canMark, getStatus: roster.getStatus, setStatus: roster.setStatus, renderDetails, getArrivalTime, getDepartureTime, getExpected,
    onTimeChange: canMark ? onTimeChange : undefined,
  });

  // The staff register is the same nine-column table as the student one and was
  // squeezed the same way below the card breakpoint.
  const renderRosterCard = useCallback(
    (props: any) => (
      <RosterCard
        {...props}
        classNames={{ ...props.classNames, name: 'text-xs', root: 'p-2 md:px-4 md:py-3' }}
        readOnly={!canMark}
        getStatus={roster.getStatus}
        setStatus={roster.setStatus}
        statuses={STAFF_ROSTER_STATUSES}
        detail={[
          activeStaffRoles.find((item) => item.code === props.data?.role)?.label || t(`staff.roles.${props.data?.role}`),
          props.data?.id && !isAbsence(getStatus(props.data.id)) && getDetails(props.data.id).arrivalTime && `${t('attendance.roster.arrivedAt')} ${getDetails(props.data.id).arrivalTime}`,
          props.data?.id && !isAbsence(getStatus(props.data.id)) && getDetails(props.data.id).departureTime && `${t('attendance.roster.leftAt')} ${getDetails(props.data.id).departureTime}`,
        ].filter(Boolean).join(' · ')}
        avatarSrc={props.data?.image || getStaffAvatar(props.data?.role, props.data?.gender)}
        actions={notesOnly
          ? <StaffNotesButton iconOnly name={props.data?.name} mark={getSaved(props.data.id)} />
          : (
            <StaffAttendanceDetails iconOnly name={props.data?.name} details={getDetails(props.data.id)}
              noteOnly={isAbsence(getStatus(props.data.id))}
              absence={isAbsence(getStatus(props.data.id))} justified={getStatus(props.data.id) === 'excused'}
              onJustify={(justified) => setMark(props.data.id, justified ? 'excused' : 'absent')}
              disabled={!canMark || getStatus(props.data.id) === 'unmarked'}
              onChange={(details) => setDetails(props.data.id, details)} />
          )}
      />
    ),
    [t, notesOnly, canMark, roster.getStatus, roster.setStatus, activeStaffRoles, getDetails, getSaved, getStatus, setDetails, setMark],
  );
  const rawFilters = useStaffRosterFilters(
    { value: roster.selectedDate, onChange: roster.goToDate },
    activeStaffRoles,
  );
  const levelFilters = [
    {
      name: 'kind',
      type: 'select',
      showIcon: false,
      label: t('attendance.roster.staffKind'),
      placeholder: t('attendance.roster.allStaffKinds'),
      value: kind,
      onChange: (value: string) => setKind((value || '') as StaffKind),
      options: [
        { value: '', label: t('attendance.roster.allStaffKinds') },
        { value: 'teachers', label: t('attendance.roster.teachersOnly') },
        { value: 'staff', label: t('attendance.roster.otherStaff') },
      ],
    },
    ...(cycles.length ? [{
      name: 'cycle',
      type: 'select',
      showIcon: false,
      label: t('attendance.roster.level'),
      placeholder: t('attendance.roster.allLevels'),
      value: cycleId,
      onChange: (value: string) => setCycleId(value || ''),
      options: [
        { value: '', label: t('attendance.roster.allLevels') },
        ...cycles.map((cycle) => ({ value: cycle.id, label: cycle.labels?.[language] || cycle.name })),
      ],
    }] : []),
  ];
  const filters = [...rawFilters.filter((filter) => filter.name !== 'role').map((filter) => {
    const binding = filter.name === 'name'
      ? { label: t('attendance.roster.search'), value: search, onChange: setSearch }
      : filter.name === 'status'
        ? { label: t('attendance.roster.status'), value: status, onChange: setStatus }
        : { label: t('attendance.roster.date'), value: roster.selectedDate, onChange: roster.goToDate };
    return {
      ...filter,
      ...binding,
      className: undefined,
      ...(filter.name === 'status'
        ? {
            placeholder: t('common.allStatuses'),
            options: [{ value: '', label: t('common.allStatuses') }, ...(filter.options ?? [])],
          }
        : {}),
    };
  }), ...levelFilters];
  // Staff who do not teach first, then teachers by cycle, collège last.
  const orderedStaff = useMemo(() => orderStaffRoster(staff || [], cycleOrder), [staff, cycleOrder]);
  const visibleStaff = useMemo(
    () => filterRoster(filterStaffByKind(orderedStaff, { kind, cycleId }), { search, status }, roster.getStatus),
    [orderedStaff, kind, cycleId, search, status, roster.getStatus],
  );
  const total = staffRows.length;
  // The print menu picks the marks, so it prints every staff member whatever
  // the search and status filters show.
  const print = useRosterPrint();
  const genderLabel = (gender?: string | null) => gender === 'M' ? t('common.male') : gender === 'F' ? t('common.female') : gender ?? '';
  const printRoster = (choice: RosterPrintChoice) => print(choice, orderedStaff.map((person: any) => ({
    cells: [person.name ?? '', genderLabel(person.gender), person.phone ?? '', person.role ? t(`staff.roles.${person.role}`) : ''],
    mark: roster.getStatus(person.id),
  })), {
    title: t('attendance.roster.staffTitle'),
    date: roster.selectedDate,
    details: [],
    columns: [t('staff.table.name'), t('students.table.gender'), t('teachers.table.phone'), t('staff.table.role')],
  });

  return (
    <div className={`${styles.screen} flex h-full min-h-0 flex-col gap-2`}>
      {/* The header is drawn at once: only its count waits for the roster. A
          placeholder header left the page without any text until every list
          had loaded, and mounting the real one then refetched its menus. */}
      <NPageHeader
        mobileBack
        icon={FEATURE_ICONS.staffAttendance}
        title={t('navigation.staffAttendance')}
        subtitle={isCountUnknown(staffError, staffRows, isStaffLoading || isAttendanceLoading || isStaffRolesLoading) ? undefined : t('attendance.subtitle.staffCount', { count: total })}
        compactActions={(
          <HeaderActionsMenu contentClassName="md:hidden" hasOwnActions={false}>{null}</HeaderActionsMenu>
        )}
      >
        {/* The counts, print and save sit in the header; the year, alerts,
            language and theme stay in the sidebar and settings. */}
        <NPageHeaderActions>
          <RosterHeader
            loading={isRosterLoading}
            showMobileSubmit={false}
            print={(
              <RosterPrintMenu
                counts={roster.stats}
                onPrint={printRoster}
                disabled={total === 0 || isStaffLoading || isAttendanceLoading || !!attendanceError || !!staffError}
              />
            )}
            hasChanges={roster.hasChanges}
            isSubmitting={isSubmittingRoster}
            stats={roster.stats}
            onSubmit={roster.handleSubmit}
            canSubmit={canSubmit}
          />
          {isAdmin && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <NButton type="button" variant="outline" aria-label={t('navigation.settings')} title={t('navigation.settings')} className="h-10 w-10 shrink-0 cursor-pointer p-0">
                  <Settings className="h-4 w-4" aria-hidden />
                </NButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" side="bottom" sideOffset={8} className="w-56 rounded-xl">
                <DropdownMenuItem onSelect={openDevices} className="min-h-11 cursor-pointer gap-3 rounded-lg px-3 py-2">
                  <Fingerprint className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  {t('attendanceDevices.open')}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={openHours} className="min-h-11 cursor-pointer gap-3 rounded-lg px-3 py-2">
                  <Clock4 className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  {t('attendanceDevices.hours.open')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </NPageHeaderActions>
      </NPageHeader>

      <RosterFilters
        loading={isRosterLoading}
        filters={filters}
      >
        {null}
      </RosterFilters>

      <NTable
        showExportButton={false} showPrintButton={false}
        responsiveSkeleton
        data={visibleStaff}
        getRowId={(person) => person.id}
        isFilteredEmpty={total > 0 && visibleStaff.length === 0}
        columns={columns}
        loading={isRosterLoading}
        classNames={{ tableHeader: isRosterLoading ? ROSTER_LOADING_TABLE_HEADER : undefined }}
        error={attendanceError || (hasFailedToLoad(staffError, staffRows) ? staffError : null)}
        renderError={(currentError) => (
          isAuthorizationError(currentError)
            ? <NForbiddenState surface="panel" />
            : <NErrorState surface="panel" />
        )}
        renderEmpty={() => (
          <NEmptyState
            surface="panel"
            icon={FEATURE_ICONS.staffAttendance}
            title={t('emptyStates.staffAttendance.title')}
            description={t('emptyStates.staffAttendance.description')}
          />
        )}
        renderFilteredEmpty={() => (
          <NEmptyState
            surface="panel"
            icon={FEATURE_ICONS.staffAttendance}
            title={t('emptyStates.filtered.title')}
            description={t('emptyStates.filtered.description')}
          />
        )}
        showAddButton={false}
        showCheckbox
        showViewToggle={false}
        defaultMode="table"
        renderCard={renderRosterCard}
        renderCardSkeleton={StaffRosterCardSkeleton}
      />
      {canEdit && <RosterMobileSubmit
        count={roster.submissionCount}
        onSubmit={roster.handleSubmit}
        canSubmit={canSubmit}
        isSubmitting={isSubmittingRoster}
        loading={isRosterLoading}
      />}
    </div>
  );
}

export default StaffAttendanceTable;
