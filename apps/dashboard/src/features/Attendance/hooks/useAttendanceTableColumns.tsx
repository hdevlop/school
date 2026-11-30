import { useMemo } from 'react';
import { Clock3, LogOut } from 'lucide-react';
import { NBadge, NAvatar } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { useStudentsTableColumns } from '@/features/Students/hooks/useStudentsTableColumns';
import RosterMarks from '../components/RosterMarks';
import type { RosterStatus, RosterMark } from './useAttendanceRoster';
import { getStaffAvatar } from '@/features/Staff/utils/staffAvatar';
import { useSchoolFormat } from '@/hooks/useSchoolFormat';
import { avatarVersion } from '@/lib/avatarVersion';

const ROSTER_KEEP_COLUMNS = new Set(['select', 'studentCode', 'name', 'gender', 'dateOfBirth', 'phone', 'class', 'section']);


interface RosterColumnsOptions {
  readOnly?: boolean;
  getStatus: (id: string) => RosterMark;
  setStatus: (id: string, status: RosterStatus) => void;
  renderDetails?: (person: any) => React.ReactNode;
  /** The time a staff member arrived (their fingerprint scan, or typed in), `HH:MM` or ''. */
  getArrivalTime?: (id: string) => string;
  /** When they left (their last scan, or typed in), `HH:MM` or ''. */
  getDepartureTime?: (id: string) => string;
}

const statusCell = ({ getStatus, setStatus, readOnly }: RosterColumnsOptions, label: string) => ({
  id: 'status',
  accessorFn: (row: any) => getStatus(row.id),
  header: () => <div className="flex w-full justify-center text-center">{label}</div>,
  meta: { exportHeader: label },
  enableSorting: false,
  enableColumnFilter: true,
  cell: ({ row }: any) => (
    <RosterMarks
      current={getStatus(row.original.id)}
      disabled={readOnly}
      onSelect={(status) => setStatus(row.original.id, status)}
    />
  ),
});

export const useStudentRosterColumns = ({ getStatus, setStatus, readOnly }: RosterColumnsOptions) => {
  const { t } = useTranslation();
  const studentColumns = useStudentsTableColumns();

  return useMemo(() => {
    const base = studentColumns.filter((col: any) =>
      ROSTER_KEEP_COLUMNS.has(col.id ?? col.accessorKey)
    ).map((col: any) => (col.id ?? col.accessorKey) === 'phone'
      ? { ...col, accessorFn: (student: any) => student.phone?.trim() || student.contactPhone || '' }
      : col);
    return [...base, statusCell({ getStatus, setStatus, readOnly }, t('common.status'))];
  }, [t, studentColumns, getStatus, setStatus, readOnly]);
};

export const useTeacherRosterColumns = ({ getStatus, setStatus }: RosterColumnsOptions) => {
  return useStaffRosterColumns({ getStatus, setStatus });
};

export const useStaffRosterColumns = ({ getStatus, setStatus, renderDetails, readOnly, getArrivalTime, getDepartureTime }: RosterColumnsOptions) => {
  const { t } = useTranslation();

  return useMemo(() => [
    {
      accessorKey: 'name',
      header: t('attendance.roster.staff'),
      enableSorting: true,
      cell: ({ row }: any) => {
        const staff = row.original;
        return (
          <NAvatar
            src={staff.image || getStaffAvatar(staff.role, staff.gender)}
            title={staff.name}
            size="sm"
            version={avatarVersion(staff.image || getStaffAvatar(staff.role, staff.gender), staff.updatedAt)}
          />
        );
      },
    },
    {
      accessorKey: 'gender',
      header: t('students.table.gender'),
      enableSorting: true,
      cell: ({ getValue }: any) => {
        const gender = getValue();
        if (!gender) return <span className="text-gray-400">{t('common.notSpecified')}</span>;
        return gender === 'M' ? t('common.male') : gender === 'F' ? t('common.female') : gender;
      },
    },
    {
      accessorKey: 'email',
      header: t('teachers.table.email'),
      enableSorting: false,
      cell: ({ getValue }: any) => getValue() || <span className="text-gray-400">{t('common.notAvailable')}</span>,
    },
    {
      accessorKey: 'phone',
      header: t('teachers.table.phone'),
      enableSorting: false,
      cell: ({ getValue }: any) => getValue() || <span className="text-gray-400">{t('common.notAvailable')}</span>,
    },
    {
      accessorKey: 'role',
      header: t('staff.table.role'),
      enableSorting: true,
      cell: ({ getValue }: any) => {
        const value = getValue();
        if (!value) return t('common.notSpecified');
        const key = `staff.roles.${value}`;
        return t(key) === key ? value : t(key);
      },
    },
    statusCell({ getStatus, setStatus, readOnly }, t('common.status')),
    ...(getArrivalTime ? [{
      id: 'arrivalTime',
      accessorFn: (row: any) => getArrivalTime(row.id),
      header: t('attendance.roster.arrivalTime'),
      meta: { exportHeader: t('attendance.roster.arrivalTime') },
      enableSorting: true,
      cell: ({ row }: any) => {
        const time = getArrivalTime(row.original.id);
        if (!time) return <span className="text-muted-foreground">—</span>;
        const late = getStatus(row.original.id) === 'late';
        return (
          <span dir="ltr" className={`inline-flex items-center gap-1 font-medium tabular-nums ${late ? 'text-amber-700' : ''}`}>
            <Clock3 className="h-3.5 w-3.5" aria-hidden />{time}
          </span>
        );
      },
    }] : []),
    ...(getDepartureTime ? [{
      id: 'departureTime',
      accessorFn: (row: any) => getDepartureTime(row.id),
      header: t('attendance.roster.departureTime'),
      meta: { exportHeader: t('attendance.roster.departureTime') },
      enableSorting: true,
      cell: ({ row }: any) => {
        const time = getDepartureTime(row.original.id);
        if (!time) return <span className="text-muted-foreground">—</span>;
        return (
          <span dir="ltr" className="inline-flex items-center gap-1 font-medium tabular-nums">
            <LogOut className="h-3.5 w-3.5" aria-hidden />{time}
          </span>
        );
      },
    }] : []),
    ...(renderDetails ? [{
      id: 'attendanceDetails', header: t('attendance.roster.details'), enableSorting: false,
      cell: ({ row }: any) => renderDetails(row.original),
    }] : []),
  ], [t, getStatus, setStatus, renderDetails, readOnly, getArrivalTime, getDepartureTime]);
};

