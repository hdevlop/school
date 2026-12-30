import 'reflect-metadata';
import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { getGuardMetadata } from 'najm-guard';
import { EXAM_PAPER_LIMITS } from '@sms/contracts';
import { ExamController } from '../../src/modules/exams/ExamController';
import { examPaperDto } from '../../src/modules/exams/ExamPaperDto';
import { paperTestParts } from '../../src/modules/exams/ExamPaperService';
import rolePermissions from '../../src/modules/seed-data/admin/rolePermissions.json';
import permissions from '../../src/modules/seed-data/admin/permissions.json';

const permissionOf = (method: string) => getGuardMetadata(ExamController, method)
  .map((guard: any) => [guard.guardClass?.name, guard.params ?? null])
  .find(([name]) => name === 'PermissionGuard')?.[1];
const grants = (role: string) => rolePermissions.find(entry => entry.roleName === role)?.permissions ?? [];
const PAPER = ['read:exam-papers', 'update:exam-papers'];

const question = (id: string, points = 1) => ({
  id, type: 'short_answer', prompt: 'Pourquoi ?', points, choices: [], correctChoiceId: null, answer: null, expected: '', lines: 2, sentences: [],
});
const paper = () => ({
  version: 1,
  title: 'Examen',
  language: 'fr',
  header: { kind: 'provincial', subject: 'Français', level: 'CE6', session: 'juin 2027', duration: '1h30', direction: '', school: '', totalPoints: 40, finalScale: 10 },
  text: { none: false, title: 'Le jardin', body: 'Un texte.' },
  parts: [
    { id: 'p1', title: 'Compréhension', planned: 15, questions: [question('q1', 1.5), question('q2')] },
    { id: 'p2', title: '', planned: 0, questions: [] },
  ],
});

