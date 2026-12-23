'use client';

import { useState, type DragEvent, type ReactNode } from 'react';
import { Upload } from 'lucide-react';
import { cn } from 'najm-kit';

const bringsFiles = (event: DragEvent) => event.dataTransfer.types.includes('Files');

/** Where files are dropped from the computer onto a list, with what the drop does said over it. */
export function FileDropZone({ label, onFiles, children }: {
  label: string;
  /** Nothing can be dropped while this is left out. */
  onFiles?: (files: File[]) => void;
  children: ReactNode;
}) {
  const [over, setOver] = useState(false);
  const dropping = over && Boolean(onFiles);
  return (
    <div
      data-file-drop=""
      className={cn('relative flex min-h-0 flex-1 flex-col rounded-lg', dropping && 'outline-2 -outline-offset-2 outline-dashed outline-primary')}
      onDragOver={(event) => {
        if (!bringsFiles(event)) return;
        // Always taken, or the browser would leave the page to open a file dropped where none can be added.
        event.preventDefault();
        event.dataTransfer.dropEffect = onFiles ? 'copy' : 'none';
        setOver(true);
      }}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false); }}
      onDrop={(event) => {
        if (!bringsFiles(event)) return;
        event.preventDefault();
        setOver(false);
        onFiles?.([...event.dataTransfer.files]);
      }}
    >
      {children}
      {dropping && (
        <p role="status" className="pointer-events-none absolute inset-x-0 bottom-4 mx-auto flex w-fit items-center gap-2 rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-lg">
          <Upload className="size-4" aria-hidden />{label}
        </p>
      )}
    </div>
  );
}
