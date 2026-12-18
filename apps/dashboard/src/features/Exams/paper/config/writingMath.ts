/**
 * The mathematics free writing prints from plain text, as typed or imported
 * from Word's equations: « 3/4 » or « (x+1)/(x−1) » stacked, « x^2 » or
 * « 10^(−3) » raised, « √16 » or « √(a+b) » under a radical. The text keeps
 * every character, so typing, the caret and undo work on it as on any words;
 * only how it is drawn changes. A bracket that groups an operand is not printed.
 */

/** A stretch of the text, `start` to `end`; `grouped`: in brackets that group it (not printed). */
export type MathPart = { start: number; end: number; grouped: boolean };

export type MathToken =
  | { kind: 'fraction'; start: number; end: number; num: MathPart; den: MathPart }
  /** `start` is the « ^ », not printed. */
  | { kind: 'power'; start: number; end: number; exponent: MathPart }
  /** `start` is the radical sign, √ ∛ or ∜. */
  | { kind: 'root'; start: number; end: number; radicand: MathPart };

const GROUP = String.raw`\([^()\n]{1,40}\)`;
const NUMBER = String.raw`\d+(?:[.,]\d+)?`;
/**
 * A fraction's terms are numbers or bracketed groups: « km/h », « 2021/06/12 »
 * and « 1/ 345 » are not fractions. A power's exponent and a root's radicand
 * are also a single letter.
 */
const MATH = new RegExp(
  String.raw`(?<![\d/.,)])(${NUMBER}|${GROUP})\/(${NUMBER}|${GROUP})(?![\d/.,(])`
  + String.raw`|\^([-−]?${NUMBER}|[A-Za-z]|${GROUP})`
  + String.raw`|([√∛∜])(${NUMBER}|[A-Za-z]|${GROUP})`,
  'gu',
);

const part = (text: string, start: number, length: number): MathPart => ({
  start, end: start + length, grouped: text[start] === '(' && text[start + length - 1] === ')' && length > 2,
});

/** The mathematics in `text`, in order, never overlapping. */
export function mathTokens(text: string): MathToken[] {
  const tokens: MathToken[] = [];
  for (const match of text.matchAll(MATH)) {
    const start = match.index;
    const end = start + match[0].length;
    if (match[1] !== undefined) {
      const num = part(text, start, match[1].length);
      tokens.push({ kind: 'fraction', start, end, num, den: part(text, num.end + 1, match[2].length) });
    } else if (match[3] !== undefined) {
      tokens.push({ kind: 'power', start, end, exponent: part(text, start + 1, match[3].length) });
    } else {
      tokens.push({ kind: 'root', start, end, radicand: part(text, start + 1, match[5].length) });
    }
  }
  return tokens;
}

/** An exponent printed raised without brackets: a number, decimals and sign included, or one letter. */
export const EXPONENT = new RegExp(`^(?:[-−]?${NUMBER}|[A-Za-z])$`, 'u');

/** Whether a text, as Word's equation gave it, is one operand: a number or a single letter. */
export const isOperand = (text: string) => new RegExp(`^(?:${NUMBER}|[A-Za-z])$`, 'u').test(text);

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
