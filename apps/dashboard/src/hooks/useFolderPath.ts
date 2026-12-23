'use client';

import { useCallback } from 'react';
import { create } from 'zustand';

const ROOT: readonly string[] = [];

const useFolderPaths = create<{ paths: Record<string, readonly string[]> }>(() => ({ paths: {} }));

/**
 * The folder a list's Files view has open, kept while the app stays open: a
 * file opened from a folder comes back to that folder.
 */
export function useFolderPath(feature: string) {
  const path = useFolderPaths((state) => state.paths[feature] ?? ROOT);
  const setPath = useCallback((next: readonly string[]) => {
    useFolderPaths.setState((state) => ({ paths: { ...state.paths, [feature]: next } }));
  }, [feature]);
  return { path, setPath };
}
