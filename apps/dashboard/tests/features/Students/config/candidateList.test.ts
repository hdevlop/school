import { describe, expect, it } from 'bun:test';
import { buildCandidateList, candidateRowHeight, candidateSession, candidatesToCheck, examCandidates, splitCandidateName } from '@/features/Students/config/candidateList';

const student = (studentCode: string, massarName: string | null, arabicName: string | null, extra = {}) =>
  ({ studentCode, massarName, arabicName, name: 'Latin Name', dateOfBirth: '2012-01-25', class: { name: '3AC' }, ...extra });

const options = {
  letterhead: {
    academy: 'الدار البيضاء  - سطات', direction: 'عمالة مقاطعات سيدي البرنوصي', schoolName: 'المؤسسة النموذجية',
    levels: [{ code: '2APIC', label: 'الثانية إعدادي مسار دولي' }, { code: '3APIC', label: 'الثالثة إعدادي مسار دولي' }],
  },
  schoolName: 'School', schoolLogo: '/uploads/logo.png', academicYear: '2026-2027', assetOrigin: 'https://school.test',
};

describe('candidate name', () => {
  it('ends the surname where School turns the name around', () => {
    expect(splitCandidateName('ابو الحسين محمد علي', 'محمد علي ابو الحسين')).toEqual({ surname: 'ابو الحسين', firstName: 'محمد علي' });
    expect(splitCandidateName('كواي  محمد ريان', 'محمد ريان كواي')).toEqual({ surname: 'كواي', firstName: 'محمد ريان' });
    expect(splitCandidateName('بن لحمام عمران', 'عمران بن لحمام')).toEqual({ surname: 'بن لحمام', firstName: 'عمران' });
  });
  it('reads letters typed either way as the same, and prints the Massar spelling', () => {
    expect(splitCandidateName('بن علي أمينة', 'امينه بن على')).toEqual({ surname: 'بن علي', firstName: 'أمينة' });
  });
  it('needs no second name for two words', () => {
    expect(splitCandidateName('حمديفي عادل', null)).toEqual({ surname: 'حمديفي', firstName: 'عادل' });
  });
  it('does not guess', () => {
    expect(splitCandidateName('بن علي أمينة', 'بن علي أمينة')).toBeNull();
    expect(splitCandidateName('محمد محمد محمد', 'محمد محمد محمد')).toBeNull();
    expect(splitCandidateName(null, 'أمينة بن علي')).toBeNull();
  });
});

describe('candidates', () => {
  it('lists every active 3AC student once, by Massar code, whatever the section', () => {
    const list = examCandidates([
      student('F182', 'ب ب', null, { section: { name: 'B' } }), student('F170', 'ا ا', null),
      student('F100', 'ج ج', null, { class: { name: '2AC' } }), student('F175', 'د د', null, { class: { name: '3APIC' } }),
      student('F101', 'ه ه', null, { enrollment: { status: 'transferred' } }),
    ]);
    expect(list.map(item => item.code)).toEqual(['F170', 'F175', 'F182']);
  });
  it('names the rows to check', () => {
    const list = examCandidates([student('1', 'ا ب', null), student('2', 'ا ب ج', null), student('3', 'د ه', null, { dateOfBirth: null })]);
    expect(candidatesToCheck(list).map(item => item.code)).toEqual(['2', '3']);
  });
});

describe('candidate list document', () => {
  it('is held in January of the year the school year ends', () => {
    expect(candidateSession('2026-2027')).toBe('يناير 2027');
    expect(candidateSession('')).toBe('');
  });
  it('fits a class on one page and keeps a line readable past it', () => {
    expect(candidateRowHeight(19)).toBe(10);
    expect(candidateRowHeight(33) * 33).toBeLessThanOrEqual(206);
    expect(candidateRowHeight(60)).toBe(6.2);
  });
  it('prints the exam header, ministry first, then the Massar facts and the columns', () => {
    const html = buildCandidateList(examCandidates([student('F170', 'ابو الحسين محمد علي', 'محمد علي ابو الحسين')]), options);
    expect(html).toContain('<html lang="ar" dir="rtl">');
    // Right to left: the first side is the right one.
    const [ministry, title, logo] = ['/images/massar/ministry.png', '<h2>لائحة المرشحين', '/uploads/logo.png'].map(text => html.indexOf(`${text}`));
    expect(ministry).toBeGreaterThan(0); expect(title).toBeGreaterThan(ministry); expect(logo).toBeGreaterThan(title);
    for (const text of ['لنيل شهادة السلك الإعدادي', 'دورة: يناير 2027', 'الدار البيضاء - سطات', 'الثالثة إعدادي مسار دولي', 'المؤسسة النموذجية', '2026/2027', '2012-01-25']) expect(html).toContain(text);
    expect(html).toContain('<th>ر.ت</th><th>الرمز</th><th>النسب</th><th>الاسم</th><th>تاريخ الازدياد</th><th>التوقيع</th>');
    expect(html).toContain('<td class="name">ابو الحسين</td><td class="name">محمد علي</td>');
  });
  it('leaves room to write what Massar has not given, and prints an undivided name whole', () => {
    const html = buildCandidateList(examCandidates([student('F170', 'ا <b> ج', null)]), { ...options, letterhead: null, schoolLogo: 'javascript:alert(1)' });
    expect(html.match(/class="blank"/g)).toHaveLength(3);
    expect(html).toContain('<td class="name" colspan="2"><bdi>ا &lt;b&gt; ج</bdi></td>');
    expect(html).toContain('الثالثة إعدادي');
    expect(html).not.toContain('javascript:');
  });
});
