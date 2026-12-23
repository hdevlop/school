import { z } from 'zod';
import type { AcademicDegree } from '@sms/contracts';
import type { OwnTeacherProfile, OwnTeacherProfileChanges } from '@/services/teacherApi';
import { createTeacherSchemas } from './teacherSchemas';

type T = (key: string) => string;

/**
 * What a teacher changes on their own record, under the same rules as the
 * school's full form, except that each diploma needs its year.
 */
export const createOwnProfileSchema = (t: T) => {
  const { personal, datedDegrees } = createTeacherSchemas(t, { requireEmail: false });
  return z.object({
    ...personal.pick({ name: true, nameAr: true, cin: true, phone: true, address: true, emergencyContact: true, emergencyPhone: true }).shape,
    academicDegrees: datedDegrees,
  });
};

const REQUIRED = ['name', 'cin', 'phone', 'address'] as const;
const OPTIONAL = ['nameAr', 'emergencyContact', 'emergencyPhone'] as const;
type TextField = (typeof REQUIRED)[number] | (typeof OPTIONAL)[number];
type DegreeValue = { title: string; year?: number | string | null };
export type OwnProfileFormValues = Partial<Record<TextField, string>> & { academicDegrees?: DegreeValue[] };

export const ownProfileDefaults = (profile: OwnTeacherProfile): OwnProfileFormValues => ({
  ...Object.fromEntries([...REQUIRED, ...OPTIONAL].map((field) => [field, profile[field] ?? ''])),
  academicDegrees: profile.academicDegrees.map(({ title, year }) => ({ title, year })),
});

const sameDegrees = (a: AcademicDegree[], b: AcademicDegree[]) =>
  a.length === b.length && a.every((degree, index) => degree.title === b[index].title && degree.year === b[index].year);

/**
 * Only what the teacher changed, so saving a phone number never writes back a
 * CIN the school corrected meanwhile. An optional field left blank is cleared.
 */
export const ownProfileChanges = (profile: OwnTeacherProfile, values: OwnProfileFormValues): OwnTeacherProfileChanges => {
  const changes: OwnTeacherProfileChanges = {};
  for (const field of REQUIRED) {
    const next = values[field]?.trim();
    if (next && next !== profile[field]) changes[field] = next;
  }
  for (const field of OPTIONAL) {
    const next = values[field]?.trim() || null;
    if (next !== (profile[field] || null)) changes[field] = next;
  }
  const degrees = (values.academicDegrees ?? []).map(({ title, year }) => ({ title: title.trim(), year: year ? Number(year) : null }));
  if (!sameDegrees(degrees, profile.academicDegrees)) changes.academicDegrees = degrees;
  return changes;
};
