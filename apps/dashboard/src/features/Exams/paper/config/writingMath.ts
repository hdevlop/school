import { isSchoolYear } from './schoolYears';

/**
 * The mathematics free writing prints from plain text, as typed, written in
 * the equation editor or imported from Word's equations: « 3/4 » or
 * « (x+1)/(x−1) » stacked, « x^2 » or « 10^(−3) » raised, « u_n » or
 * « u_(n+1) » lowered, « √16 » or « √(a+b) » under a radical, one inside
 * another: « √((x+1)/(2)) ». The text keeps every character, so typing, the
 * caret and undo work on it as on any words; only how it is drawn changes. A
 * bracket that groups an operand is not printed.
 */

/** A stretch of the text, `start` to `end`; `grouped`: in brackets that group it (not printed), `inner` the mathematics in them. */
export type MathPart = { start: number; end: number; grouped: boolean; inner: MathToken[] };

export type MathToken =
  | { kind: 'fraction'; start: number; end: number; num: MathPart; den: MathPart }
  /** `start` is the « ^ » or the « _ », not printed. */
  | { kind: 'power'; start: number; end: number; exponent: MathPart }
  | { kind: 'index'; start: number; end: number; index: MathPart }
  /** `start` is the radical sign, √ ∛ or ∜. */
  | { kind: 'root'; start: number; end: number; radicand: MathPart };

/** The digits of both scripts; « ٫ » is the decimal mark of the Arabic ones. */
const NUMBER = String.raw`\p{Nd}+(?:[.,٫]\p{Nd}+)?`;
const LETTER = 'A-Za-zΑ-Ωα-ωء-غف-ي';
const DIGIT = /\p{Nd}/u;
const NUMBER_AT = new RegExp(NUMBER, 'uy');
const ONE_LETTER = new RegExp(`^[${LETTER}]$`, 'u');
/** The most a pair of brackets groups: past it, they are words in brackets. */
const GROUP_MOST = 200;

/** Where the bracket opened at `at` closes, its own brackets balanced; -1 when it does not, or holds nothing. */
function groupEnd(text: string, at: number, limit: number) {
  let depth = 0;
  const last = Math.min(limit, at + GROUP_MOST + 2);
  for (let index = at; index < last; index++) {
    const character = text[index];
    if (character === '\n' || character === '\u2028') return -1;
    if (character === '(') depth++;
    else if (character === ')' && --depth === 0) return text.slice(at + 1, index).trim() ? index + 1 : -1;
  }
  return -1;
}

/** The groups read so far, by where they open: a group is met again by the scan that goes into it, and read once. */
type Groups = Map<number, MathPart>;

/** What an operator takes at `at`: a number, a bracketed group or, for `letter`, one letter. */
function operandAt(text: string, at: number, limit: number, letter: boolean, groups: Groups): MathPart | null {
  const character = text[at];
  if (at >= limit || character === undefined) return null;
  if (character === '(') {
    const end = groupEnd(text, at, limit);
    if (end < 0) return null;
    let group = groups.get(at);
    if (!group) {
      group = { start: at, end, grouped: true, inner: scan(text, at + 1, end - 1, groups) };
      groups.set(at, group);
    }
    return group;
  }
  if (letter && ONE_LETTER.test(character)) return { start: at, end: at + 1, grouped: false, inner: [] };
  NUMBER_AT.lastIndex = at;
  const length = NUMBER_AT.exec(text)?.[0].length ?? 0;
  return length && at + length <= limit ? { start: at, end: at + length, grouped: false, inner: [] } : null;
}

/**
 * Whether a fraction's numerator starts at `num`: « 2021/06/12 », the « 4/5 »
 * of « 3,4/5 » and a number against a bracket are not fractions.
 */
function startsFraction(text: string, num: MathPart) {
  const before = text[num.start - 1] ?? '';
  if (DIGIT.test(before) || before === '/') return false;
  if (before === ')') return num.grouped;
  return !(/[.,٫]/u.test(before) && DIGIT.test(text[num.start - 2] ?? ''));
}

