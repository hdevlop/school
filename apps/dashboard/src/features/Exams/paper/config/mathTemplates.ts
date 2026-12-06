import type { ExamPaper, ExamPaperLanguage, ExamPaperQuestion, ExamQuestionType } from '@sms/contracts';
import { createPart, createQuestion, emptyFigure, newPaperId } from './examPaperModel';

/**
 * The CE6 mathematics paper (الامتحان الموحد الإقليمي – الرياضيات), after the
 * provincial papers of 2019–2021: four domains, 13 + 11 + 13 + 3 = 40 points,
 * no calculator. The questions are samples to rewrite, each with its answer
 * for the key. Paper content in the paper's language, not interface text.
 */

type Content = Omit<ExamPaper, 'title' | 'header'>;
type Sketch = Partial<Omit<ExamPaperQuestion, 'pairs' | 'figure'>> & {
  pairs?: Array<[left: string, right: string]>;
  figure?: Partial<ExamPaperQuestion['figure']>;
};

function question(type: ExamQuestionType, points: number, prompt: string, sketch: Sketch = {}): ExamPaperQuestion {
  const { pairs, figure, ...rest } = sketch;
  return createQuestion(type, {
    ...rest,
    prompt,
    points,
    ...(pairs ? { pairs: pairs.map(([left, right]) => ({ id: newPaperId(), left, right })) } : {}),
    figure: { ...emptyFigure(), ...figure },
  });
}

/** The shapes both languages draw: an angle to bisect and a trapezoid to reflect. */
const ANGLE = 'A 9,1.5 O 14,7.5 B 26,7.5';
const TRAPEZOID = 'E 5,2 F 11,2 G 13,6 H 3,6 E';
const BOARDERS: Array<[string, string]> = [['2015', '50'], ['2016', '70'], ['2017', '90'], ['2018', '70'], ['2019', '90'], ['2020', '80']];

function arabicMath(): Content {
  return {
    version: 1,
    language: 'ar',
    text: { none: true, title: '', body: '' },
    parts: [
      createPart('الأعداد والحساب', 13, [
        question('operations', 7.5, 'ضع وأنجز ما يلي:', {
          lines: 7,
          pairs: [['345 – (24,56 + 7,298)', '313,142'], ['483 × 7,09', '3424,47'], ['87,522 ÷ 174', '0,503']],
        }),
        question('short_answer', 2.5, 'أحسب ثم اختزل إن أمكن:\n(1 – 3/4) : (2/3 + 5/6) =', { lines: 3, expected: '1/4 : 3/2 = 1/6' }),
        question('short_answer', 3, 'مسألة:\nوضع أحمد مبلغا ماليا قدره 75 000 dh في أحد البنوك لمدة سنة واحدة بسعر 6 %.\n- أحسب مبلغ الفائدة السنوية التي حصل عليها أحمد.', {
          lines: 5, expected: '75 000 × 6/100 = 4 500 dh',
        }),
      ]),
      createPart('الهندسة', 11, [
        question('figure', 2, 'أنشئ نصف المستقيم [OI) منصف الزاوية AÔB باستعمال الأدوات الهندسية المناسبة.', {
          figure: { grid: false, rows: 9, shapes: ANGLE }, expected: 'إنشاء المنصف بالبركار والمسطرة.',
        }),
        question('figure', 3, 'أنشئ مثلثا EFG حيث: EF = 3 cm و EG = 4 cm و GÊF = 56°.', {
          figure: { grid: false, rows: 10 }, expected: 'دقة الأطوال والزاوية والتسمية.',
        }),
        question('figure', 3, 'أنشئ مماثل الشكل EFGH بالنسبة لمحور التماثل (D).', {
          figure: { grid: true, rows: 8, axis: 16, shapes: TRAPEZOID }, expected: 'E′F′G′H′ مماثل بالنسبة لـ (D).',
        }),
        question('short_answer', 3, 'مسألة:\nقطعة أرضية مستطيلة الشكل، طولها 56 m وعرضها 32 m.\n- ما هي مساحة هذه القطعة الأرضية بـ m2 ؟', {
          lines: 4, expected: '56 × 32 = 1 792 m2',
        }),
      ]),
      createPart('القياس', 13, [
        question('fill_blank', 2.5, 'حول إلى الوحدة المطلوبة:\n272,6 kg 436 q 9845 hg = ________ t', { expected: '44,8571 t' }),
        question('fill_blank', 2.5, '39,71 hm 781 dam 2689 dm = ________ m', { expected: '12 049,9 m' }),
        question('fill_blank', 2.5, '1,2 ha 827,9 dam2 407 ca = ________ a', { expected: '951,97 a' }),
        question('fill_blank', 2.5, '0,89 m3 91 dm3 0,83 dal = ________ l', { expected: '989,3 l' }),
        question('short_answer', 3, 'مسألة:\nمسبح عمومي على شكل متوازي المستطيلات، طول قاعدته 25 m وعرضها 8 m وارتفاعه 2,5 m. تسربت منه كمية من الماء تقدر بالخمس (1/5).\n- أحسب حجم المسبح بالمتر المكعب (m3).\n- أحسب كمية الماء المتبقية في المسبح باللتر (l).', {
          lines: 5, expected: '25 × 8 × 2,5 = 500 m3 ؛ 500 × 4/5 = 400 m3 = 400 000 l',
        }),
      ]),
      createPart('تنظيم ومعالجة البيانات', 3, [
        question('chart', 3, 'يمثل المخطط بالأعمدة أسفله عدد المستفيدين من الإيواء بالقسم الداخلي في مؤسسة تعليمية.\nأ- ما هو عدد المستفيدين من 2015 إلى 2020؟\nب- ما هي السنوات التي فاق فيها عدد المستفيدين 80؟\nج- ما هي السنة التي قل فيها عدد المستفيدين عن 70؟', {
          lines: 3, pairs: BOARDERS, expected: 'أ- 450 ؛ ب- 2017 و 2019 ؛ ج- 2015',
        }),
      ]),
    ],
  };
}

