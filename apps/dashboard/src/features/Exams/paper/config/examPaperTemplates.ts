import type { ExamPaper, ExamPaperHeader, ExamPaperLanguage, ExamPaperQuestion, ExamQuestionType } from '@sms/contracts';
import { clearedPaper, createPart, createQuestion, emptyPaper, newPaperId, scalePaperPoints, withoutScoring } from './examPaperModel';
import { MATH_HEADER, MATH_TEMPLATES, MATH_TITLE } from './mathTemplates';

/**
 * The CE6 papers a teacher starts from (Modèle CE6 – Français, نموذج CE6 –
 * اللغة العربية): the structure of the provincial exam, written out of 40
 * and brought to the exam's own total when applied, with a reading text and
 * sample questions to rewrite. Paper content in the paper's language, not
 * interface text.
 */

export const EXAM_PAPER_TEMPLATES = [
  'ce6-fr', 'ce6-ar', 'ce6-math-ar', 'ce6-math-fr',
  'ce3-ar-reading', 'ce3-ar-spelling', 'ce3-ar-structures', 'ce3-ar-written', 'ce3-ar-writing',
  'blank',
] as const;
/** The level-3 Arabic class tests, from the school's own papers (المراقبة المستمرة). */
export const CLASS_TEST_TEMPLATES = ['ce3-ar-reading', 'ce3-ar-spelling', 'ce3-ar-structures', 'ce3-ar-written', 'ce3-ar-writing'] as const satisfies readonly ExamPaperTemplate[];
export type ExamPaperTemplate = (typeof EXAM_PAPER_TEMPLATES)[number];

/** The name the header suggests while the paper has none. */
export const SUGGESTED_TITLE: Record<ExamPaperLanguage, string> = {
  fr: 'Examen normalisé provincial – Langue française',
  ar: 'الامتحان الموحد الإقليمي – اللغة العربية',
};

type Sketch = Partial<Omit<ExamPaperQuestion, 'choices' | 'pairs'>> & {
  choices?: Array<[text: string, correct?: boolean]>;
  pairs?: Array<[left: string, right: string]>;
};

function question(type: ExamQuestionType, points: number, prompt: string, sketch: Sketch = {}): ExamPaperQuestion {
  const { choices, pairs, ...rest } = sketch;
  const built = choices?.map(([text, correct]) => ({ id: newPaperId(), text, correct }));
  return createQuestion(type, {
    ...rest,
    prompt,
    points,
    ...(pairs ? { pairs: pairs.map(([left, right]) => ({ id: newPaperId(), left, right })) } : {}),
    ...(built ? {
      choices: built.map(({ id, text }) => ({ id, text })),
      correctChoiceId: built.find((choice) => choice.correct)?.id ?? null,
    } : {}),
  });
}