describe('exam papers', () => {
  it('are opened with their own read permission, and saved and published with their edit one (publishing is an edit)', () => {
    expect(permissionOf('getPaper')).toBe('read:exam-papers');
    expect(permissionOf('savePaper')).toBe('update:exam-papers');
    expect(permissionOf('publishPaper')).toBe('update:exam-papers');
    // Its earlier versions are for whoever writes it: they hold what was taken out, and the answers.
    for (const method of ['getPaperVersions', 'getPaperVersion', 'keepPaperVersion']) expect(permissionOf(method), method).toBe('update:exam-papers');
    // Taking a paper away is an edit too: it needs no right to delete the exam, which stays.
    expect(permissionOf('deletePaper')).toBe('update:exam-papers');
    // Whoever writes a paper may have one read by the AI import; it stores nothing.
    expect(permissionOf('importPaper')).toBe('update:exam-papers');
  });

  it('are declared, and written by teachers and the principal, never by a pupil or a family', () => {
    for (const name of PAPER) expect(permissions.some(entry => entry.name === name), name).toBe(true);
    for (const role of ['principal', 'teacher']) expect(grants(role), role).toEqual(expect.arrayContaining(PAPER));
    for (const role of ['student', 'parent', 'secretary', 'accounting', 'driver']) {
      expect(grants(role).filter(name => PAPER.includes(name)), role).toEqual([]);
    }
  });

  it('are opened and printed by a supervisor, who writes none, on a new school and an existing one', () => {
    expect(grants('supervisor')).toContain('read:exam-papers');
    expect(grants('supervisor')).not.toContain('update:exam-papers');
    const migration = readFileSync(new URL('../../src/database/migrations/0171_supervisor_exam_papers.sql', import.meta.url), 'utf8');
    expect(migration).toContain(`grant_."name" = 'read:exam-papers'`);
    expect(migration).toContain(`role."name" = 'supervisor'`);
    expect(migration).not.toContain('update:exam-papers');
    const journal = JSON.parse(readFileSync(new URL('../../src/database/migrations/meta/_journal.json', import.meta.url), 'utf8'));
    expect(journal.entries.some((entry: { tag: string }) => entry.tag === '0171_supervisor_exam_papers')).toBe(true);
  });

  it('are opened by the registrar too, who writes none and keeps no files, on a new school and an existing one', () => {
    const PAPERS = ['read:exam-papers', 'read:assessment-papers', 'read:teacher-files'];
    expect(grants('registrar')).toEqual(expect.arrayContaining(PAPERS));
    expect(grants('registrar').filter((name) => /^(create|update|delete):(exam|assessment|teacher-files)/.test(name))).toEqual([]);
    const migration = readFileSync(new URL('../../src/database/migrations/0179_registrar_exam_papers.sql', import.meta.url), 'utf8');
    for (const name of PAPERS) expect(migration).toContain(`'${name}'`);
    expect([...migration.matchAll(/role\."name" = '(\w+)'/g)].map((match) => match[1])).toEqual(['registrar', 'registrar']);
    expect(migration).not.toMatch(/'(create|update|delete):/);
    const journal = JSON.parse(readFileSync(new URL('../../src/database/migrations/meta/_journal.json', import.meta.url), 'utf8'));
    expect(journal.entries.some((entry: { tag: string }) => entry.tag === '0179_registrar_exam_papers')).toBe(true);
  });

  it('reach an existing school on deploy, with the columns they are stored in', () => {
    const migration = readFileSync(new URL('../../src/database/migrations/0161_exam_papers.sql', import.meta.url), 'utf8');
    for (const name of PAPER) expect(migration).toContain(`'${name}'`);
    expect(migration).toContain(`role."name" IN ('principal', 'teacher')`);
    for (const column of ['paper', 'published_paper', 'paper_updated_at', 'paper_published_at']) expect(migration).toContain(`"${column}"`);
    const journal = JSON.parse(readFileSync(new URL('../../src/database/migrations/meta/_journal.json', import.meta.url), 'utf8'));
    expect(journal.entries.some((entry: { tag: string }) => entry.tag === '0161_exam_papers')).toBe(true);
  });

  it('save as typed, warnings and all, but refuse a malformed paper', () => {
    expect(examPaperDto.safeParse(paper()).success).toBe(true);
    // Incomplete questions and wrong totals are the builder's warnings, not refusals.
    const draft = paper();
    draft.parts[0].questions[0].prompt = '';
    draft.header.totalPoints = 41;
    expect(examPaperDto.safeParse(draft).success).toBe(true);
    const wrong: Array<(value: any) => void> = [
      (value) => { value.parts[0].questions[0].points = 1.3; },
      (value) => { value.parts[0].questions[0].type = 'essay'; },
      (value) => { value.language = 'en'; },
      (value) => { value.extra = true; },
      (value) => { value.parts[1].id = 'p1'; },
      (value) => { value.parts[1].questions.push(question('q1')); },
      (value) => { value.parts[0].questions[0].lines = 31; },
      (value) => { value.version = 2; },
    ];
    for (const change of wrong) {
      const value: any = paper();
      change(value);
      expect(examPaperDto.safeParse(value).success, change.toString()).toBe(false);
    }
  });

  it('take matching, tables and transforms, and give a paper saved before them their empty fields', () => {
    const value: any = paper();
    value.header.showPoints = false;
    value.header.component = 'الفهم المقروء';
    value.parts[0].questions.push(
      { ...question('q3'), type: 'matching', pairs: [{ id: 'a', left: 'شاهد', right: 'رأى' }, { id: 'b', left: 'أسرابا', right: 'صفوفا' }] },
      { ...question('q4'), type: 'table', table: { columns: ['الكلمات', 'ال'], rows: [['مدير', '']] } },
      { ...question('q5'), type: 'transform', example: true, pairs: [{ id: 'c', left: 'الفتى', right: 'فتى' }] },
    );
    expect(examPaperDto.safeParse(value).success).toBe(true);
    const legacy = examPaperDto.parse(paper());
    expect(legacy.header).toMatchObject({ component: '', showPoints: true });
    expect(legacy.parts[0].questions[0]).toMatchObject({ pairs: [], table: { columns: [], rows: [] }, example: false });
    const wide: any = paper();
    wide.parts[0].questions[0].table = { columns: Array.from({ length: 9 }, () => 'x'), rows: [] };
    expect(examPaperDto.safeParse(wide).success).toBe(false);
  });

  it('take operations, figures and charts, and give a paper saved before them a figure', () => {
    const value: any = paper();
    value.parts[0].questions.push(
      { ...question('q3'), type: 'operations', lines: 7, pairs: [{ id: 'a', left: '483 × 7,09', right: '3424,47' }] },
      { ...question('q4'), type: 'figure', figure: { grid: true, columns: 32, rows: 8, axis: 16, shapes: 'E 5,2 F 11,2 G 13,6 H 3,6 E' } },
      { ...question('q5'), type: 'chart', pairs: [{ id: 'b', left: '2019', right: '90' }, { id: 'c', left: '2020', right: '80' }] },
    );
    expect(examPaperDto.safeParse(value).success).toBe(true);
    expect(examPaperDto.parse(paper()).parts[0].questions[0].figure).toEqual({ grid: true, columns: 32, rows: 10, axis: null, shapes: '' });
    for (const figure of [
      { grid: true, columns: 37, rows: 8, axis: null, shapes: '' },
      { grid: true, columns: 32, rows: 0, axis: null, shapes: '' },
      { grid: true, columns: 32, rows: 8, axis: 1.5, shapes: '' },
      { grid: true, columns: 32, rows: 8, axis: null, shapes: 'x'.repeat(EXAM_PAPER_LIMITS.shapes + 1) },
      { grid: true, columns: 32, rows: 8, axis: null, shapes: '', colour: 'red' },
    ]) {
      const wrong: any = paper();
      wrong.parts[0].questions[0].figure = figure;
      expect(examPaperDto.safeParse(wrong).success, JSON.stringify(figure)).toBe(false);
    }
  });

  it('give the exam its parts on publishing, keeping their ids, so the class report counts per part', () => {
    expect(paperTestParts(paper() as any)).toEqual([{ id: 'p1', label: 'Compréhension' }]);
    const named: any = paper();
    named.parts[1].questions.push(question('q3'));
    expect(paperTestParts(named)).toEqual([{ id: 'p1', label: 'Compréhension' }, { id: 'p2', label: 'II' }]);
    const empty: any = paper();
    empty.parts = [{ id: 'p1', title: '', planned: 0, questions: [] }];
    expect(paperTestParts(empty)).toBeUndefined();
  });
});
