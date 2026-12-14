import type { ExamPaperQuestion } from '@sms/contracts';
import { isMathLine } from './paperMath';

/**
 * The answer key's arithmetic. A calculation as the paper prints it,
 * « 345 – (24,56 + 7,298) » or « (1 – 3/4) : (2/3 + 5/6) = », worked out
 * exactly in fractions of whole numbers, so the key's results can be
 * calculated rather than typed, and a mistyped one is caught before the paper
 * is printed. Pure functions, shared by the editor, the paper's checks and the
 * tests.
 */

/** BigInt's literals (0n) need ES2020, past the dashboard's target. */
const [ZERO, ONE, TWO, FIVE, TEN, HUNDRED] = [0, 1, 2, 5, 10, 100].map(BigInt);

/** An exact number: n/d in lowest terms, d > 0. */
export type Exact = { n: bigint; d: bigint };

function exact(n: bigint, d: bigint): Exact | null {
  if (d === ZERO) return null;
  if (d < ZERO) { n = -n; d = -d; }
  let a = n < ZERO ? -n : n, b = d;
  while (b) [a, b] = [b, a % b];
  return { n: n / a, d: d / a };
}

const add = (a: Exact, b: Exact) => exact(a.n * b.d + b.n * a.d, a.d * b.d);
const subtract = (a: Exact, b: Exact) => exact(a.n * b.d - b.n * a.d, a.d * b.d);
const multiply = (a: Exact, b: Exact) => exact(a.n * b.n, a.d * b.d);
const divide = (a: Exact, b: Exact) => exact(a.n * b.d, a.d * b.n);
const same = (a: Exact, b: Exact) => a.n === b.n && a.d === b.d;

type Sign = '+' | '-' | '×' | '÷' | '/' | '%' | '(' | ')';
type Token = { number: Exact; decimal: boolean } | { sign: Sign };

/**
 * The signs a calculation is written with. A paper divides with ÷ in an
 * operation to set out and with « : » between fractions; « / » is a
 * fraction's bar. A keyboard's x, * and - stand for × and −.
 */
const SIGNS: Record<string, Sign> = {
  '+': '+', '-': '-', '–': '-', '−': '-',
  '×': '×', x: '×', X: '×', '*': '×', '·': '×',
  '÷': '÷', ':': '÷', '/': '/', '%': '%',
  '(': '(', '[': '(', ')': ')', ']': ')',
};

/** « 75 000 » and « 1 000 000 » are one number: a space before three digits that end it. */
const THOUSANDS = /(\d)\s+(?=\d{3}(?!\d))/gu;
const NUMBER = /^\d+(?:[.,]\d+)?/u;
/** Longer numbers are not a primary-school calculation, and would only be typed by mistake. */
const MAX_DIGITS = 15;

function tokenize(text: string): Token[] | null {
  const source = text.replace(THOUSANDS, '$1');
  const tokens: Token[] = [];
  for (let at = 0; at < source.length;) {
    if (/\s/u.test(source[at])) { at++; continue; }
    const number = NUMBER.exec(source.slice(at));
    if (number) {
      if (number[0].length > MAX_DIGITS) return null;
      const [whole, places = ''] = number[0].split(/[.,]/u);
      const value = exact(BigInt(whole + places), TEN ** BigInt(places.length));
      if (!value) return null;
      tokens.push({ number: value, decimal: places.length > 0 });
      at += number[0].length;
      continue;
    }
    const sign = SIGNS[source[at]];
    if (!sign) return null;
    tokens.push({ sign });
    at++;
  }
  return tokens;
}

/**
 * The tokens' value, with the usual order: brackets, then a fraction's bar,
 * then × and ÷, then + and −. The bar binds first, as the paper stacks it:
 * « 1/4 : 3/2 » is a quarter divided by three halves.
 */