/** Whether it ends with `den`: a sentence's full stop or comma follows a fraction, a decimal's does not. */
function endsFraction(text: string, den: MathPart) {
  const after = text[den.end] ?? '';
  if (DIGIT.test(after) || after === '/') return false;
  if (after === '(') return den.grouped;
  return !(/[.,٫]/u.test(after) && DIGIT.test(text[den.end + 1] ?? ''));
}

/**
 * Whether « _ » at `at` lowers what follows: in brackets always; a number or
 * a letter only after something to carry it, « u_n », « CO_2 », never in a
 * name (« fichier_2 », « nom_de ») nor a blank (« ____ »).
 */
function lowers(text: string, at: number, index: MathPart) {
  if (text[at - 1] === '_' || text[index.end] === '_') return false;
  if (index.grouped || text[at - 1] === ')') return true;
  const base = /\p{L}+$/u.exec(text.slice(Math.max(0, at - 4), at))?.[0].length ?? 0;
  if (DIGIT.test(text[index.start])) return base > 0 && base < 4;
  return base === 1 && !/\p{L}/u.test(text[index.end] ?? '');
}

function scan(text: string, from: number, to: number, groups: Groups): MathToken[] {
  const tokens: MathToken[] = [];
  let at = from;
  while (at < to) {
    const character = text[at];
    let token: MathToken | null = null;
    let next = at + 1;
    if (character === '(' || DIGIT.test(character)) {
      const num = operandAt(text, at, to, false, groups);
      const den = num && text[num.end] === '/' && startsFraction(text, num) ? operandAt(text, num.end + 1, to, false, groups) : null;
      if (num && den && endsFraction(text, den) && !isSchoolYear(text, num.start, den.end)) token = { kind: 'fraction', start: at, end: den.end, num, den };
      // A number is one: its last digits start nothing of their own.
      else if (num && !num.grouped) next = num.end;
    } else if (character === '^') {
      const sign = text[at + 1] === '-' || text[at + 1] === '−' ? 1 : 0;
      const exponent = operandAt(text, at + 1 + sign, to, !sign, groups);
      if (exponent && !(sign && exponent.grouped)) token = { kind: 'power', start: at, end: exponent.end, exponent: { ...exponent, start: at + 1 } };
    } else if (character === '_') {
      const index = operandAt(text, at + 1, to, true, groups);
      if (index && lowers(text, at, index)) token = { kind: 'index', start: at, end: index.end, index };
    } else if (character === '√' || character === '∛' || character === '∜') {
      const radicand = operandAt(text, at + 1, to, true, groups);
      if (radicand) token = { kind: 'root', start: at, end: radicand.end, radicand };
    }
    if (token) { tokens.push(token); next = token.end; }
    at = next;
  }
  return tokens;
}

/** The mathematics in `text`, in order, never overlapping; what a group holds is in its operand. */
export const mathTokens = (text: string): MathToken[] => (/[/^_√∛∜]/u.test(text) ? scan(text, 0, text.length, new Map()) : []);

/** An exponent printed raised without brackets: a number, decimals and sign included, or one letter. */
export const EXPONENT = new RegExp(`^(?:[-−]?${NUMBER}|[${LETTER}])$`, 'u');
/** One operand: a number or a single letter. */
const OPERAND = new RegExp(`^(?:${NUMBER}|[${LETTER}])$`, 'u');
const ONE_NUMBER = new RegExp(`^${NUMBER}$`, 'u');

// ---------------------------------------------------------------------------
// Mathematics written
// ---------------------------------------------------------------------------

/**
 * Each term a number or bracketed: « x+1 » over 3 is « (x+1)/3 », never
 * « x+1/3 », which reads x + 1/3.
 */
