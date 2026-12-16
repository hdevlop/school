import { z } from 'zod';
import {
  addressField,
  cinField,
  dateField,
  emailField,
  nameArField,
  nameField,
  num,
  optionalId,
  phoneField,
} from '../../shared/fields';
import { compensationModeEnum, employmentTypeEnum, genderEnum, teacherStatusEnum } from '../../shared/enums';
import { isDateOnly } from '@sms/contracts/academic-years';

const teacherPersonalSchema = z.object({
  id: optionalId,
  name: nameField,
  nameAr: nameArField,
  cin: cinField,
  email: emailField,
  phone: phoneField,
  address: addressField.unwrap().trim().min(1, 'Address is required'),
  gender: genderEnum.optional(),
  emergencyContact: nameField.optional(),
  emergencyPhone: phoneField.optional(),
  status: teacherStatusEnum.default('active'),
  image: z.string().nullish(),
});

const teacherProfessionalSchema = z.object({
  specialization: z.string().max(100, 'Specialization too long').optional(),
  yearsOfExperience: num().int().min(0, 'Years of experience must be non-negative').optional(),
  salary: num().positive('Salary must be positive').optional(),
  compensationMode: compensationModeEnum.optional(),
  hourlyRate: num().positive('Hourly rate must be positive').optional(),
  hireDate: dateField,
  bankAccount: z.coerce.string().max(100, { message: 'Bank account too long' }).optional(),
  employmentType: employmentTypeEnum.optional(),
  workloadHours: num().int().min(0, 'Workload hours must be non-negative').max(60, 'Workload hours cannot exceed 60').optional(),
  academicDegrees: z.string().max(500, 'Academic degrees description too long').optional(),
});

const assignmentSchema = z.object({
  classId: z.string().min(1, 'Class is required'),
  sectionIds: z.array(z.string()).min(1, 'At least one section is required'),
  subjectIds: z.array(z.string()).min(1, 'At least one subject is required'),
});

const assignmentsSchema = z.object({
  assignments: z.array(assignmentSchema).optional().default([]),
});

const teacherFullSchema = z.object({
  ...teacherPersonalSchema.shape,
  ...teacherProfessionalSchema.shape,
  ...assignmentsSchema.shape,
});

export const createTeacherDto = teacherFullSchema.omit({ id: true }).extend({
  id: z.string().min(1).optional(),
  userId: z.string().min(1).optional(),
  password: z.string().min(8, 'Password must be at least 8 characters long').optional(),
});
export const createTeachersBulkDto = z.array(createTeacherDto);
// Credentials are not part of a profile edit. `omit` alone would only strip a
// password, leaving an admin who sent one believing it had been set, so the
// field is declared `never`: present means rejected, absent means fine.
export const updateTeacherDto = createTeacherDto
  .partial()
  .extend({
    password: z.never('Passwords are not set from a profile edit').optional(),
    status: teacherStatusEnum.optional(),
    assignments: z.array(assignmentSchema).optional(),
  });

export const teacherIdParam = z.object({ id: z.string().min(1) });
/**
 * A staff job title code. `removeLogin` matters only for a title with no app
 * access: the teacher's login is deleted, and without it the change is refused.
 */
export const changeTeacherJobTitleDto = z.object({
  role: z.string().trim().min(1),
  removeLogin: z.boolean().optional(),
});
export const teacherCinParam = z.object({ cin: cinField });
export const teacherEmailParam = z.object({ email: z.string().email('Invalid email format') });
export const teacherPhoneParam = z.object({ phone: phoneField });
export const teacherStudentsQuery = z.object({
  onDate: z.string().refine(isDateOnly, 'Expected a real YYYY-MM-DD date').optional(),
});
export type TeacherStudentsQuery = z.infer<typeof teacherStudentsQuery>;
export const deleteBulkTeacherDto = z.array(z.string().min(1));

export const assignSubjectDto = z.object({
  teacherId: z.string().min(1),
  classId: z.string().min(1),
  sectionId: z.string().min(1),
  subjectId: z.string().min(1),
});

export const unassignSubjectDto = z.object({
  teacherId: z.string().min(1),
  sectionId: z.string().min(1),
  subjectId: z.string().min(1),
});

export const assignClassDto = z.object({
  teacherId: z.string().min(1),
  classId: z.string().min(1),
  subjectId: z.string().min(1),
});

export const unassignClassDto = z.object({
  teacherId: z.string().min(1),
  classId: z.string().min(1),
  subjectId: z.string().min(1).optional(),
});

export type CreateTeacherDto = z.input<typeof createTeacherDto>;
export type UpdateTeacherDto = z.input<typeof updateTeacherDto>;
export type TeacherAssignmentDto = z.input<typeof assignmentSchema>;
export type CreateTeachersBulkDto = z.input<typeof createTeachersBulkDto>;
export type DeleteBulkTeacherDto = z.infer<typeof deleteBulkTeacherDto>;
export type ChangeTeacherJobTitleDto = z.infer<typeof changeTeacherJobTitleDto>;
export type AssignClassDto = z.input<typeof assignClassDto>;
export type UnassignClassDto = z.input<typeof unassignClassDto>;