function frenchCe6(): Omit<ExamPaper, 'title' | 'header'> {
  return {
    version: 1,
    language: 'fr',
    text: {
      none: false,
      title: 'La fête de l’arbre',
      body: 'Chaque année, au mois de mars, l’école de notre village organise la fête de l’arbre. Ce matin-là, les élèves arrivent tôt, une pelle ou un arrosoir à la main. Le directeur explique que les arbres donnent de l’ombre, purifient l’air et protègent la terre contre l’érosion. Ensuite, chaque classe choisit un coin de la cour. Les plus grands creusent les trous, les plus petits portent les jeunes plants d’oliviers et de citronniers. Amine et sa sœur Salma arrosent leur arbre avec soin. À la fin de la journée, la cour semble plus verte et plus joyeuse. Les enfants promettent de s’occuper de leurs arbres jusqu’aux grandes vacances.',
    },
    parts: [
      createPart('Compréhension de l’écrit', 15, [
        question('mcq', 2, 'Quel est le type de ce texte ? Coche la bonne réponse.', { choices: [['Narratif', true], ['Injonctif'], ['Informatif']] }),
        question('short_answer', 1, 'Où se passe la fête de l’arbre ?', { expected: 'Dans la cour de l’école du village.', lines: 1 }),
        question('short_answer', 3, 'Cite trois bienfaits des arbres évoqués dans le texte.', { expected: 'Ils donnent de l’ombre, purifient l’air et protègent la terre contre l’érosion.', lines: 2 }),
        question('mcq', 2, 'Que portent les plus petits ? Coche la bonne réponse.', { choices: [['des pelles'], ['de jeunes plants', true], ['des arrosoirs']] }),
        question('true_false', 3, 'Réponds par « vrai » ou « faux ».', {
          pairs: [
            ['La fête de l’arbre a lieu au mois de mars.', 'true'],
            ['Les élèves arrivent en retard ce jour-là.', 'false'],
            ['Amine et Salma arrosent leur arbre avec soin.', 'true'],
          ],
        }),
        question('short_answer', 2, 'Propose un titre convenable au texte.', { expected: 'Réponse libre : « Une journée verte »…', lines: 1 }),
        question('short_answer', 2, 'D’après toi, pourquoi est-il important de planter des arbres ?', { expected: 'Réponse personnelle et cohérente avec le texte.', lines: 2 }),
      ]),
      createPart('Lexique', 3, [
        question('transform', 1, 'Relève du texte un synonyme de :', { example: false, pairs: [['nettoient', 'purifient'], ['gaie', 'joyeuse']] }),
        question('short_answer', 1, 'Barre l’intrus dans la liste suivante :\nolivier – citronnier – pelle – palmier', { expected: 'pelle', lines: 0 }),
        question('transform', 1, 'Ajoute le suffixe indiqué pour former un nouveau mot :', { example: false, pairs: [['planter (-ation)', 'plantation'], ['arroser (-age)', 'arrosage']] }),
      ]),
      createPart('Grammaire', 6, [
        question('transform', 1.5, 'Indique la fonction des groupes entre crochets : CCL, CCT ou CCM.', {
          example: false,
          pairs: [['[Ce matin-là], les élèves arrivent tôt.', 'CCT'], ['Chaque classe choisit un coin [dans la cour].', 'CCL'], ['Amine arrose son arbre [avec soin].', 'CCM']],
        }),
        question('short_answer', 1.5, 'Transforme la phrase suivante en une phrase interrogative.\n- Les enfants plantent des oliviers.', {
          expected: 'Est-ce que les enfants plantent des oliviers ? / Les enfants plantent-ils des oliviers ?', lines: 1,
        }),
        question('fill_blank', 1, 'Complète par le pronom complément qui convient.\n- Salma arrose son arbre : elle ___ arrose chaque jour.\n- Le directeur parle aux élèves : il ___ explique l’utilité des arbres.', { expected: 'l’ – leur' }),
        question('short_answer', 1, 'Transforme la phrase à la forme négative.\n- Les élèves arrivent tôt.', { expected: 'Les élèves n’arrivent pas tôt.', lines: 1 }),
        question('short_answer', 1, 'Relie les deux phrases pour exprimer la cause.\n- La cour semble plus verte. - Les élèves ont planté des arbres.', {
          expected: 'La cour semble plus verte parce que les élèves ont planté des arbres.', lines: 2,
        }),
      ]),
      createPart('Conjugaison', 6, [
        question('fill_blank', 2, 'Conjugue les verbes entre parenthèses au présent de l’indicatif.\n- Les élèves (creuser) ______ des trous.\n- Nous (choisir) ______ un coin de la cour.', { expected: 'creusent – choisissons' }),
        question('fill_blank', 2, 'Conjugue les verbes aux temps indiqués.\n- Salma (arroser) ______ son arbre. (passé composé)\n- Demain, nous (planter) ______ un olivier. (futur simple)', { expected: 'a arrosé – planterons' }),
        question('fill_blank', 2, 'Mets les verbes entre parenthèses à l’imparfait.\n- Autrefois, la cour (être) ______ triste.\n- Les enfants (jouer) ______ sous le soleil.', { expected: 'était – jouaient' }),
      ]),
      createPart('Orthographe', 3, [
        question('transform', 1, 'Mets au pluriel les mots suivants.', { example: false, pairs: [['un arbre', 'des arbres'], ['un trou', 'des trous'], ['un jeu', 'des jeux'], ['un travail', 'des travaux']] }),
        question('fill_blank', 1, 'Complète par l’homophone qui convient (a / à – son / sont).\n- Amine ___ une pelle ___ la main.\n- Les plants ______ jeunes ; Salma arrose ______ olivier.', { expected: 'a – à ; sont – son' }),
        question('short_answer', 1, 'Réécris la phrase au singulier.\n- Les enfants arrosent leurs arbres.', { expected: 'L’enfant arrose son arbre.', lines: 1 }),
      ]),
      createPart('Production de l’écrit', 7, [
        question('reorder', 2, 'Numérote les phrases dans l’ordre correct.', {
          sentences: ['Les élèves arrivent tôt à l’école.', 'Le directeur explique l’utilité des arbres.', 'Les plus grands creusent les trous.', 'Les plus petits portent les jeunes plants.'],
        }),
        question('writing', 5, 'Ta classe a participé à une action pour l’environnement (école ou quartier). Rédige un texte de 5 à 7 lignes en t’aidant des consignes suivantes :\n➢ Explique pourquoi vous avez choisi cette action ;\n➢ Décris ce que vous avez fait ;\n➢ Invite tes camarades à agir eux aussi.', {
          expected: 'Respect de la consigne (2 p) · Cohérence des idées (1,5 p) · Correction de la langue (1 p) · Présentation (0,5 p)',
          lines: 8,
        }),
      ]),
    ],
  };
}

