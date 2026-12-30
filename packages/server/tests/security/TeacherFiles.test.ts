import 'reflect-metadata';
import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { drizzle } from 'drizzle-orm/pg-proxy';
import { getRoutes } from 'najm-core';
import { getGuardMetadata } from 'najm-guard';
import { createDocument } from 'najm-editor';
import { TEACHER_FILE_LIMITS, type TeacherFileExtension } from '@sms/contracts';
import { PRIVATE_STORAGE_NAMESPACES } from '../../src/config/PrivateStorageGuard';
import { SchoolStorageValidator } from '../../src/config/SchoolStorageValidator';
import { schoolServerOptions } from '../../src/config/server';
import { TeacherFileController } from '../../src/modules/teacherFiles/TeacherFileController';
import { TeacherFileRepository } from '../../src/modules/teacherFiles/TeacherFileRepository';
import { TEACHER_FILES_NAMESPACE, TeacherFileService } from '../../src/modules/teacherFiles/TeacherFileService';
import { TeacherFileValidator } from '../../src/modules/teacherFiles/TeacherFileValidator';
import { withEnglishMessages } from '../support/englishMessages';

const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31], ZIP = [0x50, 0x4b, 3, 4, 0], EXE = [0x4d, 0x5a, 0x90, 0];
const upload = (name: string, bytes: number[]) => new File([new Uint8Array(bytes)], name);
const TEACHER = { id: 'user-1', role: 'teacher' }, PRINCIPAL = { id: 'user-9', role: 'principal' }, SECRETARY = { id: 'user-3', role: 'secretary' };
const LESSON = createDocument({ language: 'fr', blocks: [{ id: 'p1', kind: 'text', paragraphs: ['La phrase'] }] });

function harness({ kept = 0, rows = [] as Array<{ id: string; staffId: string; name: string; extension: TeacherFileExtension; size: number; revision?: number }>, stored = [] as Array<{ filePath: string; updatedAt: string }> } = {}) {
  const calls: unknown[][] = [];
  const repository = {
    list: async () => rows,
    getById: async (id: string) => rows.find((row) => row.id === id),
    staffOfUser: async (id: string) => ({ 'user-1': 'staff-1', 'user-3': 'staff-3' })[id],
    staffExists: async (id: string) => ['staff-1', 'staff-2', 'staff-3'].includes(id),
    contentOf: async () => LESSON,
    saveLesson: async (id: string, revision: number, _content: unknown, size: number) => {
      calls.push(['save', id, revision, size > 0]);
      const row = rows.find((each) => each.id === id);
      return row && row.revision === revision ? { ...row, revision: revision + 1 } : undefined;
    },
    bytesOf: async () => kept,
    create: async (values: Record<string, unknown>) => { calls.push(['row', values.staffId, values.name, values.extension]); return values; },
    rename: async (id: string, name: string) => { calls.push(['rename', id, name]); return { id, name }; },
    delete: async (id: string) => { calls.push(['delete row', id]); },
    existingAmong: async (ids: string[]) => new Set(ids.filter((id) => rows.some((row) => row.id === id))),
  };
  const storage = {
    save: async (namespace: string, path: string, _bytes: Uint8Array, mimeType: string) => { calls.push(['store', namespace, path.split('.')[1], mimeType]); },
    get: async () => new Uint8Array(PDF),
    delete: async (_namespace: string, path: string) => { calls.push(['delete file', path]); },
    list: async () => stored,
  };
  const service = new TeacherFileService(repository as never, withEnglishMessages(new TeacherFileValidator(repository as never)), storage as never);
  return { service, calls };
}

