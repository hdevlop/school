/**
 * Spelling and grammar checks (orthographe · الإملاء) of what a teacher
 * writes, read by a LanguageTool server the school runs. The exam builder
 * sends a paper's texts and shows what comes back; nothing is corrected
 * without the teacher choosing it.
 */

/** The languages a text is checked in: French, Arabic, and English for an English paper. */
export const SPELLCHECK_LANGUAGE_VALUES = ['fr', 'ar', 'en'] as const;
export type SpellcheckLanguage = (typeof SPELLCHECK_LANGUAGE_VALUES)[number];

/** What a finding is about: a misspelt word, grammar or agreement, or typography (spaces, punctuation). */
export const SPELLCHECK_ISSUE_VALUES = ['spelling', 'grammar', 'typography'] as const;
export type SpellcheckIssue = (typeof SPELLCHECK_ISSUE_VALUES)[number];

export const SPELLCHECK_LIMITS = {
  /** Texts in one check: every field of the largest paper fits. */
  texts: 5000,
  /** One text: the longest field a paper holds (its reading text). */
  text: 8000,
  /** All texts together. */
  total: 300_000,
  /** Suggestions kept per finding. */
  replacements: 5,
} as const;

export interface SpellcheckText {
  language: SpellcheckLanguage;
  text: string;
}

/** One finding in one of the texts sent, by its position in the list. */
export interface SpellcheckMatch {
  /** The text's position in the list sent. */
  index: number;
  /** Where the finding starts in that text, in UTF-16 code units (as `String.prototype.slice`). */
  offset: number;
  length: number;
  issue: SpellcheckIssue;
  /** LanguageTool's explanation, in the text's language. */
  message: string;
  /** The corrections offered, best first; empty when it has none. */
  replacements: string[];
}

const ARABIC_LETTER = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/gu;
const LATIN_LETTER = /[A-Za-zÀ-ɏ]/gu;

/**
 * The language a text is checked in: Arabic when Arabic letters outnumber
 * Latin ones, else the paper's Latin language (French, or English on an
 * English paper). A French paper's Arabic word and an Arabic paper's French
 * sentence are each checked in their own language.
 */
export function spellcheckLanguage(text: string, latin: Exclude<SpellcheckLanguage, 'ar'> = 'fr'): SpellcheckLanguage {
  const arabic = text.match(ARABIC_LETTER)?.length ?? 0;
  const latinCount = text.match(LATIN_LETTER)?.length ?? 0;
  return arabic > latinCount ? 'ar' : latin;
}
