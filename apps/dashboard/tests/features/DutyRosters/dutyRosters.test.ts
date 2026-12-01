import { describe, expect, it } from 'bun:test';
import { buildDutyRosterDocument, dutyColumnColor, dutySheet, type DutyRosterDocumentOptions } from '@/features/DutyRosters/utils/dutyRosterDocument';
import {
  hoursAroundSchoolDay,
  toDraft,
  visibleTurns,
  withCell,
  withHours,
  withSettings,
  withoutTurn,
} from '@/features/DutyRosters/utils/dutyRosterDraft';
import { dutyRosterCellSchema, dutyRosterHoursSchema, dutyRosterSettingsSchema, NO_STAFF } from '@/features/DutyRosters/config/dutyRosterSchemas';
import { dutyStaffItems } from '@/features/DutyRosters/config/dutyRosterOptions';
import type { DutyRoster } from '@/features/DutyRosters/types';

const t = (key: string) => key;
const hours = { entryStart: '08:00', entryEnd: '08:30', exitStart: '15:30', exitEnd: '16:00' };

// The school's Primary sheet: Thursday's first column has two teachers taking turns.
const primary: DutyRoster = {
  id: 'r1',
  name: 'Primaire',
  sortOrder: 0,
  groups: [{ id: 'g1', label: 'CP-CE1' }, { id: 'g2', label: 'CE2-CM1' }],
  rotationStartsOn: '2026-09-07',
  rotationStartSet: false,
  days: [
    { dayOfWeek: 'monday', ...hours, turns: [
      { groupId: 'g1', staff: [{ id: 's1', name: 'LOUTFI' }], onDutyThisWeek: { id: 's1', name: 'LOUTFI' } },
      { groupId: 'g2', staff: [{ id: 's2', name: 'RAFI' }], onDutyThisWeek: { id: 's2', name: 'RAFI' } },
    ] },
    { dayOfWeek: 'thursday', ...hours, turns: [
      { groupId: 'g1', staff: [{ id: 's3', name: 'IMANE' }, { id: 's4', name: 'FARAH' }], onDutyThisWeek: { id: 's3', name: 'IMANE' } },
    ] },
    { dayOfWeek: 'friday', ...hours, exitStart: '12:30', exitEnd: '13:00', turns: [] },
  ],
};

describe('editing a roster', () => {
  it('sends back what it read, keeping a start week only when the roster set one', () => {
    const draft = toDraft(primary);
    expect(draft.rotationStartsOn).toBeNull();
    expect(draft.days[1].turns).toEqual([{ groupId: 'g1', staffIds: ['s3', 's4'] }]);
    expect(toDraft({ ...primary, rotationStartSet: true }).rotationStartsOn).toBe('2026-09-07');
  });

  it('replaces one cell, and clears it with no one', () => {
    const swapped = withCell(toDraft(primary), 'thursday', 'g1', ['s4', 's3']);
    expect(swapped.days[1].turns).toEqual([{ groupId: 'g1', staffIds: ['s4', 's3'] }]);
    expect(swapped.days[0]).toEqual(toDraft(primary).days[0]);
    expect(withCell(toDraft(primary), 'monday', 'g2', []).days[0].turns).toEqual([{ groupId: 'g1', staffIds: ['s1'] }]);
  });

  it("changes one day's hours, or every day's", () => {
    const later = { entryStart: '07:45', entryEnd: '08:15', exitStart: null, exitEnd: null };
    const one = withHours(toDraft(primary), 'friday', later);
    expect(one.days.map((day) => day.entryStart)).toEqual(['08:00', '08:00', '07:45']);
    const all = withHours(toDraft(primary), 'friday', later, true);
    expect(all.days.every((day) => day.entryStart === '07:45' && day.exitEnd === null)).toBe(true);
    expect(all.days[1].turns).toHaveLength(1);
  });

  it('keeps kept days, gives new ones the hours of a kept one, and drops a removed column with its cells', () => {
    const next = withSettings(toDraft(primary), {
      name: 'Primary',
      groups: [{ id: 'g2', label: 'CE2-CM1' }],
      rotationStartsOn: '2026-09-14',
      days: ['wednesday', 'monday', 'thursday'],
    });
    expect(next.days.map((day) => day.dayOfWeek)).toEqual(['monday', 'wednesday', 'thursday']);
    expect(next.days[1]).toMatchObject({ ...hours, turns: [] });
    expect(next.days[0].turns).toEqual([{ groupId: 'g2', staffIds: ['s2'] }]);
    expect(next.days[2].turns).toEqual([]);
    expect(next.rotationStartsOn).toBe('2026-09-14');
  });

  it('watches the half hour either side of the school day by default', () => {
    expect(hoursAroundSchoolDay('08:30', '15:30')).toEqual({ entryStart: '08:00', entryEnd: '08:30', exitStart: '15:30', exitEnd: '16:00' });
    expect(hoursAroundSchoolDay(null, undefined)).toEqual({ entryStart: null, entryEnd: null, exitStart: null, exitEnd: null });
  });

  it('shows week selects up to the last filled one and one more', () => {
    expect(visibleTurns([NO_STAFF, NO_STAFF, NO_STAFF, NO_STAFF])).toBe(1);
    expect(visibleTurns(['s1', NO_STAFF, NO_STAFF, NO_STAFF])).toBe(2);
    expect(visibleTurns([NO_STAFF, 's2', NO_STAFF, NO_STAFF])).toBe(3);
    expect(visibleTurns(['s1', 's2', 's3', 's4'])).toBe(4);
  });

  it('take a person out of a cell, moving the later weeks up', () => {
    expect(withoutTurn(['s1', 's2', 's3', NO_STAFF], 1)).toEqual(['s1', 's3', NO_STAFF, NO_STAFF]);
    expect(withoutTurn(['s1', NO_STAFF, NO_STAFF, NO_STAFF], 0)).toEqual([NO_STAFF, NO_STAFF, NO_STAFF, NO_STAFF]);
    expect(withoutTurn(['s1', 's2'], 5)).toEqual(['s1', 's2']);
  });
});

