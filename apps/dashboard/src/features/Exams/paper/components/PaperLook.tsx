'use client';

import dynamic from 'next/dynamic';
import { useCallback, useState } from 'react';
import { cn } from 'najm-kit';
import type { ExamPaper } from '@sms/contracts';
import { sheetWidthPx } from '../config/paperPage';

// Loaded once there is a page to show: najm-editor and the paper's pages.
const PaperPages = dynamic(() => import('./PaperDocument').then((module) => module.PaperPages), { ssr: false });

const ZOOM_MAX = 0.7;
/** The room najm-editor leaves around its pages, both sides together. */
const PADDING_PX = 34;

/** Another copy of a paper to look at in a dialog, on its pages as they print, made small enough for the room there is. */
export function PaperLook({ paper, logo, ministry, className }: { paper: ExamPaper; logo?: string | null; ministry?: string | null; className?: string }) {
  const [zoom, setZoom] = useState(ZOOM_MAX);
  const width = sheetWidthPx(paper.header);
  const box = useCallback((element: HTMLDivElement | null) => {
    if (!element) return;
    const fit = () => setZoom(Math.min(ZOOM_MAX, Math.max(0.2, (element.clientWidth - PADDING_PX) / width)));
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  }, [width]);
  return (
    <div ref={box} className={cn('overflow-auto rounded-lg border bg-muted/40', className)}>
      <div className="mx-auto w-fit"><PaperPages paper={paper} logo={logo ?? null} ministry={ministry ?? null} zoom={zoom} /></div>
    </div>
  );
}