function frenchMath(): Content {
  return {
    version: 1,
    language: 'fr',
    text: { none: true, title: '', body: '' },
    parts: [
      createPart('Nombres et calcul', 13, [
        question('operations', 7.5, 'Pose et effectue :', {
          lines: 7,
          pairs: [['345 – (24,56 + 7,298)', '313,142'], ['483 × 7,09', '3424,47'], ['87,522 ÷ 174', '0,503']],
        }),
        question('short_answer', 2.5, 'Calcule et simplifie si possible :\n(1 – 3/4) : (2/3 + 5/6) =', { lines: 3, expected: '1/4 : 3/2 = 1/6' }),
        question('short_answer', 3, 'Problème :\nAhmed a placé 75 000 dh dans une banque pendant un an au taux de 6 %.\n- Calcule l’intérêt annuel qu’il a reçu.', {
          lines: 5, expected: '75 000 × 6/100 = 4 500 dh',
        }),
      ]),
      createPart('Géométrie', 11, [
        question('figure', 2, 'Construis la demi-droite [OI) bissectrice de l’angle AÔB avec les instruments de géométrie.', {
          figure: { grid: false, rows: 9, shapes: ANGLE }, expected: 'Bissectrice construite au compas et à la règle.',
        }),
        question('figure', 3, 'Construis un triangle EFG tel que EF = 3 cm, EG = 4 cm et GÊF = 56°.', {
          figure: { grid: false, rows: 10 }, expected: 'Longueurs, angle et noms des sommets exacts.',
        }),
        question('figure', 3, 'Construis le symétrique de la figure EFGH par rapport à l’axe (D).', {
          figure: { grid: true, rows: 8, axis: 16, shapes: TRAPEZOID }, expected: 'E′F′G′H′ symétrique par rapport à (D).',
        }),
        question('short_answer', 3, 'Problème :\nUn terrain rectangulaire mesure 56 m de long et 32 m de large.\n- Quelle est son aire en m2 ?', {
          lines: 4, expected: '56 × 32 = 1 792 m2',
        }),
      ]),
      createPart('Mesure', 13, [
        question('fill_blank', 2.5, 'Convertis dans l’unité demandée :\n272,6 kg 436 q 9845 hg = ________ t', { expected: '44,8571 t' }),
        question('fill_blank', 2.5, '39,71 hm 781 dam 2689 dm = ________ m', { expected: '12 049,9 m' }),
        question('fill_blank', 2.5, '1,2 ha 827,9 dam2 407 ca = ________ a', { expected: '951,97 a' }),
        question('fill_blank', 2.5, '0,89 m3 91 dm3 0,83 dal = ________ l', { expected: '989,3 l' }),
        question('short_answer', 3, 'Problème :\nUne piscine a la forme d’un pavé droit : sa base mesure 25 m sur 8 m et sa hauteur 2,5 m. Elle a perdu le cinquième (1/5) de son eau.\n- Calcule le volume de la piscine en m3.\n- Calcule la quantité d’eau qui reste, en litres (l).', {
          lines: 5, expected: '25 × 8 × 2,5 = 500 m3 ; 500 × 4/5 = 400 m3 = 400 000 l',
        }),
      ]),
      createPart('Organisation et traitement des données', 3, [
        question('chart', 3, 'Le diagramme en bâtons ci-dessous donne le nombre d’internes d’un établissement scolaire.\na) Combien d’internes y a-t-il eu de 2015 à 2020 ?\nb) Quelles années le nombre d’internes a-t-il dépassé 80 ?\nc) Quelle année a-t-il été inférieur à 70 ?', {
          lines: 3, pairs: BOARDERS, expected: 'a) 450 ; b) 2017 et 2019 ; c) 2015',
        }),
      ]),
    ],
  };
}

export const MATH_TEMPLATES = { 'ce6-math-ar': arabicMath, 'ce6-math-fr': frenchMath } as const;

export const MATH_HEADER: Record<ExamPaperLanguage, { subject: string; level: string; duration: string }> = {
  fr: { subject: 'Mathématiques', level: 'Sixième année primaire', duration: '1h30' },
  ar: { subject: 'الرياضيات', level: 'السنة السادسة ابتدائي', duration: '1h30' },
};

export const MATH_TITLE: Record<ExamPaperLanguage, string> = {
  fr: 'Examen normalisé provincial – Mathématiques',
  ar: 'الامتحان الموحد الإقليمي – الرياضيات',
};
