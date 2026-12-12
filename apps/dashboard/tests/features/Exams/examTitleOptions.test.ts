import { describe, expect, it } from 'bun:test';
import { examTitleGroups, foldTitle, searchExamTitles, type ExamTitleSubject } from '@/features/Exams/config/examTitleOptions';

const subject = (id: string, name: string, parts: string[] = []): ExamTitleSubject => ({ id, name, subSubjects: parts.map((part) => ({ name: part })) });

const SUBJECTS = [
  subject('ar', 'اللغة العربية', ['القراءة', 'التعبير الشفهي', 'التعبير الكتابي', 'التراكيب', 'الشكل']),
  subject('fr', 'Langue française', ['Lecture', 'Lecture compréhension', 'Dictée']),
  subject('en', 'Anglais', ['Grammar', 'Vocabulary', 'Reading']),
  subject('isl', 'Éducation islamique'),
  subject('art', 'Éducation artistique'),
  subject('math', 'الرياضيات'),
];

const names = (search: string) => searchExamTitles(examTitleGroups(SUBJECTS, ''), search).flatMap((group) => group.names);

describe('examTitleGroups', () => {
  it('lists under each subject its parts, never the subject itself', () => {
    const [arabic] = examTitleGroups(SUBJECTS, '');
    expect(arabic).toEqual({ key: 'ar', heading: 'اللغة العربية', subjectId: 'ar', names: ['القراءة', 'التعبير الشفهي', 'التعبير الكتابي', 'التراكيب', 'الشكل'] });
  });

  it('offers a subject with no parts whole', () => {
    expect(examTitleGroups(SUBJECTS, '').find((group) => group.key === 'isl')?.names).toEqual(['Éducation islamique']);
  });

  it('keeps an exam\'s own name the lists lack first, under no subject', () => {
    const groups = examTitleGroups(SUBJECTS, 'Contrôle surprise');
    expect(groups[0]).toEqual({ key: 'current', heading: null, subjectId: null, names: ['Contrôle surprise'] });
    expect(examTitleGroups(SUBJECTS, 'Dictée')[0].key).toBe('ar');
  });
});

describe('searchExamTitles', () => {
  it('finds Arabic names anywhere in them, past the article', () => {
    expect(names('قراءة')).toEqual(['القراءة']);
    expect(names('تعبير')).toEqual(['التعبير الشفهي', 'التعبير الكتابي']);
  });

  it('ignores diacritics typed or stored, and the forms of alef, ة and ى', () => {
    expect(names('القِرَاءَة')).toEqual(['القراءة']);
    expect(names('القراءه')).toEqual(['القراءة']);
    expect(foldTitle('أإآٱا')).toBe('ااااا');
    expect(foldTitle('مستوى')).toBe(foldTitle('مستوي'));
  });

  it('ignores accents and case in French', () => {
    expect(names('education')).toEqual(['Éducation islamique', 'Éducation artistique']);
    expect(names('lect')).toEqual(['Lecture', 'Lecture compréhension']);
    expect(names('DICTEE')).toEqual(['Dictée']);
  });

  it('finds a subject\'s every name by the subject, and needs every word typed', () => {
    expect(names('anglais')).toEqual(['Grammar', 'Vocabulary', 'Reading']);
    expect(names('anglais read')).toEqual(['Reading']);
    expect(names('lecture dictée')).toEqual([]);
  });

  it('keeps only the groups with names left, under their headings', () => {
    const groups = searchExamTitles(examTitleGroups(SUBJECTS, ''), 'تعبير');
    expect(groups.map((group) => group.heading)).toEqual(['اللغة العربية']);
    expect(searchExamTitles(examTitleGroups(SUBJECTS, ''), '  ')).toHaveLength(SUBJECTS.length);
  });

  it('never changes a name it shows', () => {
    expect(names('الشكل')).toEqual(['الشكل']);
    expect(names('education')[0]).toBe('Éducation islamique');
  });
});
