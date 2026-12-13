import { AiSettingsService } from 'najm-chatbot';
import type { ExamPaperImport, ExamPaperImportRequest } from '@sms/contracts';
import { Err, I18n, Service } from '../../najm';
import { env } from '../../env';
import { OPENROUTER_BASE_URL } from '../chat/transport/openRouterKeyFallback';
import { examPaperImportBody, readImportedPaper } from './examPaperImport';
import { RecentReadings, readingKey } from './examPaperReadings';

/**
 * The OpenRouter key the import uses: the AI settings' when they choose
 * OpenRouter on its own address, else OPENROUTER_API_KEY, which is only ever
 * sent to OpenRouter.
 */
export function importKey(
  settings: { provider?: string | null; apiKey?: string | null; baseUrl?: string | null } | null | undefined,
  fallback: string | undefined,
): string | undefined {
  const own = !settings?.baseUrl || settings.baseUrl.replace(/\/+$/u, '') === OPENROUTER_BASE_URL;
  if (settings?.provider === 'openrouter' && settings.apiKey && own) return settings.apiKey;
  return fallback;
}

/** A PDF of several pages, read with reasoning, answers within a minute; a slow provider is cut off. */
const TIMEOUT_MS = 120_000;

/**
 * Readings kept to answer the same file again for nothing: a few days, enough
 * for colleagues importing one model paper in the same exam season. A reading
 * is a few kilobytes, so two hundred stay small.
 */
const readings = new RecentReadings<ExamPaperImport>(200, 3 * 24 * 60 * 60 * 1000);

/**
 * The exam builder's import: a paper read from a PDF, photos or a Word file's
 * text by the model EXAM_IMPORT_MODEL names, through OpenRouter. It reads what
 * the teacher sends and answers what it read; the file is not kept, and the
 * builder adds the reading as one change to undo or check before saving. The
 * same file read again is answered from `readings`, unless the teacher asks
 * for a fresh reading (`fresh`, sent when they import the same file twice in
 * a row because the first reading was wrong).
 */
@Service()
export class ExamPaperImportService {
  @I18n('exams.errors') private et!: (key: string) => string;

  constructor(private settings: AiSettingsService) {}

  private async key(): Promise<string | undefined> {
    const settings = await this.settings.getInternal().catch(() => null);
    return importKey(settings, env.chat.openRouterApiKey);
  }

  /** Whether the builder offers the import: a model is chosen and a key is there. */
  async available(): Promise<boolean> {
    return Boolean(env.examImport.model && await this.key());
  }

  async read(request: ExamPaperImportRequest): Promise<ExamPaperImport> {
    const model = env.examImport.model;
    const key = model ? await this.key() : undefined;
    if (!model || !key) return Err(503, this.et('importOff'));

    const body = examPaperImportBody(model, request);
    const fingerprint = readingKey(body);
    const known = request.fresh ? undefined : readings.get(fingerprint);
    if (known) return known;

    let response: Response;
    try {
      response = await fetch(`${OPENROUTER_BASE_URL}/chat/completions`, {
        method: 'POST',
        redirect: 'error',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'X-Title': 'School exam import' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      return Err(502, this.et('importFailed'));
    }
    const answered = await response.json().catch(() => null) as { choices?: { message?: { content?: unknown } }[] } | null;
    const content = answered?.choices?.[0]?.message?.content;
    if (!response.ok || typeof content !== 'string') return Err(502, this.et('importFailed'));

    let answer: unknown;
    try {
      answer = JSON.parse(content);
    } catch {
      return Err(502, this.et('importFailed'));
    }
    const paper = readImportedPaper(answer);
    if (!paper.parts.length && !paper.text) Err(422, this.et('importEmpty'));
    readings.set(fingerprint, paper);
    return paper;
  }
}
