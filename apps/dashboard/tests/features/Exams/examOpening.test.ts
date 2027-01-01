import { describe, expect, it } from 'bun:test';
import { examOpening, finalExamKey } from '@/features/Exams/planning/examOpening';

const classes = [{ id: 'cp', name: 'CP' }, { id: 'ce6', name: 'CE6' }, { id: '1ac', name: '1AC' }, { id: '3ac', name: '3AC' }];

describe('opening an exam from the class Planning shows', () => {
  it('opens the local and June exams for the class picked, never the other level', () => {
    const ce6 = examOpening(classes, { classId: 'ce6', control: null });
    expect(ce6).toMatchObject({ certificate: true, level: 'CE6', certificateClassIds: ['ce6'], controlClassIds: ['ce6'], pickCertificateClasses: false });
    expect(finalExamKey(ce6.level)).toBe('examPlanning.finalExam.provincial');
    const ac3 = examOpening(classes, { classId: '3ac', control: null });
    expect(ac3).toMatchObject({ certificate: true, level: '3AC', certificateClassIds: ['3ac'] });
    expect(finalExamKey(ac3.level)).toBe('examPlanning.finalExam.regional');
  });

  it('opens a Contrôle only for any other class, already ticked, or for all classes', () => {
    expect(examOpening(classes, { classId: 'cp', control: null })).toMatchObject({ certificate: false, level: null, controlClassIds: ['cp'], certificateClassIds: [] });
    expect(examOpening(classes, { classId: null, control: null })).toMatchObject({ certificate: false, controlClassIds: [], certificateClassIds: [] });
  });

  it('changes an exam by its own classes, whichever class is shown', () => {
    // Saved for both levels: its classes are shown, so one can be taken out.
    const both = examOpening(classes, { classId: 'ce6', control: { classIds: ['ce6', '3ac'] } });
    expect(both).toMatchObject({ certificate: true, level: null, certificateClassIds: ['ce6', '3ac'], sitting: ['ce6', '3ac'], pickCertificateClasses: true });
    expect(finalExamKey(both.level)).toBe('examPlanning.finalExam.name');
    expect(examOpening(classes, { classId: null, control: { classIds: ['3ac'] } })).toMatchObject({ certificate: true, level: '3AC', pickCertificateClasses: false });
    // A Contrôle other classes sit stays one: turning it local would drop them.
    expect(examOpening(classes, { classId: 'ce6', control: { classIds: ['cp', 'ce6'] } })).toMatchObject({ certificate: false, controlClassIds: ['cp', 'ce6'] });
  });
});