function arabicCe6(): Omit<ExamPaper, 'title' | 'header'> {
  return {
    version: 1,
    language: 'ar',
    text: {
      none: false,
      title: 'زيارة إلى المكتبة',
      body: 'في صباح يوم الأربعاء، رافق المعلم تلاميذ القسم السادس إلى مكتبة المدينة. استقبلتهم أمينة المكتبة بابتسامة، وشرحت لهم كيف تُرتَّب الكتب على الرفوف حسب مواضيعها. ثم طلبت من كل واحد منهم أن يختار كتابا يقرؤه في هدوء. اختارت فاطمة قصة عن البحر، واختار يوسف كتابا عن الكواكب والنجوم. وبعد ساعة من القراءة، جلس التلاميذ في دائرة، وحكى كل واحد منهم ما فهمه. وفي طريق العودة، قال يوسف لصديقه: «سأطلب من أبي أن يسجلني في المكتبة، فالكتاب صديق لا يخون». ابتسم المعلم وقال: «القراءة غذاء العقل، فاحرصوا عليها».',
    },
    parts: [
      createPart('القراءة', 20, [
        question('mcq', 2, 'رافق المعلم التلاميذ إلى:', { choices: [['حديقة المدينة'], ['مكتبة المدينة', true], ['متحف المدينة']] }),
        question('true_false', 1, 'استقبلت أمينة المكتبة التلاميذ بابتسامة.', { answer: true }),
        question('true_false', 1, 'اختارت فاطمة كتابا عن الكواكب.', { answer: false }),
        question('true_false', 1, 'جلس التلاميذ في دائرة بعد القراءة.', { answer: true }),
        question('short_answer', 2, 'كيف تُرتَّب الكتب على الرفوف؟', { expected: 'حسب مواضيعها.', lines: 1 }),
        question('short_answer', 2, 'ماذا قرر يوسف في طريق العودة؟', { expected: 'أن يطلب من أبيه أن يسجله في المكتبة.', lines: 2 }),
        question('short_answer', 2, 'اشرح قول المعلم: «القراءة غذاء العقل».', { expected: 'القراءة تنمي العقل وتغنيه بالمعارف.', lines: 2 }),
        question('short_answer', 2, 'استخرج من النص كلمة تدل على المكان.', { expected: 'المكتبة / الرفوف / المدينة', lines: 1 }),
        question('reorder', 3, 'رتب الأحداث حسب ورودها في النص.', { sentences: ['رافق المعلم التلاميذ إلى المكتبة.', 'شرحت أمينة المكتبة ترتيب الكتب.', 'قرأ التلاميذ في هدوء.', 'حكى كل تلميذ ما فهمه.'] }),
        question('short_answer', 2, 'ضع عنوانا مناسبا للنص.', { expected: 'جواب حر: «يوم في المكتبة»…', lines: 1 }),
        question('short_answer', 2, 'ما القيمة التي يدعو إليها النص؟', { expected: 'حب القراءة والمطالعة.', lines: 1 }),
      ]),
      createPart('التراكيب', 6, [
        question('mcq', 2, 'في جملة «اختار يوسف كتابا»، كلمة «كتابا» هي:', { choices: [['فاعل'], ['مفعول به', true], ['مبتدأ']] }),
        question('fill_blank', 2, 'أكمل بخبر مناسب: الكتابُ ______.', { expected: 'صديقٌ / مفيدٌ' }),
        question('short_answer', 2, 'حوّل الجملة إلى جملة اسمية: «قرأ التلاميذ القصة».', { expected: 'التلاميذ قرؤوا القصة.', lines: 1 }),
      ]),
      createPart('الصرف والتحويل', 6, [
        question('fill_blank', 2, 'صرّف الفعل بين القوسين في الماضي مع المتكلم: (اختار) ______ كتابا.', { expected: 'اخترتُ' }),
        question('short_answer', 2, 'حوّل الجملة إلى المثنى: «جلس التلميذ في القسم».', { expected: 'جلس التلميذان في القسم.', lines: 1 }),
        question('short_answer', 2, 'حوّل الجملة إلى المستقبل: «يقرأ يوسف كتابا».', { expected: 'سيقرأ يوسف كتابا.', lines: 1 }),
      ]),
      createPart('الإملاء', 3, [
        question('fill_blank', 1.5, 'أكمل بالتاء المربوطة أو المبسوطة: ذهبت فاطمـ___ إلى المكتبـ___.', { expected: 'فاطمة – المكتبة' }),
        question('fill_blank', 1.5, 'اكتب الهمزة المناسبة: قر___ يوسف كتابا عن السما___.', { expected: 'قرأ – السماء' }),
      ]),
      createPart('التعبير الكتابي', 5, [
        question('writing', 5, 'اكتب فقرة من خمسة أسطر تحكي فيها عن كتاب قرأته وأعجبك.', {
          expected: 'احترام الموضوع (2 ن) · سلامة اللغة (2 ن) · التنظيم والخط (1 ن)',
          lines: 7,
        }),
      ]),
    ],
  };
}

