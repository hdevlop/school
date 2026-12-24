import { toOfficialClassName } from '@sms/contracts';
import { classDocumentColors, planningClasses, planningDays, revisionGroups, targetSections, type PlanningAssessment } from './planningModel';

export type PlanningDocumentOptions = {
  title: string;
  schoolName: string;
  schoolLogo?: string | null;
  academicYear: string;
  semester: 1 | 2 | null;
  /** Which Contrôle the calendar is for, already worded ("Contrôle 1"); printed beside the semester. */
  control?: string | null;
  sectionId?: string;
  language: string;
  assetOrigin: string;
  labels: { semester: string; academicYear: string; class: string; lessons: string; subject: string; date: string; sections: string };
};

const escapeHtml = (value: unknown) => String(value ?? '').replace(/[&<>"']/g,
  char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);

/** Branding URLs are data, never markup or active URI schemes. */
function safeImageUrl(value: string | null | undefined, origin: string) {
  if (!value) return '';
  try {
    const url = new URL(value, origin);
    return ['https:', 'http:'].includes(url.protocol) ? url.href : '';
  } catch { return ''; }
}

/** The preview and print window consume this exact document. */
export function buildPlanningDocument(records: readonly PlanningAssessment[], options: PlanningDocumentOptions): string {
  const e = escapeHtml;
  const logo = safeImageUrl(options.schoolLogo, options.assetOrigin);
  const fontBase = safeImageUrl('/fonts/assessment-planning/', options.assetOrigin);
  const locale = ['ar', 'fr', 'en', 'es'].includes(options.language) ? options.language : 'fr';
  const label = options.labels;
  const control = options.control ? ` &nbsp;•&nbsp; <b dir="auto">${e(options.control)}</b>` : '';
  const date =(value: string, language: string, weekday = false) => new Intl.DateTimeFormat(language, weekday
    ? { weekday: 'long', timeZone: 'UTC' }
    : { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${value}T12:00:00Z`));
  const pages = planningClasses(records).map(cls => {
    const semester = options.semester ?? [...new Set(records.filter(record => record.class?.id === cls.id)
      .map(record => record.planning?.semester).filter(value => value === 1 || value === 2))].sort().join(' / ');
    const [accent, pale] = classDocumentColors(cls.name);
    const rows = planningDays(records.filter(record => record.class?.id === cls.id)).map(([day, assessments]) => {
      const printableRows = assessments.flatMap(record => revisionGroups(record).map(group => ({record, group})));
      return `<tbody>${printableRows.map(({record, group}, index) => {
        const sections = targetSections(record).filter(section => !options.sectionId || section.id === options.sectionId);
        const sectionNames = sections.map(section => section.name).join(' / ');
        // Without lessons the title stands in for them, on the side its own words are read from.
        const language = !group.lessons.length && /[\u0600-\u06ff]/.test(record.title) ? 'ar' : group.language;
        return `<tr${index === 0 ? ' class="day-start"' : ''}>
          <td class="lessons" lang="${e(language)}" dir="${language === 'ar' ? 'rtl' : 'ltr'}">${group.lessons.length
            ? `<ul>${group.lessons.map(lesson => `<li>${e(lesson)}</li>`).join('')}</ul>` : `<span dir="auto">${e(record.title)}</span>`}</td>
          <td class="subject" dir="auto">${e(group.label || record.subject?.name || record.title)}${sectionNames && !options.sectionId ? `<small dir="auto">${e(label.sections)} ${e(sectionNames)}</small>` : ''}</td>
          ${index === 0 ? `<td class="date" rowspan="${printableRows.length}"><span lang="ar" dir="rtl">${e(date(day, 'ar', true))}</span><span lang="fr">${e(date(day, 'fr', true))}</span><strong dir="ltr">${e(date(day, 'fr'))}</strong></td>` : ''}
        </tr>`;
      }).join('')}</tbody>`;
    }).join('');
    const sectionName = options.sectionId ? records.flatMap(targetSections).find(section => section.id === options.sectionId)?.name : '';
    return `<section class="sheet" style="--document-accent:${accent};--document-pale:${pale}">
      <header class="document-header">${logo ? `<img src="${e(logo)}" alt="${e(options.schoolName)}">` : '<div class="school-identity" dir="auto">' + e(options.schoolName) + '</div>'}
        <div class="heading"><h1 dir="auto">${e(options.title)}</h1><p><b>${e(label.semester)} ${e(semester)}</b>${control} &nbsp;•&nbsp; ${e(label.academicYear)} : <bdi>${e(options.academicYear)}</bdi></p></div>
        <div class="class-badge"><small>${e(label.class)}</small><strong>${e(toOfficialClassName(cls.name))}</strong>${sectionName ? `<span>${e(sectionName)}</span>` : ''}</div>
      </header>
      <table><colgroup><col style="width:66%"><col style="width:19%"><col style="width:15%"></colgroup><thead><tr>
        <th scope="col"><span lang="ar" dir="rtl">الدروس المستهدفة</span><small>${e(label.lessons)}</small></th>
        <th scope="col"><span lang="ar" dir="rtl">المادة</span><small>${e(label.subject)}</small></th>
        <th scope="col"><span lang="ar" dir="rtl">التاريخ</span><small>${e(label.date)}</small></th>
      </tr></thead>${rows}</table>
      <footer><strong dir="auto">${e(options.schoolName)}</strong> · ${e(options.title)} · ${e(label.semester)} ${e(semester)}${options.control ? ` · ${e(options.control)}` : ''} · ${e(options.academicYear)}</footer>
    </section>`;
  }).join('');
  return `<!doctype html><html lang="${locale}" dir="ltr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(options.title)}</title><style>
    @font-face{font-family:PlanningCarlito;src:url('${e(fontBase)}Carlito-Regular.ttf') format('truetype');font-weight:400;font-display:swap}
    @font-face{font-family:PlanningCarlito;src:url('${e(fontBase)}Carlito-Bold.ttf') format('truetype');font-weight:700;font-display:swap}
    @font-face{font-family:PlanningArabic;src:url('${e(fontBase)}FreeSerif.ttf') format('truetype');font-weight:400;font-display:swap}
    @font-face{font-family:PlanningArabic;src:url('${e(fontBase)}FreeSerifBold.ttf') format('truetype');font-weight:700;font-display:swap}
    *{box-sizing:border-box}html{color-scheme:light}body{margin:0;background:#e9edf2;color:#263244;font:11pt/1.3 PlanningCarlito,Calibri,Arial,sans-serif;padding:16px}
    .sheet{display:flex;flex-direction:column;width:100%;max-width:210mm;min-height:297mm;margin:0 auto 16px;padding:8mm;background:#fff;box-shadow:0 2px 9px #0001;--gap:max(.3,calc(2*var(--fit,1) - 1))}
    .document-header{display:grid;grid-template-columns:16mm minmax(0,1fr) auto;align-items:center;gap:3mm;border-bottom:1.5pt solid var(--document-accent);padding-bottom:1.5mm;margin-bottom:2mm}
    .document-header img{width:16mm;height:15mm;object-fit:contain}.school-identity{color:#15519B;font-weight:700;font-size:8pt;line-height:1.1;overflow-wrap:anywhere}
    h1{font-size:17pt;line-height:1.1;margin:0 0 .5mm;color:#15519B}.heading p{font-size:10pt;color:#65728a;margin:0}.heading p b{color:var(--document-accent)}
    .class-badge{background:var(--document-accent);color:#fff;text-align:center;padding:1mm 3mm;line-height:1.1;max-width:45mm;overflow-wrap:anywhere}.class-badge small{font-size:8pt;display:block}.class-badge strong{font-size:19pt;display:block}.class-badge span{font-size:9pt;display:block}
    table,.document-header{flex-shrink:0}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{border:0.5pt solid #d4dfed}th{background:#15519B;color:#fff;text-align:center;padding:.8mm 1mm;font-weight:400}th span{font:700 11pt/1.2 PlanningArabic,serif}th small{margin-inline-start:2mm;font-size:9pt}
    td{padding:calc(1.2mm*var(--gap)) 2mm;vertical-align:middle;overflow-wrap:anywhere}.day-start td{border-top:1.5pt solid var(--document-accent)}tbody:nth-of-type(even) .lessons,tbody:nth-of-type(even) .subject{background:#F6F8FB}
    .lessons{font-size:calc(12.5pt*var(--fit,1));line-height:1.05;white-space:pre-wrap}.lessons[lang=ar]{font-family:PlanningArabic,serif;font-size:calc(13.5pt*var(--fit,1));line-height:1.05;text-align:right}.lessons ul{margin:0;padding-inline-start:4mm}.lessons li::marker{color:var(--document-accent)}
    .lessons ul.two{columns:2;column-gap:3mm;column-rule:.5pt solid #d4dfed;padding:0}.two li{margin-inline-start:4mm;break-inside:avoid}
    .subject{color:#15519B;text-align:center;font-weight:700;font-family:PlanningCarlito,PlanningArabic,serif;line-height:1.15;font-size:max(8.5pt,calc(12pt*var(--fit,1)))}.subject small{display:block;margin-top:calc(1mm*var(--gap));font-size:calc(9.5pt*var(--fit,1));font-weight:400;color:#5e6b80}
    .date{background:var(--document-pale);text-align:center;color:var(--document-accent);font-size:max(9pt,calc(11pt*var(--fit,1)))}.date span{display:block}.date span[lang=ar]{font-family:PlanningArabic,serif;font-size:max(10pt,calc(12pt*var(--fit,1)))}.date strong{display:block;margin-top:calc(1.5mm*var(--gap));color:#15519B}
    footer{flex-shrink:0;border-top:0.5pt solid #d4dfed;margin-top:auto;padding-top:1mm;line-height:1.2;text-align:center;color:#65728a;font-size:8pt}footer strong{color:#15519B}
    @page{size:A4 portrait;margin:8mm}thead{display:table-header-group}tr{break-inside:avoid}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}
    @media print{body{background:#fff;padding:0}.sheet{max-width:none;min-height:280mm;padding:0;margin:0;box-shadow:none;break-after:page}.sheet:last-child{break-after:auto}.document-header,footer{break-inside:avoid}}
    @media screen and (max-width:620px){html:not(.measuring){& body{padding:5px}& .sheet{padding:4mm;min-height:0;--fit:1!important}& .document-header{grid-template-columns:14mm minmax(0,1fr) auto;gap:2mm}& .document-header img{width:14mm;height:14mm}& h1{font-size:14pt}& .heading p{font-size:9pt}& .class-badge{padding:1mm 2mm}& .class-badge strong{font-size:16pt}& td{padding:1mm}& .date{font-size:9pt}& .date strong{font-size:8pt;white-space:nowrap}& col:nth-child(1){width:55%!important}& col:nth-child(2){width:24%!important}& col:nth-child(3){width:21%!important}& .subject{font-size:9pt}& .lessons ul.two{columns:auto}& .lessons{font-size:10pt}& .lessons[lang=ar]{font-size:12pt}}}
  </style></head><body>${pages}</body></html>`;
}

const MM = 96 / 25.4;
/** What one sheet's header, table and footer must fit in: the A4 page less its 8 mm margins, and 4 mm to spare for the printer's rounding. */
const SHEET_HEIGHT = (297 - 16 - 4) * MM;

/**
 * The largest scale, between `min` and 1, at which `height(scale)` is at most
 * `limit`: type shrinks only as much as the page needs, and not at all when
 * it already fits. Past `min` the sheet is left to run over.
 */
export function fittingScale(height: (scale: number) => number, limit: number, min = 0.4): number {
  if (height(1) <= limit) return 1;
  let low = min, high = 1;
  for (let step = 0; step < 10; step++) {
    const middle = (low + high) / 2;
    if (height(middle) <= limit) low = middle; else high = middle;
  }
  return Math.floor(low * 1000) / 1000;
}

/** Below this scale (10 pt French, 10.8 pt Arabic) a sheet is full enough for its longer lists to go in two columns. */
const TWO_COLUMNS_BELOW = 0.8;

/** Two columns for each list they make shorter; the others, whose lessons are long, keep the cell's width. */
function setTwoColumns(lists: readonly HTMLElement[]) {
  const heights = () => lists.map(list => list.getBoundingClientRect().height);
  lists.forEach(list => list.classList.remove('two'));
  const one = heights();
  lists.forEach(list => list.classList.add('two'));
  heights().forEach((two, index) => { if (two >= one[index]) lists[index].classList.remove('two'); });
}

/**
 * Each class's calendar on one A4 sheet, in the largest type that fits: every
 * sheet starts from the same sizes, and one whose exams would run onto a
 * second page has its lessons, subjects and dates scaled down (`--fit`) until
 * it fits. The space between rows (`--gap`) gives way twice as fast, so the
 * page goes to the words. A sheet still in small type then sets its lists of
 * four lessons or more in two columns, where that is shorter. Measured at the printed width (210 mm less the
 * margins) whatever the window, so the preview shows what prints and a phone
 * prints one page too; its own preview keeps the sizes of its screen.
 */
export function fitPlanningSheets(doc: Document) {
  const root = doc.documentElement;
  root.classList.add('measuring');
  for (const sheet of Array.from(doc.querySelectorAll<HTMLElement>('.sheet'))) {
    const header = sheet.querySelector('.document-header'), table = sheet.querySelector('table'), footer = sheet.querySelector('footer');
    if (!header || !table || !footer) continue;
    const { width, maxWidth } = sheet.style;
    sheet.style.width = '210mm'; sheet.style.maxWidth = 'none';
    const lists = Array.from(sheet.querySelectorAll<HTMLElement>('.lessons ul')).filter(list => list.children.length >= 4);
    lists.forEach(list => list.classList.remove('two'));
    let columns = false;
    const height = (scale: number) => {
      sheet.style.setProperty('--fit', String(scale));
      if (columns) setTwoColumns(lists);
      return table.getBoundingClientRect().bottom - header.getBoundingClientRect().top + footer.getBoundingClientRect().height;
    };
    let scale = fittingScale(height, SHEET_HEIGHT);
    if (scale < TWO_COLUMNS_BELOW && lists.length > 0) {
      columns = true;
      scale = fittingScale(height, SHEET_HEIGHT);
      // The last size tried is rarely the one kept, and each size has its own lists in two columns.
      height(scale);
    }
    sheet.style.width = width; sheet.style.maxWidth = maxWidth;
    if (scale < 1) sheet.style.setProperty('--fit', String(scale)); else sheet.style.removeProperty('--fit');
  }
  root.classList.remove('measuring');
}

/**
 * Open during the click, then wait for the document's fonts and logo before
 * printing. `prepare` runs on the laid-out document just before the print
 * dialog (Exam planning fits each sheet to one page with `fitPlanningSheets`).
 */
export async function printPlanningDocument(html: string, prepare?: (doc: Document) => void): Promise<boolean> {
  const win = window.open('', '_blank', 'width=1000,height=850');
  if (!win) return false;
  win.document.write(html);
  win.document.close();
  await Promise.all([
    win.document.fonts?.ready,
    ...Array.from(win.document.images).map(image => image.complete ? Promise.resolve() : new Promise<void>(resolve => {
      image.addEventListener('load', () => resolve(), { once: true });
      image.addEventListener('error', () => resolve(), { once: true });
    })),
  ]);
  if (!win.closed) { prepare?.(win.document); win.focus(); win.print(); }
  return true;
}
