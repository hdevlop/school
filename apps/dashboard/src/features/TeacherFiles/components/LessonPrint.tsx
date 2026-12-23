'use client';

import { useEffect, useRef } from 'react';
import type { EditorDocument } from 'najm-editor';
import { NDocumentPages, type NDocumentPagesHandle } from 'najm-editor/react';
import 'najm-editor/styles.css';
import { useTranslation } from 'najm-i18n/react';
import { writingFontFaces } from '@/features/Exams/paper/config/writingFonts';
import { LESSON_FONTS } from '../config/lessonDocument';

/** A lesson that is not open, sent to the browser's print window from out of sight. */
export function LessonPrint({ document, title, onEnd }: { document: EditorDocument; title: string; onEnd: (printed: boolean) => void }) {
  const { language } = useTranslation();
  const pages = useRef<NDocumentPagesHandle>(null);
  const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return;
    sent.current = true;
    void pages.current!.print({ anyway: true }).then(() => onEnd(true), () => onEnd(false));
  }, [onEnd]);
  return (
    <div aria-hidden inert style={{ position: 'fixed', insetInlineStart: 0, top: 0, width: 1, height: 1, overflow: 'hidden', opacity: 0, pointerEvents: 'none' }}>
      <style>{writingFontFaces('', true)}</style>
      <NDocumentPages ref={pages} value={document} fonts={LESSON_FONTS} locale={language} title={title} />
    </div>
  );
}