function evaluate(tokens: Token[]): Exact | null {
  let at = 0;
  const isSign = (sign: Sign) => { const token = tokens[at]; return Boolean(token && 'sign' in token && token.sign === sign); };
  const take = (...signs: Sign[]) => { const token = tokens[at]; if (token && 'sign' in token && signs.includes(token.sign)) { at++; return token.sign; } return null; };

  const primary = (): Exact | null => {
    const token = tokens[at];
    if (!token) return null;
    if ('number' in token) { at++; return token.number; }
    if (!take('(')) return null;
    const value = sum();
    return value && take(')') ? value : null;
  };
  const percent = (): Exact | null => {
    let value = primary();
    while (value && take('%')) value = divide(value, { n: HUNDRED, d: ONE });
    return value;
  };
  const signed = (): Exact | null => {
    if (take('+')) return signed();
    if (!take('-')) return percent();
    const value = signed();
    return value && exact(-value.n, value.d);
  };
  const fraction = (): Exact | null => {
    let value = signed();
    while (value && isSign('/')) { at++; const below = signed(); value = below && divide(value, below); }
    return value;
  };
  const product = (): Exact | null => {
    let value = fraction();
    for (let sign = take('×', '÷'); value && sign; sign = take('×', '÷')) {
      const next = fraction();
      value = next && (sign === '×' ? multiply(value, next) : divide(value, next));
    }
    return value;
  };
  const sum = (): Exact | null => {
    let value = product();
    for (let sign = take('+', '-'); value && sign; sign = take('+', '-')) {
      const next = product();
      value = next && (sign === '+' ? add(value, next) : subtract(value, next));
    }
    return value;
  };

  const value = sum();
  return value && at === tokens.length ? value : null;
}

export type Calculation = {
  value: Exact;
  /** Written with a fraction: its result is a fraction too, 1/6. */
  fractions: boolean;
  /** Written with a decimal number: its result is a decimal, 313,142. */
  decimals: boolean;
  /** A whole number divided by another, as a division set out by hand: its quotient and remainder. */
  division?: { quotient: bigint; remainder: bigint };
};

/**
 * A calculation as written, an « = » and dots or a line to fill after it
 * allowed: « 483 × 7,09 », « (1 – 3/4) : (2/3 + 5/6) = ». Null for anything
 * else: a lone number, a sentence, a calculation already answered
 * (« 3 + 4 = 7 »), a division by zero.
 */
export function readCalculation(text: string): Calculation | null {
  const body = text.trim().replace(/\s*=[\s._…]*$/u, '');
  if (!body || body.includes('=')) return null;
  const tokens = tokenize(body);
  if (!tokens || !tokens.some((token) => 'sign' in token && token.sign !== '(' && token.sign !== ')')) return null;
  const value = evaluate(tokens);
  if (!value) return null;
  const calculation: Calculation = {
    value,
    fractions: tokens.some((token) => 'sign' in token && token.sign === '/'),
    decimals: tokens.some((token) => 'number' in token && token.decimal),
  };
  const [left, sign, right] = tokens;
  if (tokens.length === 3 && 'number' in left && !left.decimal && 'sign' in sign && sign.sign === '÷' && 'number' in right && !right.decimal && right.number.n > ZERO) {
    calculation.division = { quotient: left.number.n / right.number.n, remainder: left.number.n % right.number.n };
  }
  return calculation;
}

/** « 12049 » as « 12 049 »: a number of five digits or more is printed in groups of three. */
const grouped = (whole: string) => (whole.length < 5 ? whole : whole.replace(/\B(?=(\d{3})+(?!\d))/gu, ' '));

/** The value as a decimal with a comma, « 313,142 », when it has one that ends; null for 1/3. */
function decimalText(value: Exact): string | null {
  let rest = value.d, twos = 0, fives = 0;
  while (rest % TWO === ZERO) { rest /= TWO; twos++; }
  while (rest % FIVE === ZERO) { rest /= FIVE; fives++; }
  if (rest !== ONE) return null;
  const places = Math.max(twos, fives);
  const scaled = (value.n * TEN ** BigInt(places)) / value.d;
  const digits = (scaled < ZERO ? -scaled : scaled).toString().padStart(places + 1, '0');
  const whole = digits.slice(0, digits.length - places);
  return `${scaled < ZERO ? '−' : ''}${grouped(whole)}${places ? `,${digits.slice(digits.length - places)}` : ''}`;
}

