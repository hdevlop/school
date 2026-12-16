import { describe, expect, it } from 'bun:test';
import { jobTitleOptions, titlesWithoutAppAccess } from '@/features/Staff/config/staffOptions';

const titles = [
  { code: 'teacher', label: 'Teacher', labels: { fr: 'Enseignant' }, accessRoleId: 'teacher-role' },
  { code: 'other', label: 'Other', labels: { fr: 'Autre' }, accessRoleId: null },
  { code: 'security', label: 'Security', labels: { fr: 'Agent de sécurité' }, accessRoleId: null },
  { code: 'cleaner', label: 'Cleaner', labels: { fr: "Agent d'entretien" }, accessRoleId: null },
  { code: 'supervisor', label: 'Supervisor', labels: null, accessRoleId: 'supervisor-role' },
];

describe('staff job title options', () => {
  it('never offers Teacher, names titles in the interface language and puts Other last', () => {
    expect(jobTitleOptions(titles, 'fr')).toEqual([
      { value: 'cleaner', label: "Agent d'entretien" },
      { value: 'security', label: 'Agent de sécurité' },
      { value: 'supervisor', label: 'Supervisor' },
      { value: 'other', label: 'Autre' },
    ]);
  });

  it('is empty while the titles are not loaded', () => {
    expect(jobTitleOptions(undefined, 'en')).toEqual([]);
  });

  it('lists the titles that give no app login', () => {
    expect([...titlesWithoutAppAccess(titles)].sort()).toEqual(['cleaner', 'other', 'security']);
  });
});
