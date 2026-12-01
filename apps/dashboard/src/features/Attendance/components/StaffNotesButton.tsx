'use client';

import { useMemo } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FileText } from 'lucide-react';
import { FormInput, NButton, NForm, cn, inputBorderClasses } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { toast } from 'sonner';
import { z } from 'zod';
import { useDialog } from '@/shared/useDialog';
import { setStaffAttendanceNotesApi } from '@/services/attendanceApi';

function NotesForm({ notes, absence, justified }: { notes: string; absence: boolean; justified: boolean }) {
  const { t } = useTranslation();
  const { pop } = useDialog();
  const schema = useMemo(() => z.object({ notes: z.string().max(500, t('validationMessages.notesTooLong')), justified: z.boolean() }), [t]);
  return (
    <NForm id="staff-attendance-notes" schema={schema} defaultValues={{ notes, justified }} onSubmit={async (values) => { await pop(values); }}>
      <FormInput name="notes" type="textarea" formLabel={t('attendance.roster.notesOnly')} icon={FileText} rows={4} />
      {absence && <FormInput name="justified" type="checkbox" label={t('attendance.roster.justified')} variant="ghost" bordered={false} className="h-auto px-0" />}
      <p className="text-sm text-muted-foreground">{t('attendance.roster.notesOnlyHint')}</p>
    </NForm>
  );
}

/**
 * The supervisor's one change to the staff register: the justification note
 * on a mark already recorded. Status and times stay with whoever marks staff.
 * The note saves at once, since the supervisor has no register to submit.
 */
export default function StaffNotesButton({ name, mark, iconOnly = false }: {
  name: string;
  mark: { id: string; status?: string; notes?: string | null } | undefined;
  iconOnly?: boolean;
}) {
  const { t } = useTranslation();
  const { openDialog } = useDialog();
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: setStaffAttendanceNotesApi,
    onSuccess: (response) => {
      if (response?.message) toast.success(response.message);
      queryClient.invalidateQueries({ queryKey: ['attendance-staff'] });
    },
    onError: (error: any) => toast.error(error?.response?.data?.message || error?.message),
  });
  const notes = mark?.notes ?? '';
  const absence = mark?.status === 'absent' || mark?.status === 'excused';
  const justified = mark?.status === 'excused';
  const label = `${t('attendance.roster.notesOnly')} — ${name}`;
  return (
    <div className={cn('flex min-w-0 items-center', iconOnly ? 'shrink-0' : 'flex-col gap-1')} onClick={(event) => event.stopPropagation()}
      title={mark ? undefined : t('attendance.roster.noMarkForNotes')}>
      <NButton type="button" size="sm" variant="outline" disabled={!mark || save.isPending}
        className={cn(iconOnly && 'relative size-8 shrink-0 rounded-lg p-0', inputBorderClasses(), 'text-foreground hover:text-foreground',
          iconOnly && notes && 'bg-primary/10')}
        aria-label={label} title={notes || label}
        onClick={() => mark && openDialog({
          title: label,
          children: <NotesForm notes={notes} absence={absence} justified={justified} />,
          primaryButton: {
            form: 'staff-attendance-notes', text: t('attendance.roster.saveNotes'),
            onClick: (values: { notes: string; justified?: boolean }) => {
              save.mutate({ id: mark.id, notes: values.notes.trim() || null, ...(absence ? { justified: Boolean(values.justified) } : {}) });
            },
          },
        })}>
        <FileText className={iconOnly ? 'h-3.5 w-3.5' : 'h-4 w-4'} aria-hidden />
        {!iconOnly && t('attendance.roster.notesOnly')}
        {iconOnly && notes && <span aria-hidden="true" className="absolute end-1 top-1 size-1.5 rounded-full bg-primary" />}
      </NButton>
      {!iconOnly && (mark
        ? notes && <span className="max-w-48 truncate text-xs text-muted-foreground" title={notes}>{notes}</span>
        : <span className="text-xs text-muted-foreground">{t('attendance.roster.noMarkForNotes')}</span>)}
    </div>
  );
}