export const writeFraction = (num: string, den: string) => [num, den].map((term) => (ONE_NUMBER.test(term) ? term : `(${term})`)).join('/');
export const writePower = (exponent: string) => `^${EXPONENT.test(exponent) ? exponent : `(${exponent})`}`;
export const writeRoot = (sign: string, radicand: string) => sign + (OPERAND.test(radicand) ? radicand : `(${radicand})`);
/** An index after `before`: bracketed unless it is read without. */
export const writeIndex = (before: string, index: string) =>
  OPERAND.test(index) && mathTokens(`${before}_${index}`).some((token) => token.kind === 'index' && token.start === before.length) ? `_${index}` : `_(${index})`;

const SUPERSCRIPTS: Record<string, string> = {
  0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻', '−': '⁻', '(': '⁽', ')': '⁾', n: 'ⁿ', i: 'ⁱ',
};
const SUBSCRIPTS: Record<string, string> = {
  0: '₀', 1: '₁', 2: '₂', 3: '₃', 4: '₄', 5: '₅', 6: '₆', 7: '₇', 8: '₈', 9: '₉', '+': '₊', '-': '₋', '−': '₋', '(': '₍', ')': '₎',
  a: 'ₐ', e: 'ₑ', o: 'ₒ', x: 'ₓ', h: 'ₕ', k: 'ₖ', l: 'ₗ', m: 'ₘ', n: 'ₙ', p: 'ₚ', s: 'ₛ', t: 'ₜ',
};

/** `text` in Unicode's raised or lowered characters, or null when one of them has none. */
export function scriptCharacters(text: string, raised: boolean): string | null {
  const table = raised ? SUPERSCRIPTS : SUBSCRIPTS;
  let out = '';
  for (const character of text) {
    const mapped = table[character];
    if (!mapped) return null;
    out += mapped;
  }
  return out || null;
}

/** What each raised or lowered character stands for; a minus is the mathematical one. */
const PLAIN_SCRIPTS = new Map([SUPERSCRIPTS, SUBSCRIPTS].flatMap((table, lowered) =>
  Object.entries(table).map(([plain, script]) => [script, { plain: plain === '-' ? '−' : plain, kind: lowered ? 'index' : 'power' }] as const)));
export const plainScript = (character: string) => PLAIN_SCRIPTS.get(character);

/**
 * `before` then `after`, each keeping its mathematics. Where writing them
 * together would change one (« 2 » then « 1/3 » read as 21/3, « x^1.5 » then
 * « 2 » as x^1.52, « (x+1)/3 » then « 2 » as over 32), a space keeps them
 * apart: « 2 1/3 », a whole and a fraction. Plain words that only become
 * mathematics together (« 3/ » then « 4 ») are joined as they are.
 */
export function joinMath(before: string, after: string): string {
  const joined = before + after;
  if (!before || !after) return joined;
  const found = new Set(mathTokens(joined).map((token) => `${token.kind}:${token.start}:${token.end}`));
  const kept = (tokens: MathToken[], shift: number) => tokens.every((token) => found.has(`${token.kind}:${token.start + shift}:${token.end + shift}`));
  return kept(mathTokens(before), 0) && kept(mathTokens(after), before.length) ? joined : `${before} ${after}`;
}

// ---------------------------------------------------------------------------
// Expressions: the mathematics with what it is written in
// ---------------------------------------------------------------------------

/** `drawn`: it holds a fraction, a power, an index or a root; else signs between operands alone. */
export type MathExpression = { start: number; end: number; drawn: boolean };

