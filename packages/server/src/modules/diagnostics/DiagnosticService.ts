import { Events, EventService, On, Service } from '../../najm';
import { I18nService } from 'najm-i18n';
import { schoolI18n, type SchoolLocale } from '@sms/contracts/locales';
import type { DiagnosticFinding, DiagnosticReport } from '@sms/contracts';
import { PersonalNotificationService } from '../notifications/NotificationService';
import { DiagnosticRepository } from './DiagnosticRepository';
import { DiagnosticValidator } from './DiagnosticValidator';
import type { DiagnosticReportDto } from './DiagnosticDto';

/** Bytes the download test reads: enough to time on a slow line, small on a fast one. */
export const DIAGNOSTIC_DOWNLOAD_BYTES = 256 * 1024;
let downloadPayload: Uint8Array<ArrayBuffer> | undefined;

/** Random bytes, so no compression along the way makes the line look faster than it is. */
function payload() {
  if (!downloadPayload) {
    downloadPayload = new Uint8Array(new ArrayBuffer(DIAGNOSTIC_DOWNLOAD_BYTES));
    for (let offset = 0; offset < downloadPayload.length; offset += 65_536) {
      crypto.getRandomValues(downloadPayload.subarray(offset, offset + 65_536));
    }
  }
  return downloadPayload;
}

const median = (values: number[]) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

@Service()
export class DiagnosticService {
  @Events() private events!: EventService;
  constructor(
    private repository: DiagnosticRepository,
    private validator: DiagnosticValidator,
    private notifications: PersonalNotificationService,
    private i18n: I18nService,
  ) {}

  /** Stores a report sent from a device and tells the administration. */
  async create(userId: string, report: DiagnosticReportDto) {
    const pings = report.tests.pingMs.filter((value): value is number => value !== null);
    const ping = median(pings);
    const row = await this.repository.create({
      userId,
      findings: report.findings,
      page: report.context.page,
      pingMs: ping === null ? null : Math.round(ping),
      downloadKbps: report.tests.downloadKbps === null ? null : Math.round(report.tests.downloadKbps),
      // The DTO has checked every field; its inferred type only spells nullable ones as optional.
      report: report as DiagnosticReport,
    });
    const language = this.i18n.getCurrentLanguage() as SchoolLocale;
    await this.events.emit('diagnosticReport.created', { id: row.id, userId, findings: report.findings, language });
    return { id: row.id };
  }

  @On('diagnosticReport.created')
  async notify(input: { id: string; userId: string; findings: DiagnosticFinding[]; language: SchoolLocale }) {
    const name = await this.repository.userName(input.userId) ?? '—';
    const findings = input.findings.map((finding) => schoolI18n.translate(input.language, `diagnostics.findings.${finding}`)).join(' · ');
    await this.notifications.createDiagnosticReportNotification({
      id: input.id,
      title: schoolI18n.translate(input.language, 'diagnostics.notification.title', { name }),
      body: schoolI18n.translate(input.language, 'diagnostics.notification.body', { findings }),
    });
  }

  list() { return this.repository.list(); }

  find(id: string) { return this.validator.ensureExists(id); }

  async remove(id: string) {
    await this.validator.ensureExists(id);
    return this.repository.remove(id);
  }

  /** The server's side of the check: its database time and its clock. */
  async serverCheck() {
    return { dbMs: await this.repository.timeTrivialQuery(), serverTime: new Date().toISOString() };
  }

  downloadPayload() { return payload(); }
}
