import { boolean, date, integer, pgEnum, pgTable, text } from 'drizzle-orm/pg-core';

import {
  createRef, employmentTypeEnum, genderEnum, idField, moneyField, timestamps, userRef,
} from '../../database/shared';
import { getEnumValues } from '../../shared/enums';

export const staffStatusEnum = pgEnum('staffStatus', getEnumValues('staffStatus'));
export const shiftEnum = pgEnum('shift', getEnumValues('shift'));
export const compensationModeEnum = pgEnum('compensationMode', getEnumValues('compensationMode'));

export const staff = pgTable('staff', {
  id: idField(),
  userId: userRef('set null').unique(),
  employeeCode: text('employee_code').notNull().unique(),
  /** The user ID this person has on the fingerprint terminal (its PIN); scans under it mark their attendance. */
  deviceUserId: text('device_user_id').unique(),
  /** Not tracked in staff attendance: off the register, never marked absent, their scans make no mark. */
  attendanceExempt: boolean('attendance_exempt').notNull().default(false),
  name: text('name').notNull(),
  /** The name written in Arabic (محمد العلوي), for what School prints in Arabic. */
  nameAr: text('name_ar'),
  email: text('email').unique(),
  cin: text('cin').unique(),
  gender: genderEnum('gender'),
  phone: text('phone'),
  address: text('address'),
  medicalConditions: text('medical_conditions'),
  role: text('role').notNull(),
  department: text('department'),
  compensationMode: compensationModeEnum('compensation_mode').notNull().default('monthly'),
  salary: moneyField('salary'),
  hourlyRate: moneyField('hourly_rate'),
  workloadHours: integer('workload_hours'),
  shift: shiftEnum('shift'),
  employmentType: employmentTypeEnum('employment_type'),
  hireDate: date('hire_date').notNull(),
  endDate: date('end_date'),
  status: staffStatusEnum('status').notNull().default('active'),
  bankAccount: text('bank_account'),
  emergencyContact: text('emergency_contact'),
  emergencyPhone: text('emergency_phone'),
  ...timestamps,
});

export const staffRef = createRef('staff_id', () => staff.id, 'set null');