describe('the files a teacher keeps', () => {
  it('go in the folder of the teacher who signs in, the file before its row', async () => {
    const { service, calls } = harness();
    await service.add([upload('Cours : la phrase.PDF', PDF)], undefined, TEACHER);
    expect(calls).toEqual([
      ['store', TEACHER_FILES_NAMESPACE, 'pdf', 'application/pdf'],
      ['row', 'staff-1', 'Cours la phrase', 'pdf'],
    ]);
  });

  it('never go in another teacher\'s, unless the school\'s management puts them there', async () => {
    const { service, calls } = harness();
    await expect(service.add([upload('a.pdf', PDF)], 'staff-2', TEACHER)).rejects.toMatchObject({ status: 403 });
    await expect(service.add([upload('a.pdf', PDF)], undefined, { id: 'user-5', role: 'supervisor' })).rejects.toMatchObject({ status: 403 });
    await expect(service.add([upload('a.pdf', PDF)], undefined, PRINCIPAL)).rejects.toMatchObject({ status: 404 });
    expect(calls).toEqual([]);
    await service.add([upload('a.pdf', PDF)], 'staff-2', PRINCIPAL);
    expect(calls.at(-1)).toEqual(['row', 'staff-2', 'a', 'pdf']);
  });

  it('are the secretary\'s own too, never in a teacher\'s folder', async () => {
    const { service, calls } = harness();
    await service.add([upload('a.pdf', PDF)], undefined, SECRETARY);
    expect(calls.at(-1)).toEqual(['row', 'staff-3', 'a', 'pdf']);
    await expect(service.add([upload('a.pdf', PDF)], 'staff-1', SECRETARY)).rejects.toMatchObject({ status: 403 });
  });

  it('are what their name says, neither empty, too large nor past the teacher\'s space', async () => {
    const { service, calls } = harness();
    for (const file of [upload('virus.pdf', EXE), upload('virus.exe', EXE), upload('cours.docx', PDF), upload('page.svg', [0x3c]), upload('sans-extension', PDF)]) {
      await expect(service.add([file], undefined, TEACHER), file.name).rejects.toMatchObject({ status: 415 });
    }
    await expect(service.add([upload('vide.pdf', [])], undefined, TEACHER)).rejects.toMatchObject({ status: 400 });
    await expect(service.add([], undefined, TEACHER)).rejects.toMatchObject({ status: 400 });
    await expect(service.add([new File([new Uint8Array(TEACHER_FILE_LIMITS.fileBytes + 1)], 'gros.pdf')], undefined, TEACHER)).rejects.toMatchObject({ status: 413 });
    const full = harness({ kept: TEACHER_FILE_LIMITS.ownerBytes });
    await expect(full.service.add([upload('a.pdf', PDF)], undefined, TEACHER)).rejects.toMatchObject({ status: 413 });
    expect([...calls, ...full.calls]).toEqual([]);
    await service.add([upload('cours.docx', ZIP)], undefined, TEACHER);
    expect(calls).toHaveLength(2);
  });

  it('keep their extension when renamed, and are not found past ownership', async () => {
    const { service, calls } = harness({ rows: [{ id: 'f1', staffId: 'staff-1', name: 'a', extension: 'pdf', size: 6 }] });
    await service.rename('f1', 'Leçon 2.pdf');
    expect(calls).toEqual([['rename', 'f1', 'Leçon 2']]);
    await expect(service.rename('other', 'x')).rejects.toMatchObject({ status: 404 });
    await expect(service.remove('other')).rejects.toMatchObject({ status: 404 });
    await expect(service.read('other')).rejects.toMatchObject({ status: 404 });
    await service.remove('f1');
    expect(calls.slice(1)).toEqual([['delete row', 'f1'], ['delete file', 'f1.pdf']]);
  });

  it('are swept once no row names them, never a recent upload nor a stranger', async () => {
    const old = '2026-01-01T00:00:00Z', now = new Date('2026-01-01T02:00:00Z');
    const { service, calls } = harness({
      rows: [{ id: 'kept56789012', staffId: 'staff-1', name: 'a', extension: 'pdf', size: 6 }],
      stored: [
        { filePath: 'kept56789012.pdf', updatedAt: old }, { filePath: 'gone56789012.docx', updatedAt: old },
        { filePath: 'new456789012.pdf', updatedAt: '2026-01-01T01:30:00Z' }, { filePath: 'readme.txt', updatedAt: old },
      ],
    });
    await service.cleanup(now);
    expect(calls).toEqual([['delete file', 'gone56789012.docx']]);
  });
});

describe('a lesson written in the app', () => {
  const row = { id: 'l1', staffId: 'staff-1', name: 'Cours', extension: 'lesson' as const, size: 10, revision: 4 };
  const file = { id: 'f1', staffId: 'staff-1', name: 'a', extension: 'pdf' as const, size: 6, revision: 0 };

  it('is kept in the database alone, in its writer\'s folder', async () => {
    const { service, calls } = harness();
    await service.createLesson({ name: 'La phrase', content: LESSON as never }, TEACHER);
    expect(calls).toEqual([['row', 'staff-1', 'La phrase', 'lesson']]);
    await expect(service.createLesson({ name: 'x', staffId: 'staff-2', content: LESSON as never }, SECRETARY)).rejects.toMatchObject({ status: 403 });
  });

  it('is refused when the editor could not open it again, or it is too large', async () => {
    const { service, calls } = harness({ rows: [row] });
    const stranger = { ...LESSON, blocks: [{ id: 'x', kind: 'extension', type: 'school.unknown', version: 1, data: {} }] };
    const nul = createDocument({ language: 'fr', blocks: [] });
    for (const content of [{}, { blocks: 'no' }, stranger]) {
      await expect(service.saveLesson('l1', { content: content as never, revision: 4 }), JSON.stringify(content)).rejects.toMatchObject({ status: 400 });
    }
    await expect(service.saveLesson('l1', { content: { ...nul, more: 'x'.repeat(TEACHER_FILE_LIMITS.lessonBytes) } as never, revision: 4 })).rejects.toMatchObject({ status: 413 });
    expect(calls).toEqual([]);
  });

  it('is saved over the revision it was opened at, never over another tab\'s', async () => {
    const { service } = harness({ rows: [row] });
    expect(await service.saveLesson('l1', { content: LESSON as never, revision: 4 })).toMatchObject({ revision: 5 });
    await expect(service.saveLesson('l1', { content: LESSON as never, revision: 3 })).rejects.toMatchObject({ status: 409 });
  });

  it('and an uploaded file are never taken for one another', async () => {
    const { service, calls } = harness({ rows: [row, file] });
    await expect(service.read('l1')).rejects.toMatchObject({ status: 404 });
    await expect(service.readLesson('f1')).rejects.toMatchObject({ status: 404 });
    await expect(service.saveLesson('f1', { content: LESSON as never, revision: 0 })).rejects.toMatchObject({ status: 404 });
    expect(await service.readLesson('l1')).toMatchObject({ id: 'l1', content: LESSON });
    await service.remove('l1');
    expect(calls).toEqual([['delete row', 'l1']]);
  });
});

