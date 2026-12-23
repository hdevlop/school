'use client';

import dynamic from 'next/dynamic';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { FileUp } from 'lucide-react';
import { toast, type ContextMenuItem } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { IMPORT_ACCEPT, withChosenFiles } from '../paper/config/paperImport';
import { PAPER_OWNERS, type PaperOwner } from '../paper/config/paperOwner';
import { sendToPaper } from './pendingImport';

/** Where the files were dropped: whose papers, and the class of the open folder. */
export type ImportPlace = { owner: PaperOwner; classId?: string; teacherId?: string };

const ImportToExamDialog = dynamic(() => import('./ImportToExamDialog').then((module) => module.ImportToExamDialog), { ssr: false });
const ImportToAssessmentDialog = dynamic(() => import('./ImportToAssessmentDialog').then((module) => module.ImportToAssessmentDialog), { ssr: false });

/**
 * A paper imported from a folder: the files are chosen or dropped, a window
 * asks which exam they are for (or the assessment to create), and that paper's
 * editor opens on them. Nothing is sent before the editor's own import.
 *
 * `element` goes on the page once.
 */
export function usePaperImport(): {
  can: (owner: PaperOwner) => boolean;
  start: (place: ImportPlace, files: readonly File[]) => void;
  choose: (place: ImportPlace) => void;
  menuItem: (place: ImportPlace) => ContextMenuItem[];
  element: ReactNode;
} {
  const { t } = useTranslation();
  const router = useRouter();
  const viewer = useViewerRole();
  const input = useRef<HTMLInputElement>(null);
  const place = useRef<ImportPlace | null>(null);
  const [asking, setAsking] = useState<(ImportPlace & { files: File[] }) | null>(null);

  const writes = viewer.can('read:exam-papers') && viewer.can('update:exam-papers');
  const creates = writes && viewer.can('create:assessments');
  const can = useCallback((owner: PaperOwner) => (owner === 'exams' ? writes && viewer.can('read:exams') : creates), [creates, viewer, writes]);

  const start = useCallback((from: ImportPlace, chosen: readonly File[]) => {
    if (!chosen.length) return;
    const { files, problem } = withChosenFiles<File>([], chosen);
    if (problem) toast.error(t(`examPaper.paste.problems.${problem}`));
    else setAsking({ ...from, files });
  }, [t]);
  const choose = useCallback((from: ImportPlace) => {
    place.current = from;
    input.current?.click();
  }, []);
  const menuItem = useCallback((from: ImportPlace): ContextMenuItem[] => (can(from.owner)
    ? [{ label: t('examPaper.folderImport.action'), icon: FileUp, onSelect: () => choose(from) }] : []), [can, choose, t]);

  const close = () => setAsking(null);
  const open = (owner: PaperOwner, id: string) => {
    if (!asking) return;
    sendToPaper(owner, id, asking.files);
    setAsking(null);
    router.push(PAPER_OWNERS[owner].paperPath(id));
  };

  const element = (
    <>
      <input ref={input} type="file" multiple accept={IMPORT_ACCEPT} className="hidden" aria-label={t('examPaper.folderImport.action')}
        onChange={(event) => {
          const chosen = [...(event.target.files ?? [])];
          // Emptied, so the same file can be chosen again.
          event.target.value = '';
          if (place.current) start(place.current, chosen);
        }} />
      {asking?.owner === 'exams' && (
        <ImportToExamDialog files={asking.files} teacherId={asking.teacherId} initialClass={asking.classId} onClose={close} onChoose={(id) => open('exams', id)}
          onPlanning={viewer.can('update:exam-planning') ? () => { close(); router.push('/exam-planning'); } : undefined}
          onAssessment={creates ? (classId) => setAsking({ ...asking, owner: 'assessments', classId }) : undefined} />
      )}
      {asking?.owner === 'assessments' && (
        <ImportToAssessmentDialog files={asking.files} initialClass={asking.classId} initialTeacher={asking.teacherId} onClose={close} onCreated={(id) => open('assessments', id)} />
      )}
    </>
  );
  return { can, start, choose, menuItem, element };
}
