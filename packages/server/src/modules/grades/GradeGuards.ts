import { sql } from 'drizzle-orm';
import { Policy, CanList, CanRead, CanCreate, CanUpdate, CanDelete, own, join, where, when } from '../../auth';
import { grades, students, parents, studentParents } from '../../database/schema';
import { managesClass } from '../staff/monitorScope';
import { supervisesClass } from '../staff/supervisorScope';

export const Grade = own(grades)
  .for('parent',
    join(grades.studentId, students.id),
    join(students.id, studentParents.studentId),
    join(studentParents.parentId, parents.id),
    where(parents.userId),
  )
  .for('student',
    join(grades.studentId, students.id),
    where(students.userId),
  )
  .for('monitor', when((userId: string) => placedInManagedClass(userId)))
  .for('supervisor', when((userId: string) => placedInManagedClass(userId, supervisesClass)))
  .writeBy(grades.studentId);

// A grade has exactly one source; its date and assignment come from it.
const sourceDate = sql`coalesce(
  (select source.date from assessments source where source.id = ${grades.assessmentId}),
  (select source.date from exams source where source.id = ${grades.examId}))`;
const sourceAssignment = sql`coalesce(
  (select source.teacher_assignment_id from assessments source where source.id = ${grades.assessmentId}),
  (select source.teacher_assignment_id from exams source where source.id = ${grades.examId}))`;

/**
 * Every grade the dated check below could grant, as sets built once: the
 * reader's own assessments and exams, and the pupils ever placed in (or, with
 * no enrollment, projected into) a section they teach. najm reads a rule as
 * `id in (select id from grades where ...)` over the whole table; alone, the
 * dated exists ran on every grade of the school (2.7 s on 34k grades).
 */
const mayBeTaughtByReader = (userId: string) => sql`(
  ${grades.assessmentId} in (select source.id from assessments source
    join teacher_assignments assignment on assignment.id = source.teacher_assignment_id
    join teachers teacher on teacher.id = assignment.teacher_id
    join staff member on member.id = teacher.staff_id
    where member.user_id = ${userId})
  or ${grades.examId} in (select source.id from exams source
    join teacher_assignments assignment on assignment.id = source.teacher_assignment_id
    join teachers teacher on teacher.id = assignment.teacher_id
    join staff member on member.id = teacher.staff_id
    where member.user_id = ${userId})
  or ${grades.studentId} in (select enrollment.student_id from student_enrollments enrollment
    join student_enrollment_placements placement on placement.enrollment_id = enrollment.id
    join teacher_assignments assignment on assignment.section_id = placement.section_id
    join teachers teacher on teacher.id = assignment.teacher_id
    join staff member on member.id = teacher.staff_id
    where member.user_id = ${userId})
  or ${grades.studentId} in (select student.id from students student
    join teacher_assignments assignment on assignment.section_id = student.section_id
    join teachers teacher on teacher.id = assignment.teacher_id
    join staff member on member.id = teacher.staff_id
    where member.user_id = ${userId})
)`;

/**
 * A teacher reads the grades of their own assessments and exams, and every
 * grade of a student who sat in a section they teach on the grade's source
 * date. The current students.section_id would drop a transferred student's
 * earlier grades and show the new section's teacher history that was not
 * theirs. A student with no dated enrollment at all has only that projection,
 * as grade creation accepts.
 */
const taughtByReader = (userId: string) => sql`${mayBeTaughtByReader(userId)} and exists (
  select 1 from teacher_assignments assignment
  join teachers teacher on teacher.id = assignment.teacher_id
  join staff member on member.id = teacher.staff_id
  where member.user_id = ${userId}
    and (
      assignment.id = ${sourceAssignment}
      or exists (
        select 1 from student_enrollments enrollment
        join student_enrollment_placements placement on placement.enrollment_id = enrollment.id
        where enrollment.student_id = ${grades.studentId}
          and placement.section_id = assignment.section_id
          and placement.valid_from <= ${sourceDate}
          and (placement.valid_to is null or placement.valid_to > ${sourceDate})
          and (enrollment.left_on is null or enrollment.left_on > ${sourceDate})
      )
      or (
        not exists (select 1 from student_enrollments enrollment where enrollment.student_id = ${grades.studentId})
        and exists (select 1 from students student
          where student.id = ${grades.studentId} and student.section_id = assignment.section_id)
      )
    )
)`;

// A monitor reads a grade earned while the student sat in one of their
// classes, by the same dated placement the teacher rule reads.
function placedInManagedClass(userId: string, classScope = managesClass) {
  return sql`exists (
    select 1 from student_enrollments enrollment
    join student_enrollment_placements placement on placement.enrollment_id = enrollment.id
    where enrollment.student_id = ${grades.studentId}
      and placement.valid_from <= ${sourceDate}
      and (placement.valid_to is null or placement.valid_to > ${sourceDate})
      and ${classScope(sql`placement.class_id`, userId)}
  )`;
}

export const GradeForTeacher = own(grades)
  .for('teacher', when((userId: string) => taughtByReader(userId)));

export { Policy, CanList, CanRead, CanCreate, CanUpdate, CanDelete };