const SPACES = /[ \u00a0\u202f]*/uy;
/** What stands between two operands. */
const SIGN_AT = /[+\-−–×÷*·⋅=≠≈<>≤≥±:∈⊥∥]/uy;
/** The signs mathematics alone writes: « 2025 - 2026 » and « 3 : 5 » may be words. */
const SURE_SIGN = /[+−×÷=≠≈≤≥±]/u;
/** A keyboard minus between numbers, except a range of years. */
const SUBTRACTION = new RegExp(`^${NUMBER}${SPACES.source}-${SPACES.source}${NUMBER}$`, 'u');
const YEAR_RANGE = /^\p{Nd}{4}\s*-\s*\p{Nd}{4}$/u;
const FUNCTIONS = /^(?:sin|cos|tan|log|ln|exp|max|min|pgcd|ppcm)$/u;
/** Letters that may be a name in an expression (« x », « AB », « cos »): a longer word ends it. */
const NAME_AT = new RegExp(`[${LETTER}]+`, 'uy');
/** Where the pupil writes: « = ____ », « = …… ». */
const ROOM_AT = /_{3,}|\.{4,}|…+|□|\?/uy;
/** Written after an operand, and part of it. */
const AFTER_AT = /[²³⁰¹⁴-⁹⁺⁻⁼⁽⁾ⁿⁱ₀-₎ₐ-ₜ°′″'’%!]+/uy;

const matchAt = (pattern: RegExp, text: string, at: number) => { pattern.lastIndex = at; return pattern.exec(text)?.[0] ?? ''; };

/**
 * The expressions in a line of writing, in order: « 2x + 3/4 = 5 », « AB =
 * 3 × x^2 ». Words end one; the number that names a line (« 1) 3/4 + 1/2 »)
 * is not in it.
 */
export function mathExpressions(text: string): MathExpression[] {
  const tokens = new Map(mathTokens(text).map((token) => [token.start, token]));
  const found: MathExpression[] = [];
  let drawn = false;
  let sure = false;

  /** A number, a name, a group or drawn mathematics, with its scripts and what is written against it; where it ends, or -1. */
  const operand = (from: number): number => {
    let at = from;
    let last = '';
    for (;;) {
      const token = tokens.get(at);
      const script = token?.kind === 'power' || token?.kind === 'index';
      if (token && (!script || at > from)) { drawn = true; at = token.end; last = 'drawn'; continue; }
      const number = token ? '' : matchAt(NUMBER_AT, text, at);
      if (number) {
        if (last === 'number') break;
        at += number.length;
        last = 'number';
        // « 75 000 »: groups of three digits are one number; « 2 1/3 », a whole and a fraction.
        for (;;) {
          const group = matchAt(SPACES, text, at).length === 1 && !tokens.has(at + 1) ? matchAt(NUMBER_AT, text, at + 1) : '';
          if (!/^\p{Nd}{3}(?:[.,٫]|$)/u.test(group)) break;
          at += 1 + group.length;
        }
        const space = matchAt(SPACES, text, at).length;
        if (space && tokens.get(at + space)?.kind === 'fraction') at += space;
        continue;
      }
      const name = matchAt(NAME_AT, text, at);
      if (name) {
        const named = FUNCTIONS.test(name);
        // A single Arabic variable (« س ») belongs to the calculation, a word like « ثم » does not.
        if (name.length > 1 && /\p{Script=Arabic}/u.test(name)) break;
        if (name.length > 3 && !named) return -1;
        at += name.length;
        last = 'name';
        // « sin 30° »: a function's operand stands apart.
        const space = matchAt(SPACES, text, at).length;
        if (named && space && (DIGIT.test(text[at + space] ?? '') || tokens.has(at + space))) at += space;
        continue;
      }
      if (text[at] === '(') {
        const inside = sequence(at + 1);
        const end = inside < 0 ? -1 : inside + matchAt(SPACES, text, inside).length;
        if (end < 0 || text[end] !== ')') break;
        at = end + 1;
        last = 'group';
        continue;
      }
      const after = at > from ? matchAt(AFTER_AT, text, at) : '';
      if (!after) break;
      at += after.length;
      last = 'after';
    }
    return at > from ? at : -1;
  };

  /** Operands with a sign between each two, a last sign and the room left after it; where it ends, or -1. */
  const sequence = (from: number): number => {
    let at = from + matchAt(SPACES, text, from).length;
    at = operand(at + (/[+\-−±]/u.test(text[at] ?? '') && text[at + 1] !== ' ' ? 1 : 0));
    if (at < 0) return -1;
    for (;;) {
      const space = matchAt(SPACES, text, at).length;
      const mark = matchAt(SIGN_AT, text, at + space);
      if (!mark) return at;
      // « 3: » then a space names something, where « 8 : 2 » and « 8:2 » divide.
      const spaced = matchAt(SPACES, text, at + space + 1).length;
      if (!space && spaced && /[:\-–]/u.test(mark)) return at;
      const second = at + space + 1 + spaced;
      const room = matchAt(ROOM_AT, text, second);
      const before = [drawn, sure] as const;
      const end = room ? second + room.length : operand(second + (/[-−]/u.test(text[second] ?? '') ? 1 : 0));
      if (end < 0) {
        // Words after it: « 3/4 = » ends with its sign, « 3/4 - la suite » before it.
        [drawn, sure] = before;
        if (!/[=≈<>≤≥]/u.test(mark)) return at;
        sure ||= SURE_SIGN.test(mark);
        return at + space + 1;
      }
      if (mark === '-' && !sure) {
        const difference = text.slice(from, end).trim();
        sure = SUBTRACTION.test(difference) && !YEAR_RANGE.test(difference);
      }
      sure ||= SURE_SIGN.test(mark);
      at = end;
    }
  };

  let at = /^\s*(?:\p{Nd}{1,2}|\p{L})(?:\s?[).:–]|-)\s+/u.exec(text)?.[0].length ?? 0;
  while (at < text.length) {
    // An isolated script cannot start an expression. Never start one inside its exponent or index either.
    const token = tokens.get(at);
    if (token?.kind === 'power' || token?.kind === 'index') { at = token.end; continue; }
    const word = matchAt(NAME_AT, text, at);
    if (!word && !/[\p{Nd}(+\-−±√∛∜]/u.test(text[at])) { at++; continue; }
    drawn = false;
    sure = false;
    const end = sequence(at);
    if (end > at && (drawn || sure)) { found.push({ start: at, end, drawn }); at = end; continue; }
    // Not one: past the word, or the number, whole.
    at += word.length || matchAt(NUMBER_AT, text, at).length || 1;
  }
  return found;
}

const RTL = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/u;
const ARABIC_DIGIT = /[٠-٩۰-۹]/u;

/**
 * The stretches of an Arabic line written from left to right, as mathematics
 * is in Morocco: an expression with the Latin words against it (its unit).
 * Left to the line's direction, « 3/4 − 1/2 » would show as 1/2 − 3/4. One in
 * Arabic's own digits (« ٣ + ٤ ») is written from the right, as the line is.
 */
export function leftToRight(text: string): MathExpression[] {
  if (!RTL.test(text)) return [];
  const found: MathExpression[] = [];
  for (const expression of mathExpressions(text)) {
    if (ARABIC_DIGIT.test(text.slice(expression.start, expression.end))) continue;
    const before = /(?:[\p{Script=Latin}'’]+[ \u00a0]+)+$/u.exec(text.slice(0, expression.start))?.[0].length ?? 0;
    const after = /^(?:[ \u00a0]*[\p{Script=Latin}°%²³/]+)+/u.exec(text.slice(expression.end))?.[0].length ?? 0;
    const start = expression.start - before;
    const end = expression.end + after;
    // Latin letters first already carry what follows them from left to right.
    if (!expression.drawn && /^[\p{Script=Latin}\p{Script=Greek}]/u.test(text.slice(start))) continue;
    const last = found.at(-1);
    if (last && start <= last.end) {
      last.end = Math.max(last.end, end);
      last.drawn ||= expression.drawn;
    } else found.push({ start, end, drawn: expression.drawn });
  }
  return found;
}
