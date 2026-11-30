'use client';

import { FileBadge } from 'lucide-react';
import { NButton } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { LANGUAGE_VALUES, type Language } from '@sms/contracts';
import { toast } from 'sonner';
import { useViewingAcademicYear } from '@/features/AcademicYears/hooks/useViewingAcademicYear';
import { useSchoolPrintBranding } from '@/hooks/useSchoolPrintOptions';
import { printSchoolDocument } from '@/shared/schoolPrintDocument';
import {
  buildRewardCertificateDocument,
  rewardCertificate,
  rewardCertificates,
  type CertificateReward,
} from '../config/rewardCertificatePrint';

/**
 * Prints straight from the records: each certificate reward already holds its
 * place, and is signed by the teacher who gave it. Nothing is asked at print
 * time. The page's print dialog uses it for the rewards checked in the table.
 */
export function useCertificatePrint() {
  const { t } = useTranslation();
  const { viewingYear } = useViewingAcademicYear();
  const { school, isSettingsLoading } = useSchoolPrintBranding('fr');
  return {
    disabled: !viewingYear || isSettingsLoading,
    print: async (rewards: readonly CertificateReward[], language: Language = 'fr') => {
      if (!viewingYear) return;
      const certificates = rewardCertificates(rewards);
      if (!certificates.length) {
        toast.info(t('behaviorRewards.certificates.empty'));
        return;
      }
      try {
        await printSchoolDocument(buildRewardCertificateDocument(certificates, {
          school, academicYear: viewingYear, assetOrigin: window.location.origin, language,
        }));
      } catch {
        toast.error(t('behaviorRewards.certificates.failed'));
      }
    },
  };
}

/** Shown only on a certificate reward that records its place. */
export function RewardCertificateButton({ reward }: { reward: CertificateReward }) {
  const { t, language } = useTranslation();
  const { print, disabled } = useCertificatePrint();
  if (!rewardCertificate(reward)) return null;
  // Printed straight away, in the interface's language.
  const sheetLanguage = ((LANGUAGE_VALUES as readonly string[]).includes(language) ? language : 'fr') as Language;

  return (
    <NButton type="button" variant="outline" size="sm" className="justify-self-start"
      disabled={disabled} onClick={() => void print([reward], sheetLanguage)}>
      <FileBadge className="size-4" aria-hidden />
      {t('behaviorRewards.certificates.printOne')}
    </NButton>
  );
}
