import type { ExamPaperKind, ExamPaperLanguage } from '@sms/contracts';

/**
 * The fixed words printed on the pupil's paper, in the paper's own language
 * (French or Arabic, as the Moroccan exam papers are), whatever language the
 * editor is in. They are part of the document, not interface text, so they
 * stay out of the interface catalogs.
 */
export interface PaperLabels {
  direction: string;
  school: string;
  session: string;
  pupil: string;
  examNumber: string;
  mark: string;
  duration: string;
  /** Before the subject's coefficient, beside the duration. */
  coefficient: string;
  kinds: Record<ExamPaperKind, string>;
  certificate: string;
  instruction: string;
  true: string;
  false: string;
  order: string;
  /** Before an expected answer or the correction criteria, on the answer key. */
  answer: string;
  criteria: string;
  /** Above a problem's room to work it out, beside its answer. */
  working: string;
  /** Before a problem's working, on the answer key. */
  solution: string;
  /** A class test's header asks for the pupil's name on one line. */
  name: string;
  /** The pupil's class, written in by the pupil. */
  classroom: string;
  /** Before a transform's worked example. */
  example: string;
  /** The class test's last line. */
  closing: string;
  /** "(2p)" or "(2 ن)". */
  points: (value: string) => string;
}

export const PAPER_LABELS: Record<ExamPaperLanguage, PaperLabels> = {
  fr: {
    direction: 'Direction provinciale',
    school: 'Établissement',
    session: 'Session',
    pupil: 'Nom et prénom',
    examNumber: 'N° d’examen',
    mark: 'Note',
    duration: 'Durée',
    coefficient: 'Coefficient',
    kinds: {
      provincial: 'Examen normalisé provincial',
      local: 'Examen normalisé local',
      continuous: 'Contrôle continu',
    },
    certificate: '– Certificat d’études primaires',
    instruction: 'Lisez attentivement le texte avant de répondre aux questions.',
    true: 'Vrai',
    false: 'Faux',
    order: 'Ordre',
    answer: 'Réponse',
    criteria: 'Critères',
    working: 'Opérations',
    solution: 'Solution',
    name: 'Nom et prénom',
    classroom: 'Classe',
    example: 'Exemple',
    closing: 'Bon courage',
    points: (value) => `${value}p`,
  },
  ar: {
    direction: 'المديرية الإقليمية',
    school: 'المؤسسة',
    session: 'الدورة',
    pupil: 'اسم التلميذ ونسبه',
    examNumber: 'رقم الامتحان',
    mark: 'النقطة',
    duration: 'مدة الإنجاز',
    coefficient: 'المعامل',
    kinds: {
      provincial: 'الامتحان الموحد الإقليمي',
      local: 'الامتحان الموحد المحلي',
      continuous: 'فرض المراقبة المستمرة',
    },
    certificate: 'لنيل شهادة الدروس الابتدائية',
    instruction: 'اقرأ النص بتمعن قبل الإجابة عن الأسئلة.',
    true: 'صحيح',
    false: 'خطأ',
    order: 'الترتيب',
    answer: 'الجواب',
    criteria: 'معايير التصحيح',
    working: 'العمليات',
    solution: 'الحل',
    name: 'اسم التلميذ',
    classroom: 'القسم',
    example: 'مثال',
    closing: 'بالتوفيق',
    points: (value) => `${value} ن`,
  },
};

/** Part numbers as the paper prints them: I, II, III… or أولا، ثانيا… */
export const PART_NUMERALS: Record<ExamPaperLanguage, readonly string[]> = {
  fr: ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX'],
  ar: ['أولا', 'ثانيا', 'ثالثا', 'رابعا', 'خامسا', 'سادسا', 'سابعا', 'ثامنا', 'تاسعا', 'عاشرا', '11', '12', '13', '14', '15', '16', '17', '18', '19', '20'],
};
