import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nProvider } from 'najm-i18n/react';
import { Toaster } from 'najm-kit';
import { translations } from '@sms/contracts/locales';
import ExamPaperBuilder, { paperViewOf } from '../../../src/features/Exams/paper/components/ExamPaperBuilder';

// The whole builder on a paper the test serves (`?id=`), in `?lang=`: only the exam's own form, its year and its account are stood in for.
const asked = new URLSearchParams(window.location.search);
const language = asked.get('lang') ?? 'fr';
document.documentElement.lang = language;
document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

/** The builder on its page; `showBuilder(false)` leaves it as the list's link does, in the same tab. */
function Page() {
  const [shown, setShown] = useState(true);
  Object.assign(window, { showBuilder: setShown });
  return shown && <ExamPaperBuilder examId={asked.get('id') ?? 'a'} owner={asked.has('assessment') ? 'assessments' : 'exams'} view={asked.has('document') ? paperViewOf(asked) : 'paper'} />;
}

createRoot(document.getElementById('app')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <I18nProvider translations={translations} initialLanguage={language}>
        <div style={{ height: '100dvh' }}><Page /></div>
        <Toaster richColors position="top-center" />
      </I18nProvider>
    </QueryClientProvider>
  </StrictMode>,
);
