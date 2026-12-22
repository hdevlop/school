'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * The printed document in a frame as tall as its pages. `prepare` runs on the
 * frame's document once it is laid out, and again once its fonts arrive, as
 * the print window runs it before printing (Exam planning fits each sheet to
 * one page with `fitPlanningSheets`).
 */
export function PlanningPreview({ html, title, prepare }: { html: string; title: string; prepare?: (doc: Document) => void }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(1100);
  const prepareRef = useRef(prepare);
  useEffect(() => { prepareRef.current = prepare; });
  useEffect(() => {
    const frame = ref.current;
    if (!frame) return;
    let observer: ResizeObserver | undefined;
    let cancelled = false;
    const observe = () => {
      observer?.disconnect();
      const doc = frame.contentDocument, body = doc?.body;
      if (!doc || !body) return;
      const measure = () => { if (!cancelled) setHeight(Math.ceil(body.getBoundingClientRect().height)); };
      const run = () => { if (!cancelled && prepareRef.current) prepareRef.current(doc); };
      run();
      void doc.fonts?.ready.then(run);
      observer = new ResizeObserver(measure);
      observer.observe(body);
      measure();
    };
    frame.addEventListener('load', observe);
    if (frame.contentDocument?.readyState === 'complete') observe();
    return () => { cancelled = true; observer?.disconnect(); frame.removeEventListener('load', observe); };
  }, [html]);
  return <iframe ref={ref} title={title} srcDoc={html} sandbox="allow-same-origin" className="block w-full rounded-lg border bg-white" style={{ height }} />;
}
