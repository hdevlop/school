'use client';

import { useTranslation } from 'najm-i18n/react';
import { groupDocxNotes, type DocxNoteKind } from '../config/docxWriting';

const SHOWN_PLACES = 3;
/** Told of the whole file, not of a place in it. */
const PLACELESS = new Set<DocxNoteKind>(['header', 'footer', 'pageLayout', 'fonts']);
/** Told by their words, whole. */
export const RUNNING = new Set<DocxNoteKind>(['header', 'footer']);

/** What the paper holds otherwise than the Word file, each kind with the places it stood at. */
export function WordNotes({ notes }: { notes: ReturnType<typeof groupDocxNotes> }) {
  const { t } = useTranslation();
  return (
    <ul className="space-y-2 text-sm">
      {notes.map((note) => (
        <li key={note.kind}>
          <span className="font-medium">{t(`examPaper.word.note.${note.kind}`)}{note.count > 1 && note.kind !== 'fonts' && !RUNNING.has(note.kind) ? ` (${note.count})` : ''}</span>
          {/* The fonts the paper prints in instead, named, and the words of the pages' header or footer, whole; the page's own layout has no place in it. */}
          {RUNNING.has(note.kind) && note.near.map((words) => <p key={words} className="mt-0.5 break-words text-xs opacity-90" dir="auto">« {words} »</p>)}
          {note.kind === 'fonts' && <p className="mt-0.5 text-xs opacity-90" dir="auto">{note.near.join(', ')}</p>}
          {!PLACELESS.has(note.kind) && (
            <ul className="mt-0.5 space-y-0.5 text-xs opacity-90">
              {note.near.slice(0, SHOWN_PLACES).map((near) => (
                <li key={near} dir="auto">{near ? t('examPaper.word.near', { text: near }) : t('examPaper.word.atStart')}</li>
              ))}
              {note.near.length > SHOWN_PLACES && <li>{t('examPaper.word.more', { count: note.near.length - SHOWN_PLACES })}</li>}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}