type Content = Omit<ExamPaper, 'title' | 'header'>;
const arabic = (parts: Content['parts'], text: Content['text'] = { none: true, title: '', body: '' }): Content => ({ version: 1, language: 'ar', text, parts });
const table = (columns: string[], rows: string[][]) => ({ columns, rows });

// Level 3, after the school's own papers (المراقبة المستمرة، المستوى الثالث).
const CE3: Record<(typeof CLASS_TEST_TEMPLATES)[number], { component: string; content: () => Content }> = {
  'ce3-ar-reading': {
    component: 'الفهم المقروء',
    content: () => arabic([
      createPart('', 0, [
        question('matching', 2, 'ألون الكلمة ومعناها بنفس اللون :', { pairs: [['تمارس', 'تزاول'], ['ينذر', 'يحذر'], ['يهمس', 'يتحدث بصوت خافت']] }),
        question('mcq', 1, 'أضع علامة في خانة العنوان المناسب للنص :', { choices: [['حديقة جدي', true], ['رحلة مع الجد'], ['حزن الطبيعة']] }),
        question('fill_blank', 2, 'ما هو جمع : حديقة : ______\nما هو مفرد : أوتار : ______', { expected: 'حدائق – وتر' }),
        question('short_answer', 2, 'بماذا يتصف فصل الشتاء حسب النص ؟', { expected: 'غاضب وقاسٍ، وأمطاره تاج للطهارة والنقاء.', lines: 2 }),
        question('short_answer', 2, 'ما الجملة التي تبين جمال فصل الربيع ؟', { expected: 'يقبل الربيع ليلهو بريشته المبدعة فيلون لوحته الفنية بسحر يفوق الخيال.', lines: 2 }),
        question('short_answer', 1, 'ما هو الفصل المفضل لديك ؟ ولماذا ؟', { expected: 'جواب حر.', lines: 2 }),
      ]),
    ], {
      none: false,
      title: 'حديقة جدي',
      body: 'في ربوع حديقة جدي تتصالح الفصول، وتمارس حريتها من غير تصنع أو تزييف. فالشتاء غاضب وقاسٍ وأمطاره تاج للطهارة والنقاء، ولا تفتر همة الرياح والعواصف فيه حتى يقبل الربيع ليلهو بريشته المبدعة فيلون لوحته الفنية بسحر يفوق الخيال.\nأما الخريف الهادئ فلم يبق له سوى القيام بدور الحكم بين الصيف والشتاء، لكنه ينذر المصطافين بضرورة إعداد العدة للهرب من غضب الشتاء القادم.\nتبقى حديقة جدي دائما في بالي، ففي ربوعها نشأت، وما ارتوى عطشي بعد من جمالها وسحرها الذي يحرك أوتار فؤادي ويهمس في أذني بأسرار الجمال.',
    }),
  },
  'ce3-ar-spelling': {
    component: 'الإملاء',
    content: () => arabic([
      createPart('', 0, [
        question('table', 2, 'أتمم الجدول حسب المطلوب مع الشكل :', { table: table(['الكلمات', 'ال', 'لل'], [['مدير', '', ''], ['صورة', '', ''], ['مطالعة', '', ''], ['رياضة', '', '']]) }),
        question('transform', 3, 'أحول الاسم المنقوص في الجمل التالية إلى اسم منقوص منون :', {
          example: false,
          pairs: [['يدافع المحامي أمام القاضي .', 'يدافع محامٍ أمام قاضٍ .'], ['يجري الماء في السواقي .', 'يجري الماء في سواقٍ .'], ['التقيت بالراعي في الحقل .', 'التقيت براعٍ في الحقل .']],
        }),
        question('fill_blank', 3, 'أضع في كل فراغ ما يناسب من علامات الترقيم : ( ،  .  ؟  !  : )\nقال مراد ___ اشتريت لعبة جديدة ___\nما أروع هذه السيارة ___\nلماذا لا تلعب معنا ___\nالماء ضروري للحياة ___ ولا وجود بدونه ___', { expected: ': . – ! – ؟ – ، .' }),
        question('transform', 2, 'أحول كما في المثال :', {
          example: true,
          pairs: [['الفتى', 'فتى'], ['المجرى', 'مجرى'], ['المرعى', 'مرعى'], ['الهدى', 'هدى'], ['المرمى', 'مرمى']],
        }),
      ]),
    ]),
  },
  'ce3-ar-structures': {
    component: 'التراكيب',
    content: () => arabic([
      createPart('', 0, [
        question('fill_blank', 2, 'أكمل الجمل بالحال المناسبة مما يلي : مبتسما – منتصرا – مسرعا\nعاد الفريق الوطني ______ .\nدخل الأستاذ ______ .\nجاء القطار ______ .', { expected: 'منتصرا – مبتسما – مسرعا' }),
        question('short_answer', 1.5, 'أحيط الحال بدائرة في الجمل التالية :\nوصل علي مسرورا .\nوقف التلميذ مندهشا .\nأنهى أبي عمله متعبا .', { expected: 'مسرورا – مندهشا – متعبا', lines: 0 }),
        question('fill_blank', 1.5, 'أملأ الفراغ بما يناسب :\nاشترى حسام كرة ______ .\nعاد الطفل من المدرسة ______ .\nترتدي الممرضة وزرة ______ .', { expected: 'جواب حر (نعت مناسب)' }),
        question('transform', 1.5, 'أحول الاسم من المفرد إلى المثنى :', {
          example: false,
          pairs: [['شجرة', 'شجرتان'], ['طفل', 'طفلان'], ['مهندس', 'مهندسان'], ['بنت', 'بنتان'], ['مدرسة', 'مدرستان'], ['قلم', 'قلمان']],
        }),
        question('transform', 1.5, 'أحول من الجمع إلى المفرد :', {
          example: false,
          pairs: [['كتب', 'كتاب'], ['حيوانات', 'حيوان'], ['ممرضون', 'ممرض'], ['طاولات', 'طاولة'], ['حدائق', 'حديقة'], ['أوتار', 'وتر']],
        }),
        question('transform', 1, 'أحول من المثنى إلى الجمع :', {
          example: false,
          pairs: [['ولدان', 'أولاد'], ['سيارتان', 'سيارات'], ['معلمان', 'معلمون'], ['طبيبتان', 'طبيبات']],
        }),
        question('fill_blank', 1, 'أنسج على غرار :\nعندما تسافر إلى الجبل في فصل الشتاء سوف ترى الثلوج الكثيفة .\nعندما ______ سوف ______ .', { expected: 'جواب حر' }),
      ]),
    ]),
  },
  'ce3-ar-written': {
    component: 'التطبيقات الكتابية',
    content: () => arabic([
      createPart('', 0, [
        question('table', 2, 'أنجز كما في المثال :', { table: table(['الماضي', 'المضارع', 'الأمر'], [['سمع', 'أسمع', 'استمع'], ['خرج', '', ''], ['عمل', '', ''], ['حضر', '', '']]) }),
        question('table', 2, 'أحول حسب المطلوب :', { table: table(['أنتَ', 'أنتما', 'أنتم'], [['أسافر', '', ''], ['جريت', '', ''], ['ابتعد', '', ''], ['فزت', '', '']]) }),
        question('table', 2, 'أحول حسب المطلوب :', { table: table(['اسم مفرد', 'اسم مثنى', 'اسم جمع'], [['كتاب', '', ''], ['', 'مهندسان', ''], ['', '', 'طاولات']]) }),
        question('short_answer', 1.5, 'أستخرج مما يلي جملا مبدوءة بفعل أمر :\nإذا هبت الريح الباردة ، ابتهج يا فلاح واستعد للزراعة !\nوإذا هطلت الأمطار ، وسالت الجداول ، ازرع بذورك !', { expected: 'ابتهج يا فلاح – استعد للزراعة – ازرع بذورك', lines: 2 }),
        question('fill_blank', 1.5, 'أكمل الجمل بالحال المناسب :\nعاد الفريق الوطني ______ .\nدخل الأستاذ ______ .\nجاء القطار ______ .', { expected: 'منتصرا – مبتسما – مسرعا' }),
        question('transform', 1, 'أحول حسب المطلوب : يسقي البستاني الزهور', {
          example: false,
          pairs: [['أنا', 'أسقي الزهور'], ['أنتَ', 'تسقي الزهور'], ['أنتم', 'تسقون الزهور'], ['أنتن', 'تسقين الزهور'], ['هم', 'يسقون الزهور'], ['هن', 'يسقين الزهور']],
        }),
      ]),
    ]),
  },
  'ce3-ar-writing': {
    component: 'التعبير الكتابي',
    content: () => arabic([
      createPart('صديقي يزورني', 0, [
        question('fill_blank', 6, 'أكمل النص بالكلمات المناسبة :\nفي صباح يوم ______ ، كنت في غرفة ______ وأتناول ______ ، ______ دق باب بيتنا ، أسرعت إلى فتح الباب ، فإذا بصديقي ______ يحمل ______ . سلمت عليه ، وقلت له مرحبا به : « ______ » .\n______ توجهنا إلى حجرتي ، شرعنا في مراجعة ______ ، ______ أنهينا ______ لعبنا قليلا .\nفي ختام الزيارة رافقت صديقي إلى باب بيتنا ، هناك ودعته قائلا : « ______ » .\nفقال : « ______ »', { expected: 'جواب حر' }),
        question('reorder', 4, 'أرتب الجمل الآتية لأكون نصا عن الصداقة :', {
          sentences: ['الصداقة كنز ثمين في حياة الإنسان', 'فالصديق الحقيقي يساعد صديقه وقت الحاجة', 'نلعب معا ونتقاسم الأدوات المدرسية', 'لذلك يجب أن نحافظ على أصدقائنا ونحترمهم'],
        }),
      ]),
    ]),
  },
};

