'use client'

import { useEffect, useRef } from 'react'
import { useFormContext, useWatch } from 'react-hook-form'
import { toast } from 'najm-kit'
import { useTranslation } from 'najm-i18n/react'
import type { z } from 'zod'

/** How long typing rests before an embedded form saves itself. */
const AUTO_SAVE_DELAY_MS = 800;

/**
 * Saves the form by itself once typing rests, when it is valid: the exam
 * builder's first tab (an exam's or an assessment's) has no save button,
 * like the rest of the paper. A change still waiting is saved when the form
 * closes (another tab, another page) and
 * the page asks before a reload drops it. A form that cannot be saved says
 * why, once per reason, instead of keeping the change on screen only.
 */
export const FormAutoSave = ({ onSave, schema, notSavedKey }: {
  onSave: (data: any) => Promise<void>;
  schema: z.ZodType;
  /** The toast's title when the form cannot be saved: it names the record. */
  notSavedKey: string;
}) => {
  const { t } = useTranslation();
  const { trigger, getValues } = useFormContext();
  const values = useWatch();
  const latest = useRef(onSave);
  const pending = useRef(false);
  const told = useRef('');
  useEffect(() => { latest.current = onSave; }, [onSave]);

  const serialized = JSON.stringify(values);
  // The values as opened, then as last sent: only a difference from them is saved.
  const sent = useRef(serialized);

  const run = useRef(async () => {});
  run.current = async () => {
    pending.current = false;
    if (await trigger()) {
      told.current = '';
      const data = getValues();
      sent.current = JSON.stringify(data);
      await latest.current(data);
      return;
    }
    const reason = schema.safeParse(getValues()).error?.issues[0]?.message ?? '';
    if (reason === told.current) return;
    told.current = reason;
    toast.error(t(notSavedKey), { description: reason || undefined });
  };

  // Compared, not counted: an effect run twice (React's strict mode) or a value put back is no change.
  useEffect(() => {
    if (serialized === sent.current) { pending.current = false; return; }
    pending.current = true;
    const timer = setTimeout(() => { void run.current(); }, AUTO_SAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [serialized]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!pending.current) return;
      void run.current();
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      if (pending.current) void run.current();
    };
  }, []);
  return null;
};
