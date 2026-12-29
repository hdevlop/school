import { describe, expect, it, mock } from 'bun:test';
import { readFileSync } from 'node:fs';
import { schoolSubjectsData, schoolSubjectsForLevels } from '@sms/contracts/subjects';
import { SubjectRepository } from '../../src/modules/subjects/SubjectRepository';
import { SubjectService } from '../../src/modules/subjects/SubjectService';
import { SubjectValidator } from '../../src/modules/subjects/SubjectValidator';

type SubjectRecord = typeof schoolSubjectsData[number];

// A subject row as stored: the catalogue's sub-subjects live in their own table.
const stored = ({ subSubjects: _parts, ...subject }: SubjectRecord) => subject;

function subjectSeed(initial: SubjectRecord[] = []) {
  const rows = new Map(initial.map(subject => [subject.id, stored(subject)]));
  const parts: Array<{ subjectId: string; name: string }> = [];
  const repository = {
    getByCode: mock(async (code: string) => [...rows.values()].find(subject => subject.code.toUpperCase() === code)),
    // As the repository reads it: with its sub-subjects.
    getById: async (id: string) => rows.has(id) ? { ...rows.get(id)!, subSubjects: [] } : undefined,
    allNames: async () => ({ subjects: [...rows.values()].map(({ id, name }) => ({ id, name })), subSubjects: parts.map((part, index) => ({ id: `p${index}`, ...part })) }),
    addSubSubjects: mock(async (items: Array<{ subjectId: string; name: string }>) => { parts.push(...items); }),
    create: mock(async (data: SubjectRecord) => {
      rows.set(data.id, { ...data });
      return rows.get(data.id)!;
    }),
    update: mock(async (id: string, data: Partial<SubjectRecord>) => {
      rows.set(id, { ...rows.get(id)!, ...data });
      return rows.get(id)!;
    }),
  };
  const typedRepository = repository as unknown as SubjectRepository;
  return {
    rows, parts, repository,
    service: new SubjectService(typedRepository, new SubjectValidator(typedRepository), { followSubjects: async () => {} } as any),
  };
}

