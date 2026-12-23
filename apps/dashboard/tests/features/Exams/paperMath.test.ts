import { describe, expect, it } from 'bun:test';
import { withExamScale } from '@sms/contracts';
import {
  changeQuestionType, createQuestion, duplicateQuestion, emptyPaper, normalizePaper, paperIssues, paperPoints, partPoints, questionIssues,
} from '@/features/Exams/paper/config/examPaperModel';
import { applyTemplate } from '@/features/Exams/paper/config/examPaperTemplates';
import { MATH_TITLE } from '@/features/Exams/paper/config/mathTemplates';
import {
  chartScale, chartSnap, chartValue, figureSizeLimits, figureSquare, isLine, isMathLine, lineAcross, mathPieces, mirrorShapes, nextLabel, nextLineName, parseShapes, writeShapes,
} from '@/features/Exams/paper/config/paperMath';
import { parsePastedPaper } from '@/features/Exams/paper/config/pasteQuestions';

describe('the mathematics a paper prints', () => {
  it('stacks fractions and raises squared and cubed units, and leaves numbering, dates and speeds alone', () => {
    expect(mathPieces('(5/2 − 7/6) ÷ (3/4 + 4/5) =')).toEqual([
      '(', { fraction: ['5', '2'] }, ' − ', { fraction: ['7', '6'] }, ') ÷ (', { fraction: ['3', '4'] }, ' + ', { fraction: ['4', '5'] }, ') =',
    ]);
    expect(mathPieces('15,5 hm2 1500 ca = …… ha ; 16m3')).toEqual(['15,5 ', { unit: 'hm', power: '2' }, ' 1500 ca = …… ha ; 16', { unit: 'm', power: '3' }]);
    for (const plain of ['1/ 345 – (24,56 + 7,298) =', 'le 12/06/2021', '30 km/h', 'mm2x', 'gram2']) expect(mathPieces(plain)).toEqual([plain]);
  });

  it('prints a calculation left to right, never a sentence', () => {
    for (const line of ['(1 – 3/4) : (2/3 + 5/6) =', '272,6 kg 436 q 9845 hg = ________ t', '483 × 7,09 =']) expect(isMathLine(line)).toBe(true);
    for (const line of ['أحسب ثم اختزل إن أمكن:', 'Une piscine mesure 25 m sur 8 m =', 'Calcule 3 + 4', '']) expect(isMathLine(line)).toBe(false);
  });

  it('reads shapes as labelled points: closed by repeating the first label, open otherwise, and names the lines it cannot read', () => {
    const { shapes, errors } = parseShapes('A 3,1 B 9,1 C 9,5 D 3,5 A\nE 2 , 1.5 O 6,7 F 12,7\n_ 1,1\nG 4,4 Z\nnot a shape');
    expect(errors).toEqual([4, 5]);
    expect(shapes).toHaveLength(3);
    expect(shapes[0]).toMatchObject({ closed: true });
    expect(shapes[0].points.map((point) => point.label)).toEqual(['A', 'B', 'C', 'D']);
    expect(shapes[1]).toMatchObject({ closed: false, points: [{ label: 'E', x: 2, y: 1.5 }, { label: 'O', x: 6, y: 7 }, { label: 'F', x: 12, y: 7 }] });
    expect(shapes[2].points).toEqual([{ label: '', x: 1, y: 1 }]);
    // A label alone names a point given on an earlier line.
    expect(parseShapes('A 1,1 B 5,1\nB C 5,4').shapes[1].points.map((point) => point.label)).toEqual(['B', 'C']);
    expect(parseShapes('').errors).toEqual([]);
  });

  it('reads chart values as typed and puts them on a round scale', () => {
    expect([chartValue('17 430'), chartValue('2,5'), chartValue('2.5'), chartValue('abc'), chartValue('')]).toEqual([17430, 2.5, 2.5, null, null]);
    expect(chartScale(90)).toEqual({ top: 90, step: 10 });
    expect(chartScale(163)).toEqual({ top: 180, step: 20 });
    expect(chartScale(40350)).toEqual({ top: 45000, step: 5000 });
    expect(chartScale(0)).toEqual({ top: 10, step: 1 });
  });
});