const fractionText = (value: Exact) => `${value.n < ZERO ? '−' : ''}${value.n < ZERO ? -value.n : value.n}/${value.d}`;

/**
 * The result the key prints: a whole number, a fraction in lowest terms for a
 * calculation with fractions, else a decimal. A whole number divided by
 * another that does not go exactly gives its quotient and remainder,
 * « 36 (reste 5) », in the paper's word (`remainder`). Null when the result
 * has no exact decimal and no such division: the teacher rounds it.
 */
export function resultText(calculation: Calculation, remainder: string): string | null {
  const { value, division } = calculation;
  if (value.d === ONE) return decimalText(value);
  if (calculation.fractions && !calculation.decimals) return fractionText(value);
  const decimal = decimalText(value);
  if (decimal) return decimal;
  if (division) return `${grouped(String(division.quotient))} (${remainder} ${division.remainder})`;
  return calculation.fractions ? fractionText(value) : null;
}

/** A unit after a result, « 4 500 dh », « 400 000 l », « 12 m2 »: left out when the value is read. */
const UNIT_AFTER = /\s*\p{L}[\p{L}\d²³]*\.?\s*$/u;

/** `value` cut, or rounded half up, to `places` decimals. */
function toPlaces(value: Exact, places: number, round: boolean) {
  const scale = TEN ** BigInt(places);
  const scaled = round ? (TWO * value.n * scale + value.d) / (TWO * value.d) : (value.n * scale) / value.d;
  return exact(scaled, scale);
}

/**
 * Whether `typed`, a result as the key gives it, says what the calculation
 * gives: read after its last « = », its unit left out. A result with no exact
 * decimal may be typed cut or rounded to the places the teacher keeps, « 2,33 »
 * for 7/3, and a division's as its quotient and remainder. Null when it
 * cannot be read as a number: words, not a mistake.
 */
export function typedMatches(calculation: Calculation, typed: string): boolean | null {
  const after = typed.slice(typed.lastIndexOf('=') + 1).trim().replace(/^[≈~]\s*/u, '');
  const { division } = calculation;
  if (division && division.remainder !== ZERO) {
    // Its last two numbers, whatever stands between: « 36 (reste 5) », « q = 36 ; r = 5 », « 437 ÷ 12 = 36 r 5 ».
    const numbers = (typed.replace(THOUSANDS, '$1').match(/\d+(?:[.,]\d+)?/gu) ?? []).slice(-2);
    if (numbers.length === 2 && numbers.every((number) => /^\d+$/u.test(number))) {
      return BigInt(numbers[0]) === division.quotient && BigInt(numbers[1]) === division.remainder;
    }
  }
  const text = after.replace(UNIT_AFTER, '').trim();
  const tokens = text ? tokenize(text) : null;
  const value = tokens && evaluate(tokens);
  if (!tokens || !value) return null;
  if (same(value, calculation.value)) return true;
  if (decimalText(calculation.value) !== null || calculation.value.n < ZERO) return false;
  // Rounded or cut only as one decimal number, never as a fraction.
  const [only] = tokens;
  if (tokens.length !== 1 || !('number' in only)) return false;
  const places = /[.,](\d+)/u.exec(text)?.[1].length ?? 0;
  return [false, true].some((round) => { const kept = toPlaces(calculation.value, places, round); return Boolean(kept && same(kept, value)); });
}

/** What a calculation's typed result says: nothing typed, its result, another, or what cannot be read as one. */
export type ResultStatus = 'empty' | 'match' | 'mismatch' | 'unknown';

export function resultStatus(calculation: Calculation | null, typed: string): ResultStatus {
  if (!typed.trim()) return 'empty';
  if (!calculation) return 'unknown';
  const matches = typedMatches(calculation, typed);
  return matches === null ? 'unknown' : matches ? 'match' : 'mismatch';
}

