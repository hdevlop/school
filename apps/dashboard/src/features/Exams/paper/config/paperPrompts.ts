import type { ExamPaperLanguage, ExamQuestionType } from '@sms/contracts';

/**
 * The instruction a new question starts with, the one its type is usually set
 * with on a Moroccan primary paper: « Complète par le mot qui convient : »,
 * « أتمم بما يناسب: ». The paper shows words, never a line of dots, from the
 * first moment; the instruction comes selected, so what the teacher types
 * takes its place. Part of the printed paper, in its language, not interface text.
 */
type Prompts = Record<ExamQuestionType, string>;

const FRENCH: Prompts = {
  mcq: 'Coche la bonne réponse :',
  true_false: 'Réponds par vrai ou faux :',
  short_answer: 'Réponds à la question :',
  fill_blank: 'Complète par le mot qui convient :',
  reorder: 'Remets dans l’ordre :',
  writing: 'Rédige un court texte :',
  matching: 'Relie par une flèche :',
  table: 'Complète le tableau :',
  transform: 'Transforme selon le modèle :',
  mark: 'Souligne la bonne réponse :',
  classify: 'Classe les mots dans le tableau :',
  label: 'Nomme les éléments de l’image :',
  operations: 'Pose et effectue :',
  figure: 'Construis la figure :',
  chart: 'Complète le diagramme :',
  problem: 'Résous le problème :',
};

const ARABIC: Prompts = {
  mcq: 'ضع علامة (×) أمام الجواب الصحيح:',
  true_false: 'أجب بصحيح أو خطأ:',
  short_answer: 'أجب عن السؤال:',
  fill_blank: 'أتمم بما يناسب:',
  reorder: 'رتب ما يلي:',
  writing: 'اكتب نصا قصيرا:',
  matching: 'صل بسهم:',
  table: 'أتمم الجدول:',
  transform: 'حوّل حسب المثال:',
  mark: 'سطّر على الجواب الصحيح:',
  classify: 'صنّف الكلمات في الجدول:',
  label: 'سمّ عناصر الصورة:',
  operations: 'ضع وأنجز:',
  figure: 'أنشئ الشكل:',
  chart: 'أتمم المخطط:',
  problem: 'حل المسألة:',
};

/** A new question's instruction: its type's, in its part's language, French or Arabic as the paper prints. */
export function defaultPrompt(type: ExamQuestionType, language: ExamPaperLanguage): string {
  return language === 'ar' ? ARABIC[type] : FRENCH[type];
}