describe('the mathematics questions', () => {
  it('start with what each type prints and keep it through a change of type', () => {
    expect(createQuestion('operations')).toMatchObject({ lines: 6 });
    expect(createQuestion('operations').pairs).toHaveLength(3);
    expect(createQuestion('chart')).toMatchObject({ lines: 3 });
    expect(createQuestion('chart').pairs).toHaveLength(4);
    expect(createQuestion('figure').figure).toEqual({ grid: true, columns: 32, rows: 10, axis: null, shapes: '' });
    const short = createQuestion('short_answer', { prompt: 'x', pairs: [] });
    expect(changeQuestionType(short, 'operations').pairs).toHaveLength(3);
    expect(changeQuestionType({ ...short, lines: 0 }, 'operations').lines).toBe(6);
  });

  it('say what each still lacks', () => {
    const operations = createQuestion('operations', { prompt: 'Pose et effectue :' });
    expect(questionIssues(operations)).toEqual(['operations']);
    expect(questionIssues({ ...operations, pairs: [{ id: 'a', left: '483 × 7,09', right: '' }] })).toEqual([]);
    const chart = createQuestion('chart', { prompt: 'Lis le diagramme.', pairs: [{ id: 'a', left: '2019', right: '90' }, { id: 'b', left: '2020', right: 'beaucoup' }] });
    expect(questionIssues(chart)).toEqual(['bars']);
    const figure = createQuestion('figure', { prompt: 'Construis.' });
    expect(questionIssues(figure)).toEqual([]);
    expect(questionIssues({ ...figure, figure: { ...figure.figure, shapes: 'A 1,1 B' } })).toEqual(['shapes']);
  });

  it('give a paper saved before them a figure, and copy it with the question', () => {
    const paper = emptyPaper();
    const legacy = createQuestion('short_answer', { prompt: 'x' }) as Partial<ReturnType<typeof createQuestion>>;
    delete legacy.figure;
    paper.parts[0].questions.push(legacy as ReturnType<typeof createQuestion>);
    expect(normalizePaper(paper).parts[0].questions[0].figure).toEqual({ grid: true, columns: 32, rows: 10, axis: null, shapes: '' });
    const drawn = createQuestion('figure', { prompt: 'y', figure: { grid: false, columns: 20, rows: 6, axis: 10, shapes: 'A 1,1 B 2,2' } });
    paper.parts[0].questions = [drawn];
    const { paper: copied, id } = duplicateQuestion(paper, drawn.id);
    const copy = copied.parts[0].questions.find((question) => question.id === id)!;
    expect(copy.figure).toEqual(drawn.figure);
    expect(copy.figure).not.toBe(drawn.figure);
  });
});

describe('the CE6 mathematics templates', () => {
  const base = withExamScale(emptyPaper({ header: { school: 'École Al Amal', direction: 'Agadir', session: 'juin 2027' } }), 40);

  for (const [template, language] of [['ce6-math-ar', 'ar'], ['ce6-math-fr', 'fr']] as const) {
    it(`${template}: four domains, 13 + 11 + 13 + 3 points, every question type complete, nothing to fix`, () => {
      const paper = applyTemplate(base, template);
      expect(paper.language).toBe(language);
      expect(paper.title).toBe(MATH_TITLE[language]);
      expect(paper.header).toMatchObject({ kind: 'provincial', school: 'École Al Amal', direction: 'Agadir', session: 'juin 2027', showPoints: true, totalPoints: 40 });
      expect(paper.header.subject).toBe(language === 'ar' ? 'الرياضيات' : 'Mathématiques');
      expect(paper.text.none).toBe(true);
      expect(paper.parts.map((part) => part.planned)).toEqual([13, 11, 13, 3]);
      expect(paper.parts.map(partPoints)).toEqual([13, 11, 13, 3]);
      expect(paperPoints(paper)).toBe(40);
      const types = new Set(paper.parts.flatMap((part) => part.questions.map((question) => question.type)));
      for (const type of ['operations', 'figure', 'chart', 'fill_blank', 'short_answer'] as const) expect(types.has(type)).toBe(true);
      expect(paperIssues(paper)).toEqual([]);
    });

    it(`${template}: brought to an exam marked out of 20 with nothing to fix`, () => {
      const paper = applyTemplate(withExamScale(base, 20), template);
      expect(paperPoints(paper)).toBe(20);
      expect(paperIssues(paper)).toEqual([]);
    });
  }

  it('answers its operations right, for the key', () => {
    const operations = applyTemplate(base, 'ce6-math-fr').parts[0].questions[0].pairs;
    const value = (text: string) => Number(text.replace(/\s/gu, '').replace(',', '.'));
    expect(value('345') - (value('24,56') + value('7,298'))).toBeCloseTo(value(operations[0].right), 6);
    expect(value('483') * value('7,09')).toBeCloseTo(value(operations[1].right), 6);
    expect(value('87,522') / value('174')).toBeCloseTo(value(operations[2].right), 6);
  });
});

