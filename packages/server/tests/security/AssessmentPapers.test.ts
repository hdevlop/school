import 'reflect-metadata';
import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { getGuardMetadata } from 'najm-guard';
import { AssessmentController } from '../../src/modules/assessments/AssessmentController';

const permissionOf = (method: string) => getGuardMetadata(AssessmentController, method)
  .map((guard: any) => [guard.guardClass?.name, guard.params ?? null])
  .find(([name]) => name === 'PermissionGuard')?.[1];

describe('assessment papers', () => {
  it('are opened, written and published with the exam papers\' permissions (publishing is an edit)', () => {
    expect(permissionOf('getPaper')).toBe('read:exam-papers');
    expect(permissionOf('savePaper')).toBe('update:exam-papers');
    expect(permissionOf('publishPaper')).toBe('update:exam-papers');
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
});