describe('roster forms', () => {
  it('take a watch as both times with the end later, or neither', () => {
    const schema = dutyRosterHoursSchema(t);
    expect(schema.safeParse({ ...hours, everyDay: false }).success).toBe(true);
    expect(schema.safeParse({ entryStart: '', entryEnd: '', exitStart: '', exitEnd: '', everyDay: false }).success).toBe(true);
    expect(schema.safeParse({ ...hours, entryEnd: '', everyDay: false }).success).toBe(false);
    expect(schema.safeParse({ ...hours, exitEnd: '15:00', everyDay: false }).success).toBe(false);
  });

  it('refuse the same person for two weeks of a cell, and two columns of one name', () => {
    expect(dutyRosterCellSchema(t).safeParse({ turns: ['s1', 's2', NO_STAFF, NO_STAFF] }).success).toBe(true);
    expect(dutyRosterCellSchema(t).safeParse({ turns: ['s1', 's1', NO_STAFF, NO_STAFF] }).success).toBe(false);
    const settings = { name: 'Primaire', rotationStartsOn: '', days: ['monday'] };
    expect(dutyRosterSettingsSchema(t).safeParse({ ...settings, groups: [{ id: 'a', label: 'CP' }, { id: 'b', label: 'cp ' }] }).success).toBe(false);
    expect(dutyRosterSettingsSchema(t).safeParse({ ...settings, groups: [] }).success).toBe(false);
  });

  it('offer nobody, active staff, and anyone the cell already holds who is no longer active', () => {
    const items = dutyStaffItems(t, [{ staffId: 's1', staffName: 'LOUTFI' }], [{ id: 's1', name: 'LOUTFI' }, { id: 'old', name: 'GONE' }]);
    expect(items.map((item) => item.value)).toEqual([NO_STAFF, 's1', 'old']);
  });
});

