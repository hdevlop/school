import { describe, expect, it } from 'bun:test';
import type { TeacherFile } from '@sms/contracts';
import { NO_FOLDER, openFolder } from '@/shared/folderTree';
import { createTeacherFileNameSchema } from '@/features/TeacherFiles/config/teacherFileSchemas';
import { DOCUMENT_KINDS, documentEntries, documentFolder, documentLevels, fileRefusal } from '@/features/TeacherFiles/config/teacherFolders';

const exam = (id: string, teacher: string | null, extra = {}) => ({
  id, title: id, date: '2026-10-01', hasPaper: true, class: { id: 'ce1', name: 'CE1' }, teacher: teacher ? { id: teacher, name: teacher } : null, ...extra,
}) as never;
const file = (id: string, staffId: string, ownerName = staffId): TeacherFile => ({ id, staffId, ownerName, name: id, extension: 'pdf', size: 1, revision: 0, createdAt: null });
const kinds = DOCUMENT_KINDS.map((key) => ({ key, label: key }));
const teachers = [{ key: 's-sara', label: 'Sara' }, { key: 's-omar', label: 'Omar' }];
const staffOf = new Map([['sara', 's-sara'], ['omar', 's-omar']]);

const entries = documentEntries({
  exams: [
    exam('e1', 'sara'), exam('e2', 'sara', { date: '2026-11-01' }), exam('blank', 'sara', { hasPaper: false }), exam('unassigned', null),
    // One Planning exam, taught by two teachers in two sections.
    exam('p1', 'sara', { planningEntryId: 'plan' }), exam('p2', 'sara', { planningEntryId: 'plan' }), exam('p3', 'omar', { planningEntryId: 'plan' }),
  ],
  assessments: [exam('a1', 'sara', { class: null }), exam('a-blank', 'sara', { hasPaper: false })],
  files: [file('cours', 's-sara')],
  staffOf,
});
const open = (path: string[], byTeacher = true) => openFolder(entries, documentLevels({ teachers: byTeacher ? teachers : null, kinds }), path, 'None');

describe('each teacher\'s documents', () => {
  it('lists every teacher, then always their three folders, in order', () => {
    expect(open([]).folders.map(({ key }) => key)).toEqual(['s-sara', 's-omar']);
    expect(open(['s-sara']).folders.map(({ key }) => key)).toEqual(['exams', 'assessments', 'other']);
    expect(open(['s-omar']).folders).toEqual([
      { key: 'exams', label: 'exams', count: 1 }, { key: 'assessments', label: 'assessments', count: 0 }, { key: 'other', label: 'other', count: 0 },
    ]);
    // An empty folder opens too.
    expect(open(['s-omar', 'other'])).toMatchObject({ trail: [{ key: 's-omar' }, { key: 'other' }], folders: [], files: [] });
  });

  it('opens a teacher\'s own straight on the three folders', () => {
    const own = documentEntries({ exams: [], assessments: [], files: [], staffOf: null });
    expect(openFolder(own, documentLevels({ teachers: null, kinds }), [], 'None').folders.map(({ key }) => key)).toEqual([...DOCUMENT_KINDS]);
  });

  it('gives the secretary a folder once she keeps a file, and in her own every paper she may see once', () => {
    const levels = documentLevels({ teachers, kinds });
    const all = documentEntries({ exams: [], assessments: [], files: [file('lettre', 's-nadia', 'Nadia')], staffOf });
    expect(openFolder(all, levels, [], 'None').folders.map(({ label }) => label)).toEqual(['Sara', 'Omar', 'Nadia']);
    const planned = ['sara', 'omar'].map((teacher, index) => exam(`p${index}`, teacher, { planningEntryId: 'plan', hasPaper: true }));
    const own = documentEntries({ exams: planned, assessments: [], files: [], staffOf: null });
    expect(own.map(({ id }) => id)).toEqual(['exams:p0']);
  });

  it('gives the registrar, who keeps no files, the school\'s written papers by class', () => {
    const papers = documentEntries({
      exams: [exam('e1', 'sara'), exam('e2', null), exam('blank', 'omar', { hasPaper: false })],
      assessments: [exam('a-blank', 'sara', { hasPaper: false })], files: [], staffOf: null,
    });
    const levels = documentLevels({ teachers: null, kinds: kinds.filter(({ key }) => key !== 'other') });
    expect(openFolder(papers, levels, [], 'None').folders.map(({ key, count }) => [key, count])).toEqual([['exams', 2], ['assessments', 0]]);
    expect(openFolder(papers, levels, ['exams', 'ce1'], 'None').files.map(({ id }) => id)).toEqual(['exams:e1', 'exams:e2']);
  });

  it('files papers by class, latest first, one for a Planning exam, and none still blank', () => {
    expect(open(['s-sara', 'exams']).folders).toEqual([{ key: 'ce1', label: 'CE1', count: 3 }]);
    expect(open(['s-sara', 'exams', 'ce1']).files.map(({ id }) => id)).toEqual(['exams:e2', 'exams:e1', 'exams:p1']);
    expect(open(['s-omar', 'exams', 'ce1']).files.map(({ id }) => id)).toEqual(['exams:p3']);
    expect(open(['s-sara', 'assessments']).folders.map(({ key }) => key)).toEqual([NO_FOLDER]);
  });

  it('keeps the teacher\'s own files in Divers itself', () => {
    const { folders, files } = open(['s-sara', 'other']);
    expect(folders).toEqual([]);
    expect(files.map(({ id }) => id)).toEqual(['other:cours']);
  });

  it('reads a path as whose folder, of what kind, for which class', () => {
    expect(documentFolder(['sara', 'exams', 'ce1'], true)).toEqual({ ownerId: 'sara', kind: 'exams', classId: 'ce1' });
    expect(documentFolder(['assessments', NO_FOLDER], false)).toEqual({ ownerId: undefined, kind: 'assessments', classId: undefined });
    expect(documentFolder([], true)).toEqual({ ownerId: undefined, kind: undefined, classId: undefined });
  });

  it('refuses before sending what the server would', () => {
    expect(fileRefusal({ name: 'cours.DOCX', size: 10 })).toBeNull();
    expect(fileRefusal({ name: 'film.mp4', size: 10 })).toBe('type');
    expect(fileRefusal({ name: 'cours.pdf', size: 0 })).toBe('empty');
    expect(fileRefusal({ name: 'cours.pdf', size: 11 * 1024 * 1024 })).toBe('tooLarge');
  });

  it('asks for a name that leaves something to read', () => {
    const schema = createTeacherFileNameSchema((key) => key);
    expect(schema.safeParse({ name: 'Leçon 1' }).success).toBe(true);
    for (const name of ['', '  ', '???']) expect(schema.safeParse({ name }).success, name).toBe(false);
  });
});
