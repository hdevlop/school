import React from 'react';
import { Label, SimpleTooltip } from 'najm-kit';
import { Progress } from 'najm-kit';

import { AlertTriangle, Calendar, CalendarDays, CheckCircle2, CreditCard, ReceiptText } from 'lucide-react';
import { useSchoolFormat } from '@/hooks/useSchoolFormat';
import { NBadge } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { REGISTRATION_WAIVER_PAID_MONTHS } from '@sms/contracts';
import FeeCategoryIcon from '../../FeeCategoryIcon';

const FeeCard = ({ data }: { data: any }) => {
  const { t } = useTranslation();
  const fee = data;

  const { majorMoney } = useSchoolFormat();

  const statusStyles = {
    paid: {
      card: 'bg-gradient-to-br from-green-50 to-card dark:from-green-950/20',
    },
    partial: {
      card: 'bg-gradient-to-br from-blue-50 to-card dark:from-blue-950/20',
    },
    pending: {
      card: 'bg-card',
    },
    overdue: {
      card: 'bg-gradient-to-br from-red-50 to-card dark:from-red-950/20',
    },
  };

  const installmentsCount = fee.installments?.length || 0;
  const paymentsCount = fee.payments?.length || 0;
  const overdueCount = fee.installments?.filter((s) => s.isOverdue).length || 0;
  const style = statusStyles[overdueCount > 0 ? 'overdue' : fee.status] || statusStyles.pending;

  const discountAmount = Number(fee.discountAmount ?? fee.discount ?? 0);
  const hasDiscount = discountAmount > 0;
  const balance = Number(fee.balance) || 0;
  const isFullyPaid = balance <= 0 && !(fee.schedule === 'occasional' && installmentsCount === 0);
  // The registration fee of a student who paid the year's tuition: nothing is owed.
  const waived = Number(fee.registrationWaiver) > 0;
  const progressPercentage = fee.netAmount > 0 ? (fee.paidAmount / fee.netAmount) * 100 : isFullyPaid ? 100 : 0;

  const card = (
    <div className={`flex h-full min-h-[132px] flex-col justify-between overflow-hidden rounded-lg p-3 transition-colors ${style.card}`}>
      {/* Header */}
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center text-2xl">
          <FeeCategoryIcon
            image={fee.image ?? fee.feeType?.image}
            category={fee.type ?? fee.feeTypeCategory ?? fee.category ?? fee.feeType?.category}
            fallback={fee.icon}
          />
        </div>
        <div className="flex-1 min-w-0">
          <Label className="text-base text-gray-800 mb-1 block truncate">{fee.name}</Label>
          <div className="flex gap-1.5 flex-wrap">
            <NBadge className="gap-1 bg-gray-100 text-gray-700 rounded">
              <Calendar className="h-3 w-3" />
              {t(`fees.schedule.${fee.schedule}`)}
            </NBadge>
            <NBadge className="gap-1 bg-gray-100 text-gray-700 rounded">
              <CalendarDays className="h-3 w-3" />
              {fee.academicYear}
            </NBadge>
          </div>
        </div>
      </div>

      {/* Compact Progress Bar */}
      <div className="px-0.5 py-2">
        <Progress
          value={progressPercentage}
          color={isFullyPaid ? 'success' : 'primary'}
          className="h-1.5 overflow-hidden rounded-full"
        />
      </div>

      {/* Compact Paid Amount + Stats Row */}
      <div className="flex items-center justify-between">
        <div className="flex min-w-0 items-center">
          {isFullyPaid ? (
            <NBadge look='solid' color='success' className="gap-1.5 text-black">
              <CheckCircle2 className="h-4 w-4" />
              <span className="font-semibold">{waived ? t('fees.studentView.waived') : t('fees.status.paid')}</span>
              {(!waived || Number(fee.paidAmount) > 0) && majorMoney(fee.paidAmount ?? 0)}
            </NBadge>
          ) : (
            <Label className="text-md font-bold text-black tabular-nums">
              {t('installments.paidAmount', { amount: majorMoney(fee.paidAmount ?? 0) })}
            </Label>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-3 text-xs text-gray-600">
          <span className="inline-flex items-center gap-1" title={t('fees.card.installments')}>
            <ReceiptText className="h-3.5 w-3.5" />
            {installmentsCount}
          </span>
          <span className="inline-flex items-center gap-1" title={t('fees.card.payments')}>
            <CreditCard className="h-3.5 w-3.5" />
            {paymentsCount}
          </span>
          {overdueCount > 0 && (
            <span className="inline-flex items-center gap-1 text-red-600" title={t('fees.card.overdueInstallments')}>
              <AlertTriangle className="h-3.5 w-3.5" />
              {overdueCount}
            </span>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <SimpleTooltip
      disabled={!hasDiscount}
      side="top"
      align="start"
      content={
        <div className="flex flex-col gap-0.5">
          <span className="font-semibold">{t('fees.studentView.discountNote')}</span>
          <span>{t('fees.studentView.discountAmount', { amount: majorMoney(discountAmount) })}</span>
          {waived && <span>{t('fees.studentView.registrationWaived', { months: REGISTRATION_WAIVER_PAID_MONTHS })}</span>}
        </div>
      }
    >
      {card}
    </SimpleTooltip>
  );
};

export default FeeCard;
