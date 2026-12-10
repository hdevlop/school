'use client';

import { useState } from 'react';
import { CheckCircle2, Loader2, Send, Share2, Stethoscope, TriangleAlert, WifiOff } from 'lucide-react';
import { toast } from 'sonner';
import { cn, NButton } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { useAuth } from 'najm-auth/client/react';
import type { DiagnosticFinding, DiagnosticReport } from '@sms/contracts';
import { useViewingAcademicYear } from '@/features/AcademicYears/hooks/useViewingAcademicYear';
import { reportMetrics, reportText } from '../config/reportText';
import { runDiagnostics, type DiagnosticStep } from '../utils/runDiagnostics';
import { sendOrQueueReport } from '../utils/outbox';

type SendState = 'idle' | 'sending' | 'sent' | 'queued';

const FINDING_TONE: Record<DiagnosticFinding, string> = {
  good: 'text-emerald-600 dark:text-emerald-400',
  network_slow: 'text-amber-600 dark:text-amber-300',
  server_slow: 'text-amber-600 dark:text-amber-300',
  device_slow: 'text-amber-600 dark:text-amber-300',
  offline: 'text-destructive',
};

function FindingIcon({ finding }: { finding: DiagnosticFinding }) {
  const className = cn('mt-0.5 h-4 w-4 shrink-0', FINDING_TONE[finding]);
  if (finding === 'good') return <CheckCircle2 className={className} aria-hidden />;
  if (finding === 'offline') return <WifiOff className={className} aria-hidden />;
  return <TriangleAlert className={className} aria-hidden />;
}

/**
 * "Diagnose the app": runs the check on this device, says in plain words what
 * is slow, and sends the full report to the administration. A report that
 * cannot be sent waits on the device and goes when the connection is back.
 */
export function DiagnosticsCard({ className }: { className?: string }) {
  const { t, language } = useTranslation();
  const { user } = useAuth();
  const { viewingYear } = useViewingAcademicYear();
  const userId = (user as { id?: string } | null)?.id;
  const [step, setStep] = useState<DiagnosticStep | null>(null);
  const [report, setReport] = useState<DiagnosticReport | null>(null);
  const [sendState, setSendState] = useState<SendState>('idle');
  const [sendError, setSendError] = useState<string | null>(null);
  const running = step !== null;

  const run = async () => {
    setReport(null);
    setSendState('idle');
    setSendError(null);
    try {
      setReport(await runDiagnostics({ onStep: setStep, viewingYear: viewingYear ?? null, language }));
    } finally {
      setStep(null);
    }
  };

  const send = async () => {
    if (!report || !userId) return;
    setSendState('sending');
    setSendError(null);
    try {
      setSendState(await sendOrQueueReport(userId, report));
    } catch (error) {
      setSendState('idle');
      setSendError((error as Error)?.message || t('diagnostics.card.sendFailed'));
    }
  };

  const share = async () => {
    if (!report) return;
    const text = reportText(t, report, { name: (user as { name?: string } | null)?.name });
    try {
      if (navigator.share) {
        await navigator.share({ title: t('diagnostics.card.title'), text });
        return;
      }
      await navigator.clipboard.writeText(text);
      toast.success(t('diagnostics.card.copied'));
    } catch {
      // The person closed the share sheet: nothing to say.
    }
  };

  const primary = report?.findings[0];

  return (
    <section className={cn('flex flex-col gap-3 rounded-lg border border-border bg-card p-4 text-card-foreground', className)} aria-labelledby="diagnostics-card-title">
      <div className="flex items-start gap-3">
        <Stethoscope className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden />
        <div className="min-w-0 flex-1">
          <h2 id="diagnostics-card-title" className="font-semibold">{t('diagnostics.card.title')}</h2>
          <p className="text-sm text-muted-foreground">{t('diagnostics.card.description')}</p>
        </div>
      </div>

      {running ? (
        <p role="status" className="flex items-center gap-2 text-sm">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin" aria-hidden />
          {t(`diagnostics.steps.${step}`)}
        </p>
      ) : null}

      {report && primary ? (
        <div className="flex flex-col gap-3" role="status">
          <div className="flex flex-col gap-1.5">
            {report.findings.map((finding) => (
              <div key={finding} className="flex items-start gap-2">
                <FindingIcon finding={finding} />
                <div className="min-w-0">
                  <p className="text-sm font-medium">{t(`diagnostics.result.${finding}`)}</p>
                  <p className="text-sm text-muted-foreground">{t(`diagnostics.advice.${finding}`)}</p>
                </div>
              </div>
            ))}
          </div>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 rounded-md bg-muted px-3 py-2 text-sm sm:grid-cols-[auto_1fr]">
            {reportMetrics(t, report).map((metric) => (
              <div key={metric.key} className="contents">
                <dt className="text-muted-foreground">{metric.label}</dt>
                <dd className="text-end font-medium tabular-nums sm:text-start">{metric.value}</dd>
              </div>
            ))}
          </dl>
          {sendState === 'sent' ? (
            <p className="flex items-center gap-2 text-sm text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />{t('diagnostics.card.sent')}</p>
          ) : sendState === 'queued' ? (
            <p className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-300"><WifiOff className="h-4 w-4 shrink-0" aria-hidden />{t('diagnostics.card.queued')}</p>
          ) : sendError ? (
            <p role="alert" className="text-sm text-destructive">{sendError}</p>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        {report && sendState !== 'sent' && sendState !== 'queued' ? (
          <NButton type="button" onClick={() => void send()} disabled={sendState === 'sending' || !userId} leftIcon={<Send className="h-4 w-4" />}>
            {t('diagnostics.card.send')}
          </NButton>
        ) : null}
        {report ? (
          <NButton type="button" variant="outline" onClick={() => void share()} leftIcon={<Share2 className="h-4 w-4" />}>
            {t('diagnostics.card.share')}
          </NButton>
        ) : null}
        <NButton type="button" variant={report ? 'ghost' : 'default'} onClick={() => void run()} disabled={running}>
          {report ? t('diagnostics.card.runAgain') : t('diagnostics.card.run')}
        </NButton>
        {!report && !running ? <span className="text-xs text-muted-foreground">{t('diagnostics.card.duration')}</span> : null}
      </div>
    </section>
  );
}