export const useStudentAttendanceTableColumns = () => {
  const { t } = useTranslation();
  const { displayDateOnly } = useSchoolFormat();

  return useMemo(() => [
    {
      accessorKey: "date",
      header: t('attendance.table.date'),
      enableSorting: true,
      cell: ({ getValue }) => (
        <div className="font-medium text-sm">
          {displayDateOnly(getValue())}
        </div>
      ),
    },
    {
      accessorKey: "student.name",
      header: t('attendance.table.studentName'),
      enableSorting: true,
      cell: ({ row }) => {
        const student = row.original.student;
        return (
          <div className="font-medium text-sm">
            {student?.name || <span className="text-gray-400">-</span>}
          </div>
        );
      },
    },
    {
      accessorKey: "student.studentCode",
      header: t('attendance.table.studentCode'),
      enableSorting: true,
      cell: ({ row }) => {
        const student = row.original.student;
        return (
          <div className="font-mono text-xs text-muted-foreground">
            {student?.studentCode || '-'}
          </div>
        );
      },
    },
    {
      accessorKey: "class.name",
      header: t('attendance.table.class'),
      enableSorting: true,
      cell: ({ row }) => {
        const cls = row.original.class;
        return (
          <div className="text-sm">
            {cls?.name || <span className="text-gray-400">-</span>}
          </div>
        );
      },
    },
    {
      accessorKey: "section.name",
      header: t('attendance.table.section'),
      enableSorting: true,
      cell: ({ row }) => {
        const section = row.original.section;
        return (
          <div className="text-sm">
            {section?.name || <span className="text-gray-400">-</span>}
          </div>
        );
      },
    },
    {
      accessorKey: "subject.name",
      header: t('attendance.table.subject'),
      enableSorting: true,
      cell: ({ row }) => {
        const subject = row.original.subject;
        return (
          <div className="text-sm">
            {subject?.name || <span className="text-gray-400">-</span>}
          </div>
        );
      },
    },
    {
      accessorKey: "status",
      header: t('attendance.table.status'),
      enableSorting: true,
      cell: ({ getValue }) => {
        const status = getValue();
        return <NBadge status={status} />;
      },
    },
    {
      accessorKey: "notes",
      header: t('attendance.table.notes'),
      enableSorting: false,
      cell: ({ getValue }) => {
        const notes = getValue();
        if (!notes) return <span className="text-gray-400">-</span>;
        return (
          <div className="text-sm text-muted-foreground max-w-xs truncate">
            {notes}
          </div>
        );
      },
    },
  ], [t, displayDateOnly]);
};

export const useTeacherAttendanceTableColumns = () => {
  return useStaffAttendanceTableColumns();
};

export const useStaffAttendanceTableColumns = () => {
  const { t } = useTranslation();
  const { displayDateOnly } = useSchoolFormat();

  return useMemo(() => [
    {
      accessorKey: "date",
      header: t('attendance.table.date'),
      enableSorting: true,
      cell: ({ getValue }) => (
        <div className="font-medium text-sm">
          {displayDateOnly(getValue())}
        </div>
      ),
    },
    {
      accessorKey: "staff.name",
      header: t('attendance.table.staffName'),
      enableSorting: true,
      cell: ({ row }) => {
        const staff = row.original.staff;
        return (
          <div className="font-medium text-sm">
            {staff?.name || <span className="text-gray-400">-</span>}
          </div>
        );
      },
    },
    {
      accessorKey: "status",
      header: t('attendance.table.status'),
      enableSorting: true,
      cell: ({ getValue }) => {
        const status = getValue();
        return <NBadge status={status} />;
      },
    },
    {
      accessorKey: "notes",
      header: t('attendance.table.notes'),
      enableSorting: false,
      cell: ({ getValue }) => {
        const notes = getValue();
        if (!notes) return <span className="text-gray-400">-</span>;
        return (
          <div className="text-sm text-muted-foreground max-w-xs truncate">
            {notes}
          </div>
        );
      },
    },
  ], [t, displayDateOnly]);
};