describe('the printed roster', () => {
  const options: DutyRosterDocumentOptions = {
    letterhead: {
      language: 'fr',
      school: { name: 'École <Test>', logo: 'javascript:alert(1)', contact: ['Rue 1'] },
      date: '01/12/2026',
      details: [{ label: 'Année scolaire', value: '2026-2027' }],
      assetOrigin: 'https://school.example',
      accent: { color: '#d64e57', foreground: '#ffffff' },
    },
    title: (roster) => `Gardes · ${roster.name}`,
    dayHeader: 'Jours',
    entryHeader: 'Entrée',
    exitHeader: 'Sortie',
    dayLabel: (day) => ({ monday: 'Lundi', tuesday: 'Mardi', thursday: 'Jeudi', friday: 'Vendredi' } as Record<string, string>)[day] ?? day,
    note: () => 'Les noms séparés par « / » se relaient.',
  };

  it('prints each column, both watches, and alternating names side by side', () => {
    const html = buildDutyRosterDocument([primary], options);
    expect(html).toContain('<th scope="col"><bdi>CP-CE1</bdi></th>');
    expect(html).toContain('08:00 – 08:30');
    expect(html).toContain('12:30 – 13:00');
    expect(html).toContain('<bdi>IMANE</bdi><span class="slash"> / </span><bdi>FARAH</bdi>');
    expect(html).toContain('se relaient');
    // The timetable's navy header, and its palette in column order for filled cells.
    expect(html).toContain('background:#2c4a7a');
    expect(html).toContain('style="background:#dcf2e1;color:#2b7a3d"><span class="names"><bdi>IMANE</bdi>');
  });

  it('states every day its own hours in the day column, so a Friday morning only reads as such', () => {
    const { hoursOf } = dutySheet([primary]);
    expect(hoursOf('monday')).toMatchObject({ entry: '08:00 – 08:30', exit: '15:30 – 16:00' });
    expect(hoursOf('friday')).toMatchObject({ entry: '08:00 – 08:30', exit: '12:30 – 13:00' });
    // One cycle never disagrees with its own day column.
    expect(primary.days.map((day) => hoursOf(day.dayOfWeek).tagsFor(day))).toEqual(primary.days.map(() => ({ entry: null, exit: null })));
    const html = buildDutyRosterDocument([primary], options);
    expect(html).toContain('<th scope="row" class="day"><div class="dayrow"><span class="name">Vendredi</span><span class="watches"><span class="watch"><span class="label">Entrée</span> <span dir="ltr">08:00 – 08:30</span></span><span class="watch"><span class="label">Sortie</span> <span dir="ltr">12:30 – 13:00</span></span></span></div></th>');
    expect(html.match(/08:00 – 08:30/g)).toHaveLength(3);
    expect(html).not.toContain('class="tag"');
  });

  it('shows "—" for a day with no watch', () => {
    const quiet = { ...primary, days: [{ ...primary.days[0], exitStart: null, exitEnd: null }] };
    expect(dutySheet([quiet]).hoursOf('monday').exit).toBe('—');
  });

  it('prints each cycle on its own landscape page, opening with the school letterhead', () => {
    const nursery: DutyRoster = {
      ...primary, id: 'r2', name: 'Maternelle', groups: [{ id: 'm1', label: 'Éducatrices' }],
      days: [{ dayOfWeek: 'tuesday', ...hours, turns: [{ groupId: 'm1', staff: [{ id: 's9', name: 'SALMA' }], onDutyThisWeek: { id: 's9', name: 'SALMA' } }] }],
    };
    const html = buildDutyRosterDocument([nursery, primary], { ...options, note: () => null });
    expect(html.match(/class="roster-page"/g)).toHaveLength(2);
    expect(html.match(/<header class="top">/g)).toHaveLength(2);
    expect(html).toContain('<h2>Gardes · Maternelle</h2>');
    expect(html).toContain('<h2>Gardes · Primaire</h2>');
    expect(html).toContain('<dt>Année scolaire</dt><dd><bdi>2026-2027</bdi></dd>');
    expect(html).toContain('@page{size:A4 landscape;');
    expect(html).toContain('<th scope="colgroup" colspan="1" class="cycle"><bdi>Maternelle</bdi>');
    // Each table lists only its own days: the nursery's Tuesday, Primary's three.
    expect(html.match(/<span class="name">Mardi<\/span>/g)).toHaveLength(1);
    expect(html.match(/<span class="name">Lundi<\/span>/g)).toHaveLength(1);
    expect(html).not.toContain('class="note"');
  });

  it('lets each cycle keep its own half day: Wednesday noon for one, Friday noon for another', () => {
    const week = (halfDay: 'wednesday' | 'friday') => (['monday', 'tuesday', 'wednesday', 'thursday', 'friday'] as const)
      .map((dayOfWeek) => ({ dayOfWeek, ...hours, ...(dayOfWeek === halfDay ? { exitStart: '12:00', exitEnd: '12:30' } : {}), turns: [] }));
    const nursery: DutyRoster = { ...primary, id: 'r2', name: 'Maternelle', groups: [{ id: 'm1', label: 'Éducatrices' }], days: week('wednesday') };
    const school: DutyRoster = { ...primary, days: week('friday') };
    expect(dutySheet([nursery]).hoursOf('wednesday').exit).toBe('12:00 – 12:30');
    expect(dutySheet([school]).hoursOf('wednesday').exit).toBe('15:30 – 16:00');
    expect(dutySheet([school]).hoursOf('friday').exit).toBe('12:00 – 12:30');
    const html = buildDutyRosterDocument([nursery, school], options);
    expect(html.match(/<span class="label">Sortie<\/span> <span dir="ltr">12:00 – 12:30<\/span>/g)).toHaveLength(2);
  });

  it('puts several cycles on one sheet with colors running on, tagging one that keeps other hours that day', () => {
    const nursery: DutyRoster = { ...primary, id: 'r2', name: 'Maternelle', groups: [{ id: 'm1', label: 'Éducatrices' }],
      days: [{ dayOfWeek: 'friday', ...hours, turns: [] }] };
    const { days, blocks, columnCount, hoursOf } = dutySheet([nursery, primary]);
    expect(days).toEqual(['monday', 'thursday', 'friday']);
    expect(columnCount).toBe(3);
    expect(blocks[1].columns.map(({ color }) => color)).toEqual([dutyColumnColor(1), dutyColumnColor(2)]);
    // Friday: the nursery stays till 16:00 and Primary leaves at 13:00; a tie goes to the first cycle.
    expect(hoursOf('friday').exit).toBe('15:30 – 16:00');
    expect(hoursOf('friday').tagsFor(primary.days[2]).exit).toBe('12:30 – 13:00');
  });


  it('escapes names and refuses an unsafe logo, and sets Arabic right to left', () => {
    const html = buildDutyRosterDocument([{ ...primary, name: '<b>x</b>' }], options);
    expect(html).toContain('École &lt;Test&gt;');
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(html).not.toContain('javascript:');
    expect(buildDutyRosterDocument([primary], { ...options, letterhead: { ...options.letterhead, language: 'ar' } })).toContain('dir="rtl"');
  });
});