const CLASS_TEST_HEADER: Partial<ExamPaperHeader> = {
  kind: 'continuous', subject: 'اللغة العربية', level: 'المستوى الثالث', session: 'المراقبة المستمرة 1 للأسدس الأول',
  duration: '', showPoints: true,
};

/** What a level-3 template covers: "الفهم المقروء". */
export const classTestComponent = (template: (typeof CLASS_TEST_TEMPLATES)[number]) => CE3[template].component;

/** The name a level-3 template suggests: "الفهم المقروء – المستوى الثالث". */
export const classTestTitle = (template: (typeof CLASS_TEST_TEMPLATES)[number]) => `${CE3[template].component} – المستوى الثالث`;

const TEMPLATE_HEADER = {
  fr: { kind: 'provincial', subject: 'Langue française', level: 'Sixième année primaire', duration: '1h30' },
  ar: { kind: 'provincial', subject: 'اللغة العربية', level: 'السنة السادسة ابتدائي', duration: '1h30' },
} as const;

/**
 * The paper a template gives, keeping what the teacher already set that the
 * template does not decide: the name (when there is one), the school, the
 * direction, the session and the mark's scale.
 */
export function applyTemplate(current: ExamPaper, template: ExamPaperTemplate): ExamPaper {
  // The mark's scale is the exam's: the template's points are brought to it, or kept where a question would pass its most.
  return scalePaperPoints(templatePaper(withoutScoring(current), template), current.header.totalPoints);
}

