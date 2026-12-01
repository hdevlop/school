import { describe, expect, it } from 'bun:test';
import { filterStaffByKind, orderStaffRoster } from '@/features/Attendance/config/staffRosterOrder';

const people = [
  { id: 'c1', name: 'Zineb', role: 'teacher', teacherId: 't1', cycleIds: ['college'] },
  { id: 'p1', name: 'Amina', role: 'teacher', teacherId: 't2', cycleIds: ['primaire', 'college'] },
  { id: 'a1', name: 'Karim', role: 'secretary', teacherId: null, cycleIds: [] },
  { id: 'c2', name: 'Badr', role: 'teacher', teacherId: 't3', cycleIds: ['college', 'primaire'] },
  { id: 'n1', name: 'Nora', role: 'teacher', teacherId: 't4', cycleIds: [] },
];
const cycleOrder = ['maternelle', 'primaire', 'college'];

describe('the staff register order', () => {
  it('puts staff first, then teachers by the cycle they teach most in, collège last', () => {
    expect(orderStaffRoster(people, cycleOrder).map((person) => person.id)).toEqual(['a1', 'n1', 'p1', 'c2', 'c1']);
  });
});

describe('the staff register filters', () => {
  it('keeps teachers or the other staff', () => {
    expect(filterStaffByKind(people, { kind: 'teachers', cycleId: '' }).map((person) => person.id)).toEqual(['c1', 'p1', 'c2', 'n1']);
    expect(filterStaffByKind(people, { kind: 'staff', cycleId: '' }).map((person) => person.id)).toEqual(['a1']);
  });

  it('keeps the teachers of a cycle, whichever they teach most in', () => {
    expect(filterStaffByKind(people, { kind: '', cycleId: 'college' }).map((person) => person.id)).toEqual(['c1', 'p1', 'c2']);
    expect(filterStaffByKind(people, { kind: '', cycleId: 'primaire' }).map((person) => person.id)).toEqual(['p1', 'c2']);
  });
});
