import type { Table } from '@tanstack/react-table';
import { BEHAVIOR_REWARD_CERTIFICATE_PLACE_VALUES, type BehaviorRewardCertificatePlace, type Language } from '@sms/contracts';
import { escapePrintHtml, safePrintImageUrl } from '@/shared/schoolPrintDocument';
import { translateIn } from './behaviorRewardOptions';

export type CertificateReward = {
  id: string;
  rewardType?: string | null;
  certificatePlace?: string | null;
  student?: { name?: string | null; arabicName?: string | null } | null;
  awardedByUser?: { name?: string | null } | null;
};

export const CERTIFICATE_PLACES = BEHAVIOR_REWARD_CERTIFICATE_PLACE_VALUES;
export type CertificatePlace = BehaviorRewardCertificatePlace;
/** One printed certificate: the student, the place the reward records, and the teacher who gave it. */
export type RankedCertificate = { id: string; name: string; arabicName: string; place: CertificatePlace; teacherName: string };

type CertificateOptions = {
  school: { name: string; nameAr?: string | null; logo?: string | null };
  academicYear: string;
  assetOrigin: string;
  /** The certificate's language; French when none is given. */
  language?: Language;
};

/** The certificate a reward prints, or null when it is not a certificate reward with a place and a named student. */
export function rewardCertificate(reward: CertificateReward): RankedCertificate | null {
  const place = CERTIFICATE_PLACES.find(value => value === reward.certificatePlace);
  const name = reward.student?.name?.trim() ?? '';
  const arabicName = reward.student?.arabicName?.trim() ?? '';
  if (reward.rewardType !== 'certificate' || !place || (!name && !arabicName)) return null;
  return { id: reward.id, name, arabicName, place, teacherName: reward.awardedByUser?.name?.trim() ?? '' };
}

export function rewardCertificates(rewards: readonly CertificateReward[]): RankedCertificate[] {
  return rewards.flatMap(reward => rewardCertificate(reward) ?? []);
}

/** The checked rewards still inside the filters, in the table's sort order, across every page. */
export function certificateRewardsFromTable<T extends CertificateReward>(table: Table<T>) {
  return table.getPrePaginationRowModel().rows
    .filter(row => row.getIsSelected())
    .map(row => row.original);
}

// Each place's two lines: why the pupil is rewarded, then the congratulations.
const CERTIFICATE_LINES = {
  first: ['effort', 'first'],
  second: ['effort', 'second'],
  third: ['recognition', 'third'],
} satisfies Record<CertificatePlace, readonly string[]>;

// Where the artwork draws its medal, as a share of the picture, so a language
// other than French prints its own place over the "1ère place" drawn there.
export const CERTIFICATE_MEDALS: Record<CertificatePlace, { left: number; top: number }> = {
  first: { left: 13.4, top: 38.4 }, second: { left: 14.4, top: 39.3 }, third: { left: 13.4, top: 38.9 },
};

const BILINGUAL_TITLE = 'شهادة تقديرية · Certificat d’appréciation';

/**
 * One A4 landscape certificate per reward, in the chosen language. The
 * artwork's title, "Bravo et félicitations !" and medal carry French words
 * (the title Arabic too): French prints them as drawn, Arabic keeps the
 * bilingual title, and any other language writes its own words over a blank
 * ribbon and over the medal. Every value is escaped.
 */