describe('subject seeding without changing historical references', () => {
  it('creates missing subjects and becomes a no-op on repeat runs', async () => {
    const { service, rows, repository } = subjectSeed();
    const defaults = schoolSubjectsForLevels(['Primaire']);
    expect(await service.seedDemoSubjects(defaults)).toHaveLength(defaults.length);
    expect(await service.seedDemoSubjects(defaults)).toEqual([]);
    // A created subject without an Arabic name stores none (null).
    expect([...rows.values()]).toEqual(defaults.map(stored).map(row => ({ ...row, nameAr: row.nameAr ?? null })));
    expect(repository.create).toHaveBeenCalledTimes(defaults.length);
    expect(repository.update).not.toHaveBeenCalled();
  });

  it.each([
    { code: 'SCI', name: 'Activité scientifique', nameAr: 'النشاط العلمي', description: 'Éveil scientifique au primaire : observation, expérimentation, vivant, matière et environnement' },
    { code: 'PHY', name: 'Physique', description: 'Physique et chimie, mécanique, électricité et thermodynamique' },
    { code: 'SVT', name: 'Sciences de la Vie et de la Terre', description: 'Biologie, géologie, écologie et sciences naturelles' },
    { code: 'ENG', name: 'English', description: 'English language and literature' },
    { code: 'PE', name: 'Éducation Physique', description: 'Sport et éducation physique' },
  ])('upgrades the untouched $code label in place, keeping its existing ID', async old => {
    const current = schoolSubjectsData.find(subject => subject.code === old.code)!;
    const { service, rows, repository } = subjectSeed([{ ...old, id: 'existing-subject-id' }]);
    expect(await service.seedDemoSubjects([current])).toEqual([]);
    expect(rows.get('existing-subject-id')).toEqual({ ...stored(current), id: 'existing-subject-id' });
    expect(repository.create).not.toHaveBeenCalled();
    expect(repository.update).toHaveBeenCalledTimes(1);
    await service.seedDemoSubjects([current]);
    expect(repository.update).toHaveBeenCalledTimes(1);
  });

  it('preserves customized names and descriptions, including legacy subjects', async () => {
    const physics = schoolSubjectsData.find(subject => subject.code === 'PHY')!;
    const sport = schoolSubjectsData.find(subject => subject.code === 'PE')!;
    const custom = [
      { ...physics, id: 'custom-physics', name: 'Sciences physiques bilingues' },
      { ...sport, id: 'custom-sport', name: 'Éducation Physique', description: 'Programme de notre école' },
      schoolSubjectsData.find(subject => subject.code === 'HIST')!,
      schoolSubjectsData.find(subject => subject.code === 'GEO')!,
    ];
    const { service, rows, repository } = subjectSeed(custom);
    await service.seedDemoSubjects(schoolSubjectsForLevels(['Collège']));
    for (const subject of custom) expect(rows.get(subject.id)).toEqual(stored(subject));
    expect(repository.update).not.toHaveBeenCalled();
    expect(rows.get('custom-physics')?.id).toBe('custom-physics');
  });

  it('does not use legacy reconciliation to install a custom seed label', async () => {
    const original = {
      id: 'old-english', code: 'ENG', name: 'English', description: 'English language and literature',
    };
    const { service, rows, repository } = subjectSeed([original]);
    await service.seedDemoSubjects([{ ...original, name: 'Custom English course' }]);
    expect(rows.get(original.id)).toEqual(original);
    expect(repository.update).not.toHaveBeenCalled();
  });

  it('normalizes codes when recognizing existing defaults', async () => {
    const current = schoolSubjectsData.find(subject => subject.code === 'EI')!;
    const { service, repository } = subjectSeed([current]);
    expect(await service.seedDemoSubjects([{ ...current, code: ' ei ' }])).toEqual([]);
    expect(repository.create).not.toHaveBeenCalled();
  });

  it('propagates read, insert and update failures instead of reporting successful skips', async () => {
    const current = schoolSubjectsData.find(subject => subject.code === 'ENG')!;
    const failure = new Error('database unavailable');
    const read = subjectSeed();
    read.repository.getByCode.mockImplementation(async () => { throw failure; });
    await expect(read.service.seedDemoSubjects([current])).rejects.toBe(failure);
    const insert = subjectSeed();
    insert.repository.create.mockImplementation(async () => { throw failure; });
    await expect(insert.service.seedDemoSubjects([current])).rejects.toBe(failure);
    const update = subjectSeed([{ ...current, name: 'English', description: 'English language and literature' }]);
    update.repository.update.mockImplementation(async () => { throw failure; });
    await expect(update.service.seedDemoSubjects([current])).rejects.toBe(failure);
  });

  it('adds the catalogue sub-subjects once, leaving a name the school put elsewhere where it is', async () => {
    const french = schoolSubjectsData.find(subject => subject.code === 'FR')!;
    const arabic = schoolSubjectsData.find(subject => subject.code === 'AR')!;
    const { service, parts } = subjectSeed([arabic]);
    // The school already filed "Dictée" under العربية.
    parts.push({ subjectId: arabic.id, name: 'dictee' });
    await service.seedDemoSubjects([french, arabic]);
    const frenchParts = parts.filter(part => part.subjectId === french.id).map(part => part.name);
    expect(frenchParts).toEqual(french.subSubjects!.filter(name => name !== 'Dictée'));
    expect(parts.filter(part => part.subjectId === arabic.id)).toHaveLength(arabic.subSubjects!.length + 1);
    const count = parts.length;
    await service.seedDemoSubjects([french, arabic]);
    expect(parts).toHaveLength(count);
  });
});

describe('« Éveil scientifique » in a school already set up (migration 0177)', () => {
  const migration = readFileSync(new URL('../../src/database/migrations/0177_eveil_scientifique.sql', import.meta.url), 'utf8');

  it('takes the catalogue’s name in every place that keeps it, a published paper’s copy too', () => {
    expect(migration).toContain(`SET "name" = '${schoolSubjectsData.find(subject => subject.code === 'SCI')!.name}'`);
    for (const table of ['subjects', 'exam_planning', 'exams', 'assessments', 'exam_question_bank', 'homework']) expect(migration).toContain(`UPDATE "${table}" SET`);
    expect(migration.match(/"published_paper" = pg_temp\.science_paper/gu)).toHaveLength(2);
  });

  it('touches nothing in a school that keeps both names', () => {
    const updates = migration.split('--> statement-breakpoint').filter(statement => /^\s*(?:--.*\n)*\s*UPDATE/mu.test(statement));
    expect(updates).toHaveLength(6);
    for (const update of updates) expect(update).toContain('NOT EXISTS (SELECT 1 FROM "subjects"');
  });
});