describe('a mathematics paper pasted from Word', () => {
  it('joins the operations numbered under "ضع وأنجز" into one operations question', () => {
    const { questions } = parsePastedPaper([
      'الامتحان الموحد الإقليمي لنيل شهادة الدروس الابتدائية',
      '1- أضع وأنجز ما يلي: (7ن)',
      '2- (3495,07–27,345)+598 = 2ن',
      '3- 876 x 49,03 = 2ن',
      '4- 87,522 ÷ 174 = 3ن',
      '5- أحسب ما يلي: (3ن)',
      '(5/2 − 7/6) ÷ (3/4 + 4/5) =',
    ].join('\n'));
    expect(questions.map((question) => question.type)).toEqual(['operations', 'short_answer']);
    expect(questions[0]).toMatchObject({ prompt: 'أضع وأنجز ما يلي:', points: 7 });
    expect(questions[0].pairs.map((pair) => pair.left)).toEqual(['(3495,07–27,345)+598', '876 x 49,03', '87,522 ÷ 174']);
    expect(questions[1]).toMatchObject({ points: 3 });
  });

  it('splits operations written side by side, as "1/ … 2/ …"', () => {
    const { questions } = parsePastedPaper([
      '1) Pose et effectue : (7,5p)',
      '1/ 345 – (24,56 + 7,298) =    2/ 483 x 7,09 =    3/ 25 905 : 82,5 =',
    ].join('\n'));
    expect(questions).toHaveLength(1);
    expect(questions[0]).toMatchObject({ type: 'operations', points: 7.5 });
    expect(questions[0].pairs.map((pair) => pair.left)).toEqual(['345 – (24,56 + 7,298)', '483 x 7,09', '25 905 : 82,5']);
  });
});

// What is drawn on the grid is written back as the text the figure keeps.
describe('shapes drawn on the grid', () => {
  it('writes the shapes back as they read, a shared point by its name', () => {
    const text = 'A 3,1 B 9,1 C 9,5 D 3,5 A\nB E 12,3\nF 1.5,2';
    const { shapes } = parseShapes(text);
    expect(writeShapes(shapes)).toBe(text);
    expect(parseShapes(writeShapes(shapes)).shapes).toEqual(shapes);
    expect(writeShapes([])).toBe('');
    expect(writeShapes(parseShapes('_ 2,2 _ 4,4').shapes)).toBe('2,2 4,4');
  });

  it('names a new point with the first free letter', () => {
    expect(nextLabel([])).toBe('A');
    expect(nextLabel(parseShapes('A 1,1 C 2,2').shapes)).toBe('B');
    const alphabet = Array.from({ length: 26 }, (_, index) => `${String.fromCharCode(65 + index)} ${index},0`).join(' ');
    expect(nextLabel(parseShapes(alphabet).shapes)).toBe('A1');
  });

  it('mirrors the shapes across the axis, each point primed', () => {
    const { shapes } = parseShapes('E 2,1 F 6,1 G 5,4 E');
    expect(mirrorShapes(shapes, 8)).toEqual([{ closed: true, points: [
      { label: 'E′', x: 14, y: 1 }, { label: 'F′', x: 10, y: 1 }, { label: 'G′', x: 11, y: 4 },
    ] }]);
  });
});

describe('lines named on a figure', () => {
  it('reads a name in brackets as a line, its points unnamed, and writes it back', () => {
    const { shapes, errors } = parseShapes('_ 2,7 _ 14,2 (d)\nA 3,1 B 9,1 (d′)');
    expect(errors).toEqual([]);
    expect(shapes[0]).toEqual({ closed: false, name: 'd', points: [{ label: '', x: 2, y: 7 }, { label: '', x: 14, y: 2 }] });
    expect(shapes[1].name).toBe('d′');
    expect(isLine(shapes[0])).toBe(true);
    expect(writeShapes(shapes)).toBe('2,7 14,2 (d)\nA 3,1 B 9,1 (d′)');
    // Coordinates in brackets stay coordinates.
    expect(parseShapes('A (3,1) B (9,1)').shapes[0].name).toBeUndefined();
  });

  it('draws a line across the frame and names the next one', () => {
    expect(lineAcross({ x: 2, y: 2 }, { x: 4, y: 4 }, 10, 6)).toEqual([{ x: 0, y: 0 }, { x: 6, y: 6 }]);
    expect(lineAcross({ x: 3, y: 1 }, { x: 3, y: 5 }, 10, 6)).toEqual([{ x: 3, y: 0 }, { x: 3, y: 6 }]);
    expect(lineAcross({ x: 3, y: 1 }, { x: 3, y: 1 }, 10, 6)).toBeNull();
    expect(nextLineName(parseShapes('_ 1,1 _ 2,2 (d)').shapes)).toBe('d′');
    expect(mirrorShapes(parseShapes('_ 1,1 _ 2,2 (d)').shapes, 5)[0].name).toBe('d′');
  });

  it('prints 1 cm squares at their real size, half as many fitting the page', () => {
    expect(figureSquare({})).toBe(5);
    expect(figureSquare({ square: 10 })).toBe(10);
    expect(figureSizeLimits(5, { figureColumns: 36, figureRows: 40 })).toEqual({ columns: 36, rows: 40 });
    expect(figureSizeLimits(10, { figureColumns: 36, figureRows: 40 })).toEqual({ columns: 18, rows: 20 });
  });
});

describe('a bar pulled by hand', () => {
  it('stops on whole values, finer than the graduations where they are wide', () => {
    expect([1, 2, 5, 10, 20, 50, 100, 0.5, 0.1].map((step) => Number(chartSnap(step).toFixed(6)))).toEqual([1, 1, 1, 5, 10, 10, 50, 0.1, 0.1]);
  });
});