export function buildRewardCertificateDocument(recipients: readonly RankedCertificate[], { school, academicYear, assetOrigin, language = 'fr' }: CertificateOptions) {
  const e = escapePrintHtml;
  const t = translateIn(language);
  const k = (key: string) => e(t(`behaviorRewards.certificates.sheet.${key}`));
  const logo = safePrintImageUrl(school.logo, assetOrigin);
  const ministryLogo = safePrintImageUrl('/images/massar/ministry.png', assetOrigin);
  const titleRibbon = safePrintImageUrl('/images/behavior-rewards/certificate-title-ribbon.png', assetOrigin);
  const congratulationsRibbon = safePrintImageUrl('/images/behavior-rewards/certificate-congratulations-ribbon.png', assetOrigin);
  const blankRibbon = safePrintImageUrl('/images/behavior-rewards/kids/chart-title-banner.png', assetOrigin);
  const schoolNameAr = school.nameAr?.trim();
  const arabic = (value: string) => `<bdi lang="ar" dir="rtl">${e(value)}</bdi>`;
  // The drawn title reads Arabic and French; the drawn ribbon and medal French only.
  const drawnTitle = language === 'fr' || language === 'ar';
  const drawnWords = language === 'fr';

  const heading = drawnTitle
    ? `<h1 class="heading"><img src="${e(titleRibbon)}" alt="${e(BILINGUAL_TITLE)}"></h1>`
    : `<h1 class="heading written"><img src="${e(blankRibbon)}" alt=""><span>${k('title')}</span></h1>`;
  const congratulations = drawnWords
    ? `<p class="congratulations"><img src="${e(congratulationsRibbon)}" alt="${k('bravo')}"></p>`
    : `<p class="congratulations written"><img src="${e(blankRibbon)}" alt=""><span>${k('bravo')}</span></p>`;
  const medal = (place: CertificatePlace) => (drawnWords
    ? ''
    : `<p class="medal" style="left:${CERTIFICATE_MEDALS[place].left}%;top:${CERTIFICATE_MEDALS[place].top}%">${e(t(`behaviorRewards.certificates.${place}`))}</p>`);

  return `<!doctype html><html lang="${e(language)}"><head><meta charset="utf-8"><title>${e(drawnTitle ? BILINGUAL_TITLE : t('behaviorRewards.certificates.sheet.title'))}</title><style>
    @font-face{font-family:Naskh;src:url(${JSON.stringify(`${assetOrigin}/fonts/insurance/NotoNaskhArabic-400.woff2`)}) format('woff2');font-weight:400}
    @font-face{font-family:Naskh;src:url(${JSON.stringify(`${assetOrigin}/fonts/insurance/NotoNaskhArabic-700.woff2`)}) format('woff2');font-weight:700}
    @page{size:A4 landscape;margin:6mm}
    *{box-sizing:border-box;print-color-adjust:exact;-webkit-print-color-adjust:exact}
    html{color-scheme:light}body{margin:0;color:#16243d;font:13pt/1.25 Georgia,"Times New Roman",serif}
    p,h1,h2{margin:0}bdi{overflow-wrap:anywhere}[lang="ar"]{font-family:Naskh,Tahoma,serif;line-height:1.25}
    .certificate{--edge:#bf860d;position:relative;width:100%;height:197mm;break-inside:avoid;break-after:page}
    .certificate:last-child{break-after:auto}
    .second{--edge:#70899e}
    .third{--edge:#aa5e25}
    .artwork{position:absolute;inset:0;width:100%;height:100%}
    .content{position:absolute;inset:8mm 73mm 11mm;display:grid;grid-template-rows:37mm minmax(41mm,auto) 42mm 20mm 1fr;align-items:center;text-align:center}
    .school,.recipient,.message{display:grid;justify-items:center;gap:1mm;min-width:0}
    .school{position:absolute;top:10mm;left:13mm;width:51mm;gap:.6mm;font-size:11pt;font-weight:700;text-align:center}
    .school img{width:33mm;height:24mm;object-fit:contain}
    .school bdi{max-width:100%}
    .ministry{position:absolute;top:10mm;right:13mm;width:51mm;height:30mm;object-fit:contain}
    .heading{align-self:stretch;min-width:0}
    .heading img{display:block;width:100%;height:auto}
    .recipient>p{font-size:15pt;font-style:italic}
    .recipient h2{width:100%;font-size:26pt;line-height:1.08;overflow-wrap:anywhere}
    .recipient h2 bdi{display:block}
    .recipient h2 bdi[lang="ar"]{font-size:27pt}
    .message{gap:2mm;font-size:14pt;font-style:italic}
    .congratulations{position:relative;width:125mm;max-width:100%;height:20mm;justify-self:center;overflow:hidden}
    .congratulations img{position:absolute;left:0;top:50%;width:100%;height:auto;transform:translateY(-50%)}
    .written{position:relative;display:flex;align-items:center;justify-content:center;align-self:center}
    .written img{position:absolute;inset:0;top:0;width:100%;height:100%;transform:none}
    .written span{position:relative;padding:0 13%;font-weight:700;line-height:1.1;color:#16243d;overflow-wrap:anywhere}
    .heading.written{height:27mm}.heading.written span{font-size:21pt;text-transform:uppercase;letter-spacing:.3mm}
    .congratulations.written{height:17mm;overflow:visible}.congratulations.written span{padding:0 9%;font-size:15pt;font-style:italic;white-space:nowrap}
    .medal{position:absolute;width:11.4%;aspect-ratio:1;transform:translate(-50%,-50%);display:flex;align-items:center;justify-content:center;padding:2.5mm;border-radius:50%;text-align:center;font:700 14pt/1.05 Georgia,serif;color:#16243d;overflow-wrap:anywhere;background:radial-gradient(circle at 38% 32%,#fff6c8,#f3cf55 48%,#d29b17 100%);box-shadow:inset 0 0 0 .7mm #b8860b}
    .second .medal{background:radial-gradient(circle at 38% 32%,#ffffff,#dde4ea 50%,#9aa9b6 100%);box-shadow:inset 0 0 0 .7mm #7d8e9c}
    .third .medal{background:radial-gradient(circle at 38% 32%,#ffe6cf,#e0a16a 50%,#b46a2f 100%);box-shadow:inset 0 0 0 .7mm #96541f}
    [dir="rtl"] .medal,[dir="rtl"] .written span,[dir="rtl"] .recipient>p,[dir="rtl"] .message,[dir="rtl"] footer{font-family:Naskh,Tahoma,serif;font-style:normal;line-height:1.3}
    footer{display:flex;justify-content:space-between;align-items:end;gap:6mm;align-self:end;font-size:11pt;font-weight:700;font-style:italic;text-align:start}
    .signature{max-width:56%;min-width:49mm;text-align:center}
    .signature bdi{display:block;margin-top:.8mm;padding-bottom:.8mm;border-bottom:.35mm dotted var(--edge)}
  </style></head><body>
  ${recipients.map(({ name, arabicName, place, teacherName }) => `<article class="certificate ${place}" dir="${language === 'ar' ? 'rtl' : 'ltr'}">
    <img class="artwork" src="${e(safePrintImageUrl(`/images/behavior-rewards/certificate-${place}.png`, assetOrigin))}" alt="">
    ${medal(place)}
    <header class="school" dir="ltr">${logo ? `<img src="${e(logo)}" alt="">` : ''}
      ${schoolNameAr && schoolNameAr !== school.name ? arabic(schoolNameAr) : ''}<bdi>${e(school.name)}</bdi>
    </header>
    <img class="ministry" src="${e(ministryLogo)}" alt="${k('ministry')}">
    <div class="content">
      ${heading}
      <div class="recipient">
        <p>${k('awardedTo')}</p>
        <h2>${arabicName ? arabic(arabicName) : ''}${name && name !== arabicName ? `<bdi>${e(name)}</bdi>` : ''}</h2>
      </div>
      <div class="message">${CERTIFICATE_LINES[place].map((line) => `<p>${k(line)}</p>`).join('')}</div>
      ${congratulations}
      <footer>
        <p>${k('year')} <bdi dir="ltr">${e(academicYear)}</bdi></p>
        <p class="signature">${k('signature')}<bdi>${e(teacherName)}</bdi></p>
      </footer>
    </div>
  </article>`).join('')}
  </body></html>`;
}
