import { describe, expect, it } from 'bun:test';
import { DutyRosterValidator } from '../../src/modules/dutyRosters/DutyRosterValidator';
import { shapeRosters } from '../../src/modules/dutyRosters/DutyRosterService';
import { saveDutyRosterDto } from '../../src/modules/dutyRosters/DutyRosterDto';

// The validator's `t` has no translator outside the app, so a refusal is told
// apart by whether it throws; `test:server-i18n` covers the messages.
const groups = [{ id: 'g1', label: 'CP-CE1' }, { id: 'g2', label: 'CE2-CM1' }];
const day = (overrides: Record<string, unknown> = {}) => ({
  dayOfWeek: 'monday' as const,
  entryStart: '08:00',
  entryEnd: '08:30',
  exitStart: '15:30',
  exitEnd: '16:00',
  turns: [] as { groupId: string; staffIds: string[] }[],
  ...overrides,
});

const validator = (known: string[] = ['s1', 's2']) => new DutyRosterValidator({
  findStaffIds: async (ids: string[]) => ids.filter((id) => known.includes(id)),
  findByName: async (name: string) => (name === 'Taken' ? { id: 'r9' } : undefined),
} as any);

describe('a gate-duty roster save', () => {
  it('accepts the Primary sheet, with two people taking turns in one cell', async () => {
    const parsed = saveDutyRosterDto.parse({
      name: 'Primaire',
      groups,
      days: [day({ dayOfWeek: 'thursday', turns: [{ groupId: 'g1', staffIds: ['s1', 's2'] }] })],
    });
    expect(() => validator().ensureCells(parsed)).not.toThrow();
    await validator().ensureStaffExist(['s1', 's2']);
  });

  it('takes a watch as both times with the end later, or neither', () => {
    expect(() => validator().ensureWatch([null, null])).not.toThrow();
    expect(() => validator().ensureWatch(['08:00', null])).toThrow();
    expect(() => validator().ensureWatch(['08:30', '08:00'])).toThrow();
    expect(() => validator().ensureWatch(['08:30', '08:30'])).toThrow();
  });

  it('refuses a day twice, a cell in an unknown column, a column twice, and a person twice in a cell', () => {
    const check = (days: ReturnType<typeof day>[], columns = groups) => () => validator().ensureCells({ groups: columns, days });
    expect(check([day(), day()])).toThrow();
    expect(check([day({ turns: [{ groupId: 'nope', staffIds: ['s1'] }] })])).toThrow();
    expect(check([day({ turns: [{ groupId: 'g1', staffIds: ['s1'] }, { groupId: 'g1', staffIds: ['s2'] }] })])).toThrow();
    expect(check([day({ turns: [{ groupId: 'g1', staffIds: ['s1', 's1'] }] })])).toThrow();
    expect(check([day()], [{ id: 'g1', label: 'A' }, { id: 'g1', label: 'B' }])).toThrow();
  });

  it('refuses staff who do not exist and a name another roster of the year holds', async () => {
    await expect(validator(['s1']).ensureStaffExist(['s1', 'ghost'])).rejects.toThrow();
    await expect(validator().ensureNameFree('Taken')).rejects.toThrow();
    await expect(validator().ensureNameFree('Maternelle')).resolves.toBeUndefined();
  });

  it('caps a cell at four people and refuses badly written times', () => {
    const base = { name: 'Primaire', groups };
    expect(saveDutyRosterDto.safeParse({ ...base, days: [day({ turns: [{ groupId: 'g1', staffIds: ['a', 'b', 'c', 'd', 'e'] }] })] }).success).toBe(false);
    expect(saveDutyRosterDto.safeParse({ ...base, days: [day({ entryStart: '8h00' })] }).success).toBe(false);
    expect(saveDutyRosterDto.safeParse({ ...base, groups: [], days: [] }).success).toBe(false);
  });
});

describe('a roster as it reads', () => {
  const rosters = [{ id: 'r1', name: 'Primaire', sortOrder: 0, groups, rotationStartsOn: null }];
  const days = [
    { rosterId: 'r1', dayOfWeek: 'friday' as const, entryStart: '08:00:00', entryEnd: '08:30:00', exitStart: '12:30:00', exitEnd: '13:00:00' },
    { rosterId: 'r1', dayOfWeek: 'thursday' as const, entryStart: '08:00:00', entryEnd: '08:30:00', exitStart: null, exitEnd: null },
  ];
  const turns = [
    { rosterId: 'r1', dayOfWeek: 'thursday' as const, groupId: 'g1', position: 1, staffId: 's2', staffName: 'FARAH' },
    { rosterId: 'r1', dayOfWeek: 'thursday' as const, groupId: 'g1', position: 0, staffId: 's1', staffName: 'IMANE' },
    { rosterId: 'r1', dayOfWeek: 'thursday' as const, groupId: 'gone', position: 0, staffId: 's3', staffName: 'AIDA' },
  ];

  it('lists days in week order with HH:mm times and staff in turn order', () => {
    const [roster] = shapeRosters(rosters, days, turns, '2026-09-07', '2026-09-10');
    expect(roster.days.map((item) => item.dayOfWeek)).toEqual(['thursday', 'friday']);
    expect(roster.days[1]).toMatchObject({ entryStart: '08:00', exitStart: '12:30', exitEnd: '13:00' });
    expect(roster.days[0].turns).toHaveLength(1);
    expect(roster.days[0].turns[0].staff.map((member) => member.name)).toEqual(['IMANE', 'FARAH']);
  });

  it('puts the first person on the starting week and the second on the next, from the year start by default', () => {
    const week = (today: string) => shapeRosters(rosters, days, turns, '2026-09-07', today)[0].days[0].turns[0].onDutyThisWeek?.name;
    expect(week('2026-09-10')).toBe('IMANE');
    expect(week('2026-09-17')).toBe('FARAH');
    expect(week('2026-09-24')).toBe('IMANE');
    const [own] = shapeRosters([{ ...rosters[0], rotationStartsOn: '2026-09-14' }], days, turns, '2026-09-07', '2026-09-17');
    expect(own.rotationStartSet).toBe(true);
    expect(own.days[0].turns[0].onDutyThisWeek?.name).toBe('IMANE');
  });
});