function templatePaper(current: ExamPaper, template: ExamPaperTemplate): ExamPaper {
  if (template === 'blank') {
    return clearedPaper(emptyPaper({ title: current.title, language: current.language, header: current.header }));
  }
  const suggested = [...Object.values(SUGGESTED_TITLE), ...Object.values(MATH_TITLE), ...CLASS_TEST_TEMPLATES.map(classTestTitle)];
  const keepsTitle = Boolean(current.title.trim()) && !suggested.includes(current.title.trim());
  if (template in CE3) {
    const ce3 = CE3[template as (typeof CLASS_TEST_TEMPLATES)[number]];
    return {
      ...ce3.content(),
      title: keepsTitle ? current.title : classTestTitle(template as (typeof CLASS_TEST_TEMPLATES)[number]),
      header: { ...current.header, ...CLASS_TEST_HEADER, component: ce3.component },
    };
  }
  // A class test's line ("المراقبة المستمرة 1…") is no exam session.
  const session = current.header.kind === 'continuous' ? '' : current.header.session;
  if (template === 'ce6-math-ar' || template === 'ce6-math-fr') {
    const content = MATH_TEMPLATES[template]();
    return {
      ...content,
      title: keepsTitle ? current.title : MATH_TITLE[content.language],
      header: { ...current.header, kind: 'provincial', ...MATH_HEADER[content.language], component: '', showPoints: true, session },
    };
  }
  const language: ExamPaperLanguage = template === 'ce6-ar' ? 'ar' : 'fr';
  const content = language === 'ar' ? arabicCe6() : frenchCe6();
  return {
    ...content,
    // A name another template suggested is that template's, not the teacher's.
    title: keepsTitle ? current.title : SUGGESTED_TITLE[language],
    header: { ...current.header, ...TEMPLATE_HEADER[language], component: '', showPoints: true, session },
  };
}
