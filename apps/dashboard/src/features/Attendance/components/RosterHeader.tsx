'use client';

import type { ReactNode } from 'react';
import { NButton, NSkeleton, SimpleTooltip, inputBorderClasses } from 'najm-kit';

import { Send, CheckCircle2, XCircle, Clock3, FileCheck2 } from 'lucide-react';
import { cn } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { MobileFeatureActions } from '@/shared/FeatureActions';

interface Stats { total: number; present: number; absent: number; late: number; excused?: number; unmarked: number }

interface Props {
  hasChanges: boolean;
  isSubmitting?: boolean;
  stats: Stats;
  onSubmit: () => void;
  /** Sits between the counts and submit. */
  print?: ReactNode;
  canSubmit?: boolean;
  submitTitle?: string;
  loading?: boolean;
  showMobileSubmit?: boolean;
  /** Counts on phones too; on desktop they always sit in the filter row. */
  showStats?: boolean;
}

function StatItem({
  icon: Icon,
  label,
  value,
  tone,
  className,
}: {
  icon: any;
  label: string;
  value: number;
  tone?: 'emerald' | 'red' | 'amber' | 'sky';
  className?: string;
}) {
  const toneClass =
    tone === 'emerald' ? 'text-emerald-600'
    : tone === 'red' ? 'text-red-600'
    : tone === 'amber' ? 'text-amber-600'
    : tone === 'sky' ? 'text-sky-600'
    : 'text-foreground';

  return (
    <SimpleTooltip content={`${label}: ${value}`}>
      <button type="button" aria-label={`${label}: ${value}`} className={cn('flex cursor-help items-center justify-center gap-0.5 px-1 text-xs outline-offset-4 sm:gap-1.5 sm:px-2 sm:text-sm', className)}>
        <Icon aria-hidden="true" className={cn('h-3.5 w-3.5 shrink-0', toneClass)} />
        <span className={cn('font-mono font-semibold whitespace-nowrap', toneClass)}>{value}</span>
      </button>
    </SimpleTooltip>
  );
}

export function RosterStats({ stats, loading = false, compact = false, className }: { stats: Stats; loading?: boolean; compact?: boolean; className?: string }) {
  const { t } = useTranslation();
  if (loading) return <NSkeleton data-roster-loading-counts className={cn('w-20 sm:w-36', compact ? 'h-8' : 'h-10', className)} />;
  return (
    <div className={cn('flex min-w-0 shrink-0 items-center divide-x divide-border rounded-md bg-card px-1', compact ? 'h-8' : 'h-10', inputBorderClasses(), className)}>
      <StatItem icon={CheckCircle2} label={t('attendance.roster.present')} value={stats.present} tone="emerald" className="hidden sm:flex" />
      <StatItem icon={XCircle} label={t('attendance.roster.absent')} value={stats.absent} tone="red" />
      {stats.excused !== undefined && stats.excused > 0 && (
        <StatItem icon={FileCheck2} label={t('attendance.roster.excused')} value={stats.excused} tone="sky" />
      )}
      <StatItem icon={Clock3} label={t('attendance.roster.late')} value={stats.late} tone="amber" />
    </div>
  );
}

export default function RosterHeader({
  hasChanges, isSubmitting, stats,
  onSubmit, print,
  canSubmit = true, submitTitle,
  loading = false,
  showMobileSubmit = true,
  showStats = true,
}: Props) {
  const { t } = useTranslation();
  const title = submitTitle ?? t('attendance.roster.submit');

  if (loading) {
    return (
      <div aria-hidden="true" className={cn('lg:order-3 lg:ms-auto lg:flex lg:items-center lg:gap-2', !showStats && !showMobileSubmit ? 'hidden' : 'contents')}>
        <div className="flex min-w-0 items-center justify-end gap-2">
          <NSkeleton data-roster-loading-counts className={cn('h-10 w-20 sm:w-36', !showStats && 'hidden lg:block')} />
          {print && <NSkeleton data-roster-loading-action="print" className="hidden size-10 shrink-0 md:inline-flex" />}
          <NSkeleton data-roster-loading-action="submit" className={cn('size-10 shrink-0', !showMobileSubmit && 'hidden lg:inline-flex')} />
        </div>
      </div>
    );
  }

  // Desktop: counts, print and submit end the filter row. Phones keep the counts
  // in the page header and submit in the footer.
  return (
    <div className={cn('lg:order-3 lg:ms-auto lg:flex lg:items-center lg:gap-2', !showStats && !showMobileSubmit ? 'hidden' : 'contents')}>
      <div className="flex min-w-0 items-center justify-end gap-2">
        <RosterStats stats={stats} className={showStats ? undefined : 'hidden lg:flex'} />
        {print && <MobileFeatureActions>{print}</MobileFeatureActions>}
        <NButton
          onClick={onSubmit}
          loading={isSubmitting}
          leftIcon={<Send className="h-4 w-4" />}
          disabled={isSubmitting || !hasChanges || !canSubmit}
          aria-label={title}
          title={title}
          className={cn('h-10 w-10 shrink-0 cursor-pointer p-0 disabled:cursor-not-allowed', !showMobileSubmit && 'hidden lg:inline-flex')}
        />
      </div>
    </div>
  );
}
