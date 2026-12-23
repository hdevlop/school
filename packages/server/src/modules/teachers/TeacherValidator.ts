import { Service, Err, I18n } from '../../najm';
import { TeacherRepository } from './TeacherRepository';
import { isEmpty } from '../../shared';
import { UserValidator } from '../../auth';
import { SectionValidator } from '../sections';
import { ClassValidator } from '../classes';
import { SubjectValidator } from '../subjects';

type AssignmentRecords = NonNullable<Awaited<ReturnType<TeacherRepository['recordsUnderAssignment']>>>;

@Service()
export class TeacherValidator {
  @I18n('teachers.errors') private tt!: (key: string, params?: Record<string, string>) => string;
  @I18n() private t!: (key: string) => string;

  constructor(
    private teacherRepository: TeacherRepository,
    private sectionValidator: SectionValidator,
    private userValidator: UserValidator,
    private classValidator: ClassValidator,
    private subjectValidator: SubjectValidator,
  ) { }

  ensureInvitationEmail(email?: string, password?: string) {
    if (!password?.trim() && !email?.trim()) Err(400, this.tt('invitationEmailRequired'));
  }

  ensureDatedRosterAccess(onDate: string, year: { reportingStartsOn: string; reportingEndsOn: string }, role?: string) {
    if (role !== 'admin' && role !== 'principal') Err(403, this.tt('datedRosterUnreviewed'));
    if (onDate < year.reportingStartsOn || onDate > year.reportingEndsOn) Err(400, this.tt('dateOutsideYear'));
  }

  ensureAssignmentDeleted<T>(assignment: T | null | undefined): T {
    if (!assignment) Err(404, this.tt('assignmentNotFound'));
    return assignment;
  }

  ensureClassSections(sections: unknown) {
    if (isEmpty(sections)) Err(404, this.tt('classHasNoSections'));
  }

  ensureAssignmentsDeleted(assignments: unknown) {
    if (isEmpty(assignments)) Err(404, this.tt('assignmentNotFound'));
  }

  /**
   * An assignment that exams, assessments, attendance, timetable lessons or
   * homework were recorded under keeps them: taking it from the teacher is
   * refused, naming what holds it, rather than failing in the database.
   */
  ensureAssignmentFree(used: AssignmentRecords | null) {
    if (!used) return;
    const held = (Object.entries(used.records) as Array<[keyof AssignmentRecords['records'], number]>).filter(([, n]) => n > 0);
    if (!held.length) return;
    Err(409, this.tt('assignmentInUse', {
      subject: used.subjectName,
      class: used.className,
      section: used.sectionName,
      records: held.map(([kind, n]) => `${this.t(`teachers.dialogs.history.${kind}`)} (${n})`).join(', '),
    }));
  }

  async ensureNoAssignmentHistory(id?: string) {
    if (await this.teacherRepository.hasAnyAssignments(id)) Err(409, this.tt('hasAssignmentHistory'));
  }

  /** Changing a teacher's job title moves them to the Staff page; "teacher" would move them nowhere. */
  ensureLeavesTeaching(role: string) {
    if (role === 'teacher') Err(400, this.tt('alreadyTeacher'));
  }

  /**
   * A job title change is for someone added as a teacher by mistake. Classes,
   * in any year, or attendance they took belong to a real teacher, who is
   * deleted (with that history, after its count) rather than moved.
   */
  async ensureNeverTaught(id: string) {
    if (await this.teacherRepository.hasTaught(id)) Err(409, this.tt('taughtKeepsTeacher'));
  }

  /** The files a teacher keeps go with their record: only an administrator, who is told how many, erases them. */
  async ensureNoFiles(id: string) {
    if (await this.teacherRepository.hasFiles(id)) Err(409, this.tt('hasFiles'));
  }

  /**
   * An administrator may delete any teacher: what the teacher recorded is
   * erased with them (TeacherService.delete), after a confirmation that counts
   * it (TeacherService.deletionImpact). Anyone else may delete only a teacher
   * who never had an assignment.
   */
  async ensureDeletionAllowed(id: string, actorRole?: string) {
    if (actorRole === 'admin') return;
    await this.ensureNoAssignmentHistory(id);
    await this.ensureNoFiles(id);
  }

  async ensureUserIdUnique(id: string) {
    await this.userValidator.checkUserIdIsUnique(id);
  }

  async ensureIdUnique(id: string) {
    const existingTeacher = await this.teacherRepository.getById(id);
    if (existingTeacher) {
      Err(409, this.tt('idExists'));
    }
  }

  async ensureCinUnique(cin?: string, excludeId?: string) {
    if (!cin) return;
    const existingTeacher = await this.teacherRepository.getByCin(cin);
    if (existingTeacher && existingTeacher.id !== excludeId) {
      Err(409, this.tt('cinExists'));
    }
  }

  async ensureEmailUnique(email?: string, excludeId?: string) {
    if (!email) return;
    const existingTeacher = await this.teacherRepository.getByEmail(email);
    if (existingTeacher && existingTeacher.id !== excludeId) {
      Err(409, this.tt('emailExists'));
    }
  }

