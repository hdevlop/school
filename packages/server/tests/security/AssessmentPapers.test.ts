import 'reflect-metadata';
import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { getGuardMetadata } from 'najm-guard';
import { AssessmentController } from '../../src/modules/assessments/AssessmentController';

const permissionOf = (method: string) => getGuardMetadata(AssessmentController, method)
  .map((guard: any) => [guard.guardClass?.name, guard.params ?? null])
  .find(([name]) => name === 'PermissionGuard')?.[1];

describe('assessment papers', () => {
  it('are opened with a permission of their own, written and published with the exam papers\' (publishing is an edit)', () => {
    expect(permissionOf('getPaper')).toBe('read:assessment-papers');
    expect(permissionOf('savePaper')).toBe('update:exam-papers');
    expect(permissionOf('publishPaper')).toBe('update:exam-papers');
    // Its earlier versions are for whoever writes it, never the secretary, who prints it.
    for (const method of ['getPaperVersions', 'getPaperVersion', 'keepPaperVersion']) expect(permissionOf(method), method).toBe('update:exam-papers');
  });

  it('reach an existing school on deploy, with the columns they are stored in and no new grant', () => {
    const migration = readFileSync(new URL('../../src/database/migrations/0163_assessment_papers.sql', import.meta.url), 'utf8');
    for (const column of ['paper', 'published_paper', 'paper_updated_at', 'paper_published_at']) {
      expect(migration).toContain(`ALTER TABLE "assessments" ADD COLUMN IF NOT EXISTS "${column}"`);
    }
    expect(migration).not.toContain('role_permissions');
    const journal = JSON.parse(readFileSync(new URL('../../src/database/migrations/meta/_journal.json', import.meta.url), 'utf8'));
    expect(journal.entries.some((entry: { tag: string }) => entry.tag === '0163_assessment_papers')).toBe(true);
  });

  it('are viewed by the secretary, who writes none and opens no exam\'s; whoever opened papers still does', () => {
    const seeded: Array<{ roleName: string; permissions: string[] }> = JSON.parse(readFileSync(
      new URL('../../src/modules/seed-data/admin/rolePermissions.json', import.meta.url), 'utf8'));
    const of = (role: string) => seeded.find(({ roleName }) => roleName === role)?.permissions ?? [];
    expect(of('secretary')).toContain('read:assessment-papers');
    for (const refused of ['read:exam-papers', 'update:exam-papers', 'create:assessments', 'update:assessments']) expect(of('secretary'), refused).not.toContain(refused);
    const readers = seeded.filter(({ permissions }) => permissions.includes('read:exam-papers'));
    expect(readers.length).toBeGreaterThan(0);
    for (const { roleName, permissions } of readers) expect(permissions, roleName).toContain('read:assessment-papers');
    const migration = readFileSync(new URL('../../src/database/migrations/0175_assessment_paper_reading.sql', import.meta.url), 'utf8');
    expect(migration).toContain(`role."name" = 'secretary' OR EXISTS`);
    expect(migration).toContain(`papers."name" = 'read:exam-papers'`);
  });
});
