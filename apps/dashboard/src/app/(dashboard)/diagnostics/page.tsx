import { Suspense } from 'react';
import { DiagnosticsPage } from '@/features/Diagnostics/components/DiagnosticsPage';

export default function DiagnosticsRoute() {
  // The report a notification names is read from the address.
  return <Suspense><DiagnosticsPage /></Suspense>;
}
