import {
  AlarmClock,
  AlertTriangle,
  Award,
  Banknote,
  BellRing,
  Stethoscope,
  BookMarked,
  BookOpen,
  Bus,
  CalendarCheck,
  CalendarClock,
  CalendarDays,
  CalendarRange,
  Car,
  ChartNoAxesColumnIncreasing,
  ClipboardList,
  ClipboardX,
  CreditCard,
  FileText,
  FileBarChart,
  FolderOpen,
  Fuel,
  GraduationCap,
  HandCoins,
  House,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  Library,
  ReceiptText,
  Megaphone,
  NotebookPen,
  Receipt,
  School,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShieldPlus,
  Tag,
  TrendingDown,
  UserCheck,
  UserCog,
  UserRound,
  UsersRound,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

/**
 * The one icon each feature is drawn with.
 *
 * The sidebar, page headers and empty states read the same entry, so a screen
 * cannot show one mark in the navigation and a different one in its own body.
 * Picking an icon at a call
 * site is what let the generic `Inbox` stand in for twenty-seven features.
 *
 * Keys that are not in the sidebar (payments, installments, drivers) are still
 * declared here: they own a list view, and a list view needs a mark.
 */
export const FEATURE_ICONS = {
  home: House,
  settings: Settings,
  dashboard: LayoutDashboard,
  notifications: BellRing,
  alerts: AlertTriangle,

  students: UserRound,
  insurance: ShieldPlus,
  parents: UsersRound,
  teachers: GraduationCap,
  staff: UserCog,

  financial: Banknote,
  fees: Receipt,
  feeTypes: Tag,
  expenses: TrendingDown,
  payroll: HandCoins,
  payments: CreditCard,
  installments: CalendarClock,
  reminders: BellRing,
  financialOperations: ReceiptText,

  attendance: CalendarCheck,
  studentAttendance: UserCheck,
  staffAttendance: UserCog,

  announcements: Megaphone,
  studentConduct: ShieldCheck,
  discipline: ShieldAlert,
  behaviorRewards: Award,
  rewardTemplates: Library,

  homework: NotebookPen,
  homeworkFollowUp: ClipboardX,
  competencies: ChartNoAxesColumnIncreasing,
  assessments: ClipboardList,
  evaluations: ClipboardList,
  assessmentPlanning: CalendarRange,
  exams: FileText,
  teacherFiles: FolderOpen,
  grades: Award,
  massar: BookOpen,
  calendar: CalendarDays,
  classRoutines: CalendarClock,
  documents: FileText,

  academic: BookMarked,
  classes: School,
  sections: LayoutGrid,
  cycles: CalendarRange,
  subjects: BookOpen,

  transport: Bus,
  vehicles: Bus,
  drivers: Car,
  maintenance: Wrench,
  fuel: Fuel,
  fleetReminders: AlarmClock,

  accessControl: ShieldCheck,
  diagnostics: Stethoscope,
  roles: ShieldCheck,
  permissions: KeyRound,
  users: UserCog,
  visitRequests: CalendarCheck,
  publicPage: School,
  reports: FileBarChart,
  agingReport: AlertTriangle,
  academicYearMigration: AlertTriangle,
} as const satisfies Record<string, LucideIcon>;

export type FeatureIconKey = keyof typeof FEATURE_ICONS;
