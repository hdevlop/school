'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, FileDown, Pencil, Printer } from 'lucide-react';
import { openDocument, type EditorDocument } from 'najm-editor';
import { NDocumentEditor, useAutosave, type NDocumentEditorHandle } from 'najm-editor/react';
import 'najm-editor/styles.css';
import { cn, NButton, NErrorState, NForbiddenState, NLoadingState, SimpleTooltip, toast, useMediaQuery } from 'najm-kit';
import { useTranslation } from 'najm-i18n/react';
import type { TeacherLesson } from '@sms/contracts';
import { downloadRoutineFile } from '@/features/ClassRoutines/utils/routineExport';
import { SaveState } from '@/features/Exams/paper/components/BuilderHeader';
import { TOOL } from '@/features/Exams/paper/components/paperTools';
import { EDITOR_COLORS, EDITOR_FIT } from '@/features/Exams/paper/config/editorLook';
import { paperImageData } from '@/features/Exams/paper/config/paperImage';
import { writingFontFaces } from '@/features/Exams/paper/config/writingFonts';
import { useViewerRole } from '@/features/Users/hooks/useViewerRole';
import { httpStatusOf, isAuthorizationError } from '@/services/apiError';
import { getLessonApi, saveLessonApi } from '@/services/teacherFileApi';
import { LESSON_FONTS, lessonToWord } from '../config/lessonDocument';
import { useRenameFile } from '../hooks/useRenameFile';

/**
 * The revision each lesson was last saved at in this tab. Kept outside the
 * page: a save still on its way when the lesson is left, then opened again, is
 * followed by the next one, never refused by it.
 */
const revisions = new Map<string, number>();

function LessonWriter({ lesson, start }: { lesson: TeacherLesson; start: EditorDocument }) {
  const { t, language } = useTranslation();
  const { can } = useViewerRole();
  const canEdit = can('update:teacher-files');
  const large = useMediaQuery('(min-width: 1280px)');
  const editor = useRef<NDocumentEditorHandle>(null);
  const [value, setValue] = useState(start);
  const [name, setName] = useState(lesson.name);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [conflict, setConflict] = useState(false);
  const renameFile = useRenameFile();

  const { id } = lesson;
  const { status, dirty, flush, draft } = useAutosave(value, async (document) => {
    try {
      const saved = await saveLessonApi(id, { content: document, revision: revisions.get(id) ?? lesson.revision });
      revisions.set(id, saved.revision);
      setSavedAt(new Date());
    } catch (error) {
      if (httpStatusOf(error) === 409) setConflict(true);
      else toast.error(error instanceof Error && error.message ? error.message : t('examPaper.save.failed'), { id: 'lesson-save' });
      throw error;
    }
  }, { key: `lesson:${id}`, enabled: canEdit && !conflict, delay: 800, maxWait: 5000 });

  // Opened again before its last save arrived: what was written here is the lesson.
  const [taken, setTaken] = useState<EditorDocument>();
  if (draft && draft !== taken) { setTaken(draft); setValue(draft); }

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const exportWord = async () => {
    try {
      const { blob, whole } = await lessonToWord(value, name);
      downloadRoutineFile(blob, `${name}.docx`);
      if (whole) toast.success(t('examPaper.export.done'));
      else toast.warning(t('teacherFiles.lesson.wordPictures'));
    } catch {
      toast.error(t('examPaper.export.failed'));
    }
  };
  const print = () => { void editor.current?.print(); };
  const rename = () => renameFile({ ...lesson, name }, setName);
  // Made small here, as a paper's pictures: the lesson stays quick to open.
  const storePicture = useCallback((picture: Blob) => paperImageData(picture), []);

  const back = (
    <SimpleTooltip content={t('teacherFiles.lesson.back')}>
      <Link href="/teacher-files" aria-label={t('teacherFiles.lesson.back')} className={TOOL}><ArrowLeft className="size-4 rtl:rotate-180" aria-hidden /></Link>
    </SimpleTooltip>
  );
  return (
    <section aria-label={name} className={cn('relative flex h-full min-h-0 flex-col overflow-hidden rounded-xl border bg-card', EDITOR_FIT)} style={EDITOR_COLORS}>
      <style>{writingFontFaces('', true)}</style>
      {conflict && (
        <div role="alert" className="flex shrink-0 flex-wrap items-center gap-3 border-b bg-destructive/10 px-3 py-2 text-sm text-destructive">
          <span className="min-w-0 flex-1">{t('teacherFiles.lesson.conflict')}</span>
          <NButton type="button" size="sm" variant="outline" onClick={() => window.location.reload()}>{t('teacherFiles.lesson.reload')}</NButton>
        </div>
      )}
      <div className="min-h-0 flex-1">
        <NDocumentEditor ref={editor} documentId={id} value={value} onChange={setValue} readOnly={!canEdit} storePicture={storePicture}
          fonts={LESSON_FONTS} locale={language} title={name} layout="fill" status ruler
          ribbon={{
            start: back,
            title: canEdit
              ? <button type="button" dir="auto" onClick={rename} title={t('teacherFiles.rename')} className="min-w-0 truncate rounded text-sm font-semibold hover:text-primary hover:underline focus-visible:outline-2 focus-visible:outline-primary">{name}</button>
              : <span dir="auto" className="min-w-0 truncate text-sm font-semibold">{name}</span>,
            file: {
              label: t('examPaper.ribbon.file'), print: false,
              actions: [
                { key: 'print', label: t('examPaper.export.pdf'), icon: <Printer className="size-4" aria-hidden />, keys: 'Ctrl+P', run: print },
                { key: 'word', label: t('examPaper.export.word'), icon: <FileDown className="size-4" aria-hidden />, run: () => { void exportWord(); } },
                canEdit && { key: 'rename', label: t('teacherFiles.rename'), icon: <Pencil className="size-4" aria-hidden />, run: rename },
              ],
            },
            end: canEdit && !conflict ? <SaveState status={status === 'dirty' ? 'saving' : status} at={savedAt} retry={() => { void flush(); }} short={!large} keepRoom /> : undefined,
          }} />
      </div>
    </section>
  );
}

/** Documents › Divers › a lesson written in the app. It saves itself. */
export default function LessonEditor({ id }: { id: string }) {
  const { t } = useTranslation();
  // Read each time it is opened, and never again under the writer's hands.
  const { data, error, isPending } = useQuery({
    queryKey: ['teacher-lesson', id],
    queryFn: async () => {
      const lesson = await getLessonApi(id);
      revisions.set(id, Math.max(lesson.revision, revisions.get(id) ?? 0));
      return { lesson, opened: openDocument(lesson.content) };
    },
    staleTime: Infinity, gcTime: 0, refetchOnMount: 'always', refetchOnWindowFocus: false, refetchOnReconnect: false,
  });
  if (isPending) return <NLoadingState surface="panel" />;
  if (error || !data) return isAuthorizationError(error) ? <NForbiddenState surface="panel" /> : <NErrorState surface="panel" />;
  if (data.opened.status !== 'ready') return <NErrorState surface="panel" title={t('teacherFiles.lesson.unreadable')} />;
  return <LessonWriter key={id} lesson={data.lesson} start={data.opened.document} />;
}
