import { describe, expect, it } from 'bun:test';
import type { ExamPlanningEntry } from '@sms/contracts';
import { buildConvocations, convocationDays, convocationGaps, convocationSubject } from '@/features/Exams/planning/convocation';

const exam = (subject: string, date: string, startTime?: string, endTime?: string): ExamPlanningEntry =>
  ({ id: `${subject}-${date}`, subject, date, lessons: [], startTime, endTime });
// The school's January 2026 timetable, typed in no order.
const entries = [
  exam('Anglais', '2027-01-19', '14:15', '15:15'), exam('Histoire-géographie', '2027-01-19', '10:45', '12:00'),
  exam('العربية', '2027-01-18', '08:30', '10:30'), exam('Physique-chimie', '2027-01-18', '10:45', '11:45'),
  exam('Français', '2027-01-18', '12:20', '14:20'), exam('Éducation islamique', '2027-01-18', '14:30', '15:30'),
  exam('Mathématiques', '2027-01-19', '08:30', '10:30'), exam('Sciences de la vie et de la Terre', '2027-01-19', '13:00', '14:00'),
];
const subjects = [{ name: 'Histoire-géographie', nameAr: 'الاجتماعيات' }, { name: 'العربية', nameAr: 'اللغة العربية' }, { name: 'Anglais', nameAr: null }];
const options = { schoolName: 'School <i>', schoolLogo: '/uploads/logo.png', assetOrigin: 'https://school.test', subjects };

describe('the local exam timetable', () => {
  it('puts each day in order, before and after noon', () => {
    expect(convocationDays(entries).map(day => [day.date, day.morning.map(item => item.subject), day.afternoon.map(item => item.subject)])).toEqual([
      ['2027-01-18', ['العربية', 'Physique-chimie'], ['Français', 'Éducation islamique']],
      ['2027-01-19', ['Mathématiques', 'Histoire-géographie'], ['Sciences de la vie et de la Terre', 'Anglais']],
    ]);
  });
  it('names the exams it cannot place', () => {
    const waiting = { ...exam('Arts', '2027-01-18', '08:00', '09:00'), toPlace: true as const };
    expect(convocationGaps([...entries, exam('Sport', '2027-01-18'), waiting]).map(item => item.subject)).toEqual(['Sport', 'Arts']);
  });
  it('names subjects in Arabic: School’s name, else the ministry’s, else as typed', () => {
    expect(['Histoire-géographie', 'العربية', 'Anglais', 'Physique-chimie', 'الإملاء', 'Lexique'].map(name => convocationSubject(name, subjects)))
      .toEqual(['الاجتماعيات', 'اللغة العربية', 'اللغة الإنجليزية', 'العلوم الفيزيائية', 'الإملاء', 'Lexique']);
    // One subject under its two French names, « Éveil scientifique » today.
    expect(['Éveil scientifique', 'eveil scientifique', 'Activité scientifique'].map(name => convocationSubject(name))).toEqual(Array(3).fill('النشاط العلمي'));
  });
});

describe('the convocations', () => {
  const html = buildConvocations([{ number: 1, code: 'F170', fullName: 'حمديفي عادل' }, { number: 2, code: 'F<b>', fullName: 'ا ب' }], entries, options);
  it('gives each student a page with their number and the same timetable', () => {
    expect(html.match(/<main class="exam-paper">/g)).toHaveLength(2);
    expect(html).toContain('<dt>رقم الامتحان:</dt><dd>1</dd>');
    expect(html).toContain('<dt>رقم الامتحان:</dt><dd>2</dd>');
    for (const text of ['حمديفي عادل', 'F170', 'الامتحان الموحد على صعيد المؤسسة', 'Examen normalisé local', 'Session : Janvier 2027', 'الاثنين<br><bdi dir="ltr">2027/01/18', 'الثلاثاء<br><bdi dir="ltr">2027/01/19']) expect(html).toContain(text);
  });
  it('opens with the ministry on the right and the school on the left', () => {
    const [ministry, title, logo] = ['/images/massar/ministry.png', 'الامتحان الموحد على صعيد', '/uploads/logo.png'].map(text => html.indexOf(text));
    expect(ministry).toBeGreaterThan(0); expect(title).toBeGreaterThan(ministry); expect(logo).toBeGreaterThan(title);
  });
  it('prints data as text and leaves the shorter half-day empty', () => {
    expect(html).toContain('F&lt;b&gt;');
    const short = buildConvocations([{ number: 1, code: 'x', fullName: 'x' }], entries.slice(2, 5), { ...options, schoolLogo: 'javascript:alert(1)' });
    expect(short).toContain('<td></td><td></td><td></td></tr>');
    expect(short).not.toContain('javascript:');
    expect(short).toContain('School &lt;i&gt;');
  });
});
