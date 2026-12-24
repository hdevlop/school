'use client';

import { useEffect, useId, useSyncExternalStore } from 'react';
import type { PaperEdit } from './PaperEditing';

/**
 * What can be added to the question chosen on najm-editor's sheet, or done to
 * its picture: told by the question as it is drawn, shown in the ribbon's own
 * tab for it. On the sheet itself it would take room, and move the paper
 * under the teacher each time a question is chosen.
 */
export type SheetTool = {
  /** Its name's key in the catalog, unlike any other of the question. */
  name: string;
  /** Done to what is there, not one more of something. */
  plain?: boolean;
  run: (edit: PaperEdit) => void;
};

const told = new Map<string, { edit: PaperEdit; tools: readonly SheetTool[] }>();
const listeners = new Set<() => void>();
let names = '';

/** Listeners hear of it only when the tools shown are others: what they do is read as they are run. */
function refresh() {
  const next = JSON.stringify([...new Map([...told.values()].flatMap(({ tools }) => tools.map(({ name, plain }) => [name, Boolean(plain)] as const)))]);
  if (next === names) return;
  names = next;
  listeners.forEach((listener) => listener());
}

/** Tells the ribbon of these tools for as long as they are drawn; `edit` null where the pages are only measured. */
export function useTellSheetTools(tools: readonly SheetTool[], edit: PaperEdit | null) {
  const id = useId();
  useEffect(() => {
    if (edit) told.set(id, { edit, tools }); else told.delete(id);
    refresh();
  });
  useEffect(() => () => { told.delete(id); refresh(); }, [id]);
}

export function runSheetTool(name: string) {
  for (const { edit, tools } of told.values()) {
    const tool = tools.find((item) => item.name === name);
    if (tool) { tool.run(edit); return; }
  }
}

const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

/** The names of the tools told, each with whether it is `plain`, as JSON: the same string while they are the same. */
export const useSheetToolNames = () => useSyncExternalStore(subscribe, () => names, () => '');
