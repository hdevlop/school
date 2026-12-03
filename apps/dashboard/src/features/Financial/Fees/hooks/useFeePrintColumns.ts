'use client';
import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_HIDDEN_FEE_PRINT_COLUMNS, FEE_PRINT_COLUMNS, REQUIRED_FEE_PRINT_COLUMN, type FeePrintColumn } from '../config/feePrint';

const STORAGE_KEY = 'fees-print-hidden-columns';

/**
 * The columns the user left out of the fee list print, kept on this device for
 * the next print. The hidden ones are stored, so a column added later prints
 * until it is unticked.
 */
export function useFeePrintColumns() {
  const [hidden, setHidden] = useState<readonly FeePrintColumn[]>(DEFAULT_HIDDEN_FEE_PRINT_COLUMNS);

  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
      if (Array.isArray(stored)) {
        setHidden(FEE_PRINT_COLUMNS.filter(column => column !== REQUIRED_FEE_PRINT_COLUMN && stored.includes(column)));
      }
    } catch { /* Storage can be unavailable in private browsing, or hold an old value. */ }
  }, []);

  const toggle = useCallback((column: FeePrintColumn) => {
    if (column === REQUIRED_FEE_PRINT_COLUMN) return;
    setHidden((current) => {
      const next = current.includes(column) ? current.filter(item => item !== column) : [...current, column];
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* The choice still holds for this visit. */ }
      return next;
    });
  }, []);

  return { hidden, toggle };
}