  async ensurePhoneUnique(phone?: string, excludeId?: string) {
    if (!phone) return;
    const existingTeacher = await this.teacherRepository.getByPhone(phone);
    if (existingTeacher && existingTeacher.id !== excludeId) {
      Err(409, this.tt('phoneExists'));
    }
  }

  /** The signed-in account's own teacher record; an account that is not a teacher has none. */
  ensureOwnRecord<T>(teacher: T | null | undefined): T {
    if (!teacher) Err(404, this.tt('notFound'));
    return teacher;
  }

  /**
   * With no email a teacher signs in with their phone. Changing it alone would
   * lock out whoever mistypes it, so that number stays with the school.
   */
  ensureLoginPhoneKept(phone: string | undefined, stored: { email?: string | null; phone?: string | null }) {
    if (phone !== undefined && !stored.email && phone !== stored.phone) Err(409, this.tt('phoneIsLogin'));
  }

  async ensureExists(id: string) {
    const teacher = await this.teacherRepository.getById(id);
    if (!teacher) {
      Err(404, this.tt('notFound'));
    }
    return teacher;
  }

  async ensureCinExists(cin: string) {
    const teacher = await this.teacherRepository.getByCin(cin);
    if (!teacher) {
      Err(404, this.tt('notFound'));
    }
    return teacher;
  }

  async ensureEmailExists(email: string) {
    const teacher = await this.teacherRepository.getByEmail(email);
    if (!teacher) {
      Err(404, this.tt('notFound'));
    }
    return teacher;
  }

  async ensurePhoneExists(phone: string) {
    const teacher = await this.teacherRepository.getByPhone(phone);
    if (!teacher) {
      Err(404, this.tt('notFound'));
    }
    return teacher;
  }

  async ensureAssignmentsValid(assignments?: Array<{ classId: string; sectionIds: string[]; subjectIds: string[] }>) {
    if (isEmpty(assignments)) return;

    for (const assignment of assignments) {
      const { classId, sectionIds, subjectIds } = assignment;

      await this.classValidator.ensureInSelectedYear(classId);

      if (!isEmpty(subjectIds)) {
        for (const subjectId of subjectIds) {
          await this.subjectValidator.ensureExists(subjectId);
        }
      }

      if (!isEmpty(sectionIds)) {
        for (const sectionId of sectionIds) {
          await this.sectionValidator.ensureSectionInClass(sectionId, undefined, classId, undefined);
        }
      }
    }
  }

  async ensureInSection(teacherId: string, sectionId: string) {
    await this.sectionValidator.ensureExists(sectionId);
    await this.ensureExists(teacherId);
    const isInSection = await this.teacherRepository.checkInSection(teacherId, sectionId);
    if (!isInSection) {
      Err(409, this.tt('notInSection'));
    }
  }

  async ensureAssignmentExists(teacherId: string, subjectId: string, sectionId: string) {
    const assignment = await this.teacherRepository.getTeacherAssignment(
      teacherId,
      subjectId,
      sectionId
    );

    if (!assignment) {
      Err(404, this.tt('assignmentNotFound'));
    }
  }

  async ensureAssignmentExistsById(assignmentId: string) {
    const assignment = await this.teacherRepository.getTeacherAssignmentById(assignmentId);

    if (!assignment) {
      Err(404, this.tt('assignmentNotFound'));
    }
  }

  async checkUserIdIsUnique(id: string) {
    return this.ensureUserIdUnique(id);
  }

  async checkIdIsUnique(id: string) {
    return this.ensureIdUnique(id);
  }

  async checkCinIsUnique(cin?: string, excludeId: string = null) {
    return this.ensureCinUnique(cin, excludeId ?? undefined);
  }

  async checkEmailIsUnique(email?: string, excludeId: string = null) {
    return this.ensureEmailUnique(email, excludeId ?? undefined);
  }

  async checkPhoneIsUnique(phone?: string, excludeId: string = null) {
    return this.ensurePhoneUnique(phone, excludeId ?? undefined);
  }

  async checkExists(id: string) {
    return this.ensureExists(id);
  }

  async checkCinExists(cin: string) {
    return this.ensureCinExists(cin);
  }

  async checkEmailExists(email: string) {
    return this.ensureEmailExists(email);
  }

  async checkPhoneExists(phone: string) {
    return this.ensurePhoneExists(phone);
  }

  async validateAssignments(assignments?: Array<{ classId: string; sectionIds: string[]; subjectIds: string[] }>) {
    return this.ensureAssignmentsValid(assignments);
  }

  async checkInSection(teacherId: string, sectionId: string) {
    return this.ensureInSection(teacherId, sectionId);
  }

  async checkAssignmentExists(teacherId: string, subjectId: string, sectionId: string) {
    return this.ensureAssignmentExists(teacherId, subjectId, sectionId);
  }

  async checkAssignmentExistsById(assignmentId: string) {
    return this.ensureAssignmentExistsById(assignmentId);
  }
}