describe('who reaches them', () => {
  async function read(role: string, method: 'list' | 'getById') {
    const statements: Array<{ sql: string; params: unknown[] }> = [];
    const repository = new TeacherFileRepository() as any;
    repository.db = drizzle(async (sql, params) => { statements.push({ sql, params }); return { rows: [] }; });
    repository._scopeCtx = { hasActiveContext: () => true, getUser: () => ({ id: 'user-1', role }) };
    await repository[method]('f1');
    return statements[0];
  }

  it('each member of staff their own, the principal and the administrator all, families none', async () => {
    for (const method of ['list', 'getById'] as const) {
      // The secretary reads the whole school's records, but not what a teacher keeps.
      for (const role of ['teacher', 'secretary', 'accounting', 'supervisor']) {
        const own = await read(role, method);
        expect(own.sql, role).toMatch(/"user_id" = \$/u);
        expect(own.params, role).toContain('user-1');
      }
      for (const role of ['principal', 'admin']) expect((await read(role, method)).params, role).not.toContain('user-1');
      for (const role of ['parent', 'student', 'unlisted']) expect((await read(role, method)).sql, role).toMatch(/false|1 = 0/u);
    }
  });

  it('every route asks for its permission', () => {
    const asked = Object.fromEntries(getRoutes(TeacherFileController).map(({ methodName }) => [methodName,
      getGuardMetadata(TeacherFileController, methodName).map((guard: any) => guard.params).filter(Boolean)]));
    expect(asked).toEqual({
      list: ['read:teacher-files'], content: ['read:teacher-files'], add: ['create:teacher-files'],
      createLesson: ['create:teacher-files'], readLesson: ['read:teacher-files'], saveLesson: ['update:teacher-files'],
      rename: ['update:teacher-files'], remove: ['delete:teacher-files'],
    });
  });

  it('the seed and the migration give teachers, principals and the secretary the same permissions', () => {
    const file = (path: string) => readFileSync(new URL(`../../src/${path}`, import.meta.url), 'utf8');
    const seeded = JSON.parse(file('modules/seed-data/admin/rolePermissions.json')) as Array<{ roleName: string; permissions: string[] }>;
    const holders = (action: string) => seeded.filter(({ permissions }) => permissions.includes(`${action}:teacher-files`)).map(({ roleName }) => roleName).sort();
    for (const action of ['create', 'update', 'delete']) expect(holders(action), action).toEqual(['principal', 'secretary', 'teacher']);
    // The registrar opens Documents for the papers (0179), and keeps no files there.
    expect(holders('read')).toEqual(['principal', 'registrar', 'secretary', 'teacher']);
    const sql = file('database/migrations/0174_teacher_files.sql');
    expect(sql).toContain(`role."name" IN ('principal', 'teacher', 'secretary')`);
    for (const action of ['read', 'create', 'update', 'delete']) expect(sql).toContain(`'${action}:teacher-files'`);
    expect(JSON.parse(file('database/migrations/meta/_journal.json')).entries.at(-1).tag >= '0174_teacher_files').toBe(true);
  });

  it('the shared file route refuses them, and their storage takes no program or text', () => {
    expect(PRIVATE_STORAGE_NAMESPACES).toContain(TEACHER_FILES_NAMESPACE);
    const validator = new SchoolStorageValidator() as any;
    validator.config = schoolServerOptions().storage;
    for (const name of ['a.pdf', 'a.docx', 'a.xlsx', 'a.pptx', 'a.png']) expect(() => validator.resolveUploadTarget(TEACHER_FILES_NAMESPACE, name, undefined), name).not.toThrow();
    for (const name of ['a.html', 'a.txt', 'a.zip']) expect(() => validator.resolveUploadTarget(TEACHER_FILES_NAMESPACE, name, undefined), name).toThrow();
  });

  it('a file is sent private, shown only when a browser can show it, under its own name', async () => {
    const send = (extension: string) => new TeacherFileController({ read: async () => ({ file: { name: 'Leçon "1"', extension }, bytes: new Uint8Array(PDF) }) } as never).content('f1');
    const pdf = await send('pdf'), word = await send('docx');
    expect(pdf.headers.get('Cache-Control')).toBe('private, no-store');
    expect(pdf.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(pdf.headers.get('Content-Disposition')).toBe("inline; filename*=UTF-8''Le%C3%A7on%20%221%22.pdf");
    expect(word.headers.get('Content-Disposition')).toStartWith('attachment');
  });
});
