import { SPELLCHECK_LIMITS, type SpellcheckIssue, type SpellcheckLanguage, type SpellcheckMatch, type SpellcheckText } from '@sms/contracts';
import { Err, I18n, Service } from '../../najm';
import { env } from '../../env';

/** Between two texts of one request: a paragraph break, so no rule reads across them. */
const SEPARATOR = '\n\n';
/** One request's text at most: short enough to answer within a few seconds. */
export const SPELLCHECK_BATCH_CHARS = 20_000;
const TIMEOUT_MS = 20_000;

/** LanguageTool's language codes: English is checked as British English, as Moroccan schools teach it. */
const LT_LANGUAGE: Record<SpellcheckLanguage, string> = { fr: 'fr', ar: 'ar', en: 'en-GB' };

export interface SpellcheckBatch {
  language: SpellcheckLanguage;
  text: string;
  /** Each text joined in, by its index in the request and where it starts in `text`. */
  entries: { index: number; start: number; length: number }[];
}

/**
 * The texts as LanguageTool requests: one language each, joined by blank
 * lines, none longer than `maxChars` unless a single text is. Blank texts are
 * not sent.
 */
export function spellcheckBatches(texts: readonly SpellcheckText[], maxChars = SPELLCHECK_BATCH_CHARS): SpellcheckBatch[] {
  const batches: SpellcheckBatch[] = [];
  const open = new Map<SpellcheckLanguage, SpellcheckBatch>();
  texts.forEach(({ language, text }, index) => {
    if (!text.trim()) return;
    let batch = open.get(language);
    if (batch && batch.text.length + SEPARATOR.length + text.length > maxChars) batch = undefined;
    if (!batch) {
      batch = { language, text: '', entries: [] };
      batches.push(batch);
      open.set(language, batch);
    } else {
      batch.text += SEPARATOR;
    }
    batch.entries.push({ index, start: batch.text.length, length: text.length });
    batch.text += text;
  });
  return batches;
}

/** The kinds of finding a teacher sees; style advice ("consider a shorter word") is left out. */
export function spellcheckIssue(issueType: string | undefined): SpellcheckIssue | null {
  switch (issueType) {
    case 'misspelling': return 'spelling';
    case 'typographical':
    case 'whitespace': return 'typography';
    case 'style':
    case 'register':
    case 'locale-violation': return null;
    default: return 'grammar';
  }
}

interface LanguageToolMatch {
  offset: number;
  length: number;
  message: string;
  replacements?: { value?: string }[];
  rule?: { issueType?: string };
}

/** LanguageTool's findings in one batch, each placed in the text it falls in; one across two texts is dropped. */
export function batchMatches(batch: SpellcheckBatch, matches: readonly LanguageToolMatch[]): SpellcheckMatch[] {
  return matches.flatMap((match) => {
    const issue = spellcheckIssue(match.rule?.issueType);
    const entry = batch.entries.find((item) => match.offset >= item.start && match.offset < item.start + item.length);
    if (!issue || !entry || match.offset + match.length > entry.start + entry.length) return [];
    const replacements = (match.replacements ?? [])
      .map((replacement) => replacement.value)
      .filter((value): value is string => typeof value === 'string')
      .slice(0, SPELLCHECK_LIMITS.replacements);
    return [{ index: entry.index, offset: match.offset - entry.start, length: match.length, issue, message: match.message, replacements }];
  });
}

/**
 * The exam builder's spelling and grammar check, answered by the LanguageTool
 * server LANGUAGETOOL_URL names. It reads texts and answers findings only:
 * nothing is stored, and the teacher chooses each correction.
 */
@Service()
export class ExamSpellcheckService {
  @I18n('exams.errors') private et!: (key: string) => string;

  async check(texts: readonly SpellcheckText[]): Promise<SpellcheckMatch[]> {
    const url = env.spellcheck.url;
    if (!url) Err(503, this.et('spellcheckOff'));
    const found: SpellcheckMatch[] = [];
    // One request at a time: a school's LanguageTool is a small server.
    for (const batch of spellcheckBatches(texts)) {
      found.push(...batchMatches(batch, await this.request(url, batch)));
    }
    return found.sort((a, b) => a.index - b.index || a.offset - b.offset);
  }

  private async request(url: string, batch: SpellcheckBatch): Promise<LanguageToolMatch[]> {
    let response: Response;
    try {
      response = await fetch(`${url}/v2/check`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: new URLSearchParams({ language: LT_LANGUAGE[batch.language], text: batch.text }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      return Err(502, this.et('spellcheckFailed'));
    }
    if (!response.ok) Err(502, this.et('spellcheckFailed'));
    const body = await response.json().catch(() => null) as { matches?: unknown } | null;
    if (!body || !Array.isArray(body.matches)) Err(502, this.et('spellcheckFailed'));
    return body.matches as LanguageToolMatch[];
  }
}