/** Each operation of an « operations » question, worked out, and what its typed result says. */
export function operationChecks(question: Pick<ExamPaperQuestion, 'pairs'>) {
  return question.pairs
    .filter((pair) => pair.left.trim())
    .map((pair) => {
      const calculation = readCalculation(pair.left);
      return { id: pair.id, calculation, status: resultStatus(calculation, pair.right) };
    });
}

/** A line's own label, « a) », « 2) » or « - », before its calculation. */
const LINE_LABEL = /^\s*(?:[-•]\s+|[A-Za-z]\s*[).]\s*|\d{1,2}\s*\)\s*)/u;

/**
 * The calculations a question's text asks for, one per line: a line that is a
 * calculation, « (1 – 3/4) : (2/3 + 5/6) = », not the instruction above it.
 */
export function promptCalculations(prompt: string): Calculation[] {
  return prompt.split('\n')
    .filter(isMathLine)
    .map((line) => readCalculation(line.replace(LINE_LABEL, '')))
    .filter((calculation): calculation is Calculation => calculation !== null);
}

/** A key's results, one per calculation: split at « ; », « ؛ » or a new line, kept with what separates them. */
const KEY_SEPARATOR = /([;؛\n])/u;
const keySegments = (key: string) => key.split(KEY_SEPARATOR).filter((piece, index) => index % 2 === 0 && piece.trim());

/**
 * What a key says of the calculations its question asks for, one result each
 * in order: « 1/4 : 3/2 = 1/6 » for one, « 7/4 ; 5/6 » for two. Unknown when it
 * gives another number of results, or one that cannot be read.
 */
export function keyStatus(calculations: readonly Calculation[], key: string): ResultStatus {
  if (!key.trim()) return 'empty';
  const segments = keySegments(key);
  if (!calculations.length || segments.length !== calculations.length) return 'unknown';
  const matches = calculations.map((calculation, index) => typedMatches(calculation, segments[index]));
  if (matches.includes(false)) return 'mismatch';
  return matches.every(Boolean) ? 'match' : 'unknown';
}

/** `segment` with its result after its last « = » (or in its place) set to `result`, its unit kept. */
function withFinal(segment: string, result: string) {
  const lead = /^\s*/u.exec(segment)![0];
  const trail = /\s*$/u.exec(segment)![0];
  const body = segment.trim();
  const equals = body.lastIndexOf('=');
  const unit = UNIT_AFTER.exec(body.slice(equals + 1))?.[0] ?? '';
  return `${lead}${equals >= 0 ? `${body.slice(0, equals + 1)} ` : ''}${result}${unit}${trail}`;
}

/**
 * The key with each result corrected and its working kept: « 1/4 : 3/2 = 1/5 »
 * becomes « 1/4 : 3/2 = 1/6 ». A key with another number of results than the
 * calculations is replaced by the results.
 */
export function correctedKey(key: string, results: readonly string[]): string {
  const pieces = key.split(KEY_SEPARATOR);
  if (keySegments(key).length !== results.length) return results.join(' ; ');
  let next = 0;
  return pieces.map((piece, index) => (index % 2 === 0 && piece.trim() ? withFinal(piece, results[next++]) : piece)).join('');
}

/** Whether a question's key gives a result its calculation does not: an operation's, or the one its text asks for. */
export function hasWrongResult(question: ExamPaperQuestion): boolean {
  if (question.type === 'operations') return operationChecks(question).some((check) => check.status === 'mismatch');
  if (question.type === 'short_answer') return keyStatus(promptCalculations(question.prompt), question.expected) === 'mismatch';
  return false;
}

/**
 * How the paper prints a calculation typed on a keyboard: x or * between two
 * numbers as ×. With `operation`, a - between them as −, in an operation to
 * set out, where it can only be a minus.
 */
export function printedSigns(text: string, operation = false) {
  const times = text.replace(/(?<=[\d)\]]\s*)[xX*](?=\s*[\d([])/gu, '×');
  return operation ? times.replace(/(?<=[\d)\]]\s*)-(?=\s*[\d([])/gu, '−') : times;
}
