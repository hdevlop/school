import { useTranslation } from 'najm-i18n/react';
import type { ExamPaper } from '@sms/contracts';
import { formatPoints, partLanguage, type SectionScore } from '../config/examPaperModel';

/** « 20/20 », or « 10 » where nothing says what a part is out of. */
export const sectionMarks = ({ score, scale }: SectionScore, language: ExamPaper['language']) =>
  (scale === null ? formatPoints(score, language) : `${formatPoints(score, language)}/${formatPoints(scale, language)}`);

/** Whether a part's own score is what it should be; one out of nothing said always is. */
export const sectionsMatch = (sections: readonly SectionScore[]) => sections.every(({ score, scale }) => scale === null || score === scale);

/** Parts with a score each, in words: « Français 20/20 · العربية 10/10 ». A part without a title is told by its language, where they differ. */
export function useSectionLine() {
  const { t } = useTranslation();
  return (sections: readonly SectionScore[], paper: ExamPaper) => {
    const languages = sections.map(({ part }) => partLanguage(part, paper.language));
    const differ = new Set(languages).size === languages.length;
    return sections.map((section, at) => `${((!section.exercises || !differ) && section.part.title.trim()) || t(differ ? `examPaper.languages.${languages[at]}` : 'examPaper.part.untitled', { number: section.index + 1 })} ${sectionMarks(section, paper.language)}`).join(' · ');
  };
}
