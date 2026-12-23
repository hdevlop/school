import { ADMINISTRATOR_ROLES, ROLES, join, own, where } from '../../auth';
import { staff, teacherFiles } from '../../database/schema';

/** Staff who keep files of their own, once their role holds the permission. */
const KEEPERS = [
  ROLES.TEACHER, ROLES.SECRETARY, ROLES.ACCOUNTING, ROLES.ASSISTANT,
  ROLES.REGISTRAR, ROLES.SUPERVISOR, ROLES.MONITOR, ROLES.DRIVER,
];

/**
 * A file is its keeper's. The principal and the administrator read everyone's;
 * the other school-wide roles do not, since what a teacher keeps is personal.
 */
export const OwnTeacherFile = KEEPERS.reduce(
  (rule, role) => rule.for(role, join(teacherFiles.staffId, staff.id), where(staff.userId)),
  own(teacherFiles, { readers: ADMINISTRATOR_ROLES }),
);
