import { describe, expect, it } from 'bun:test';
import { NO_FOLDER, openFolder, type FolderLevel } from '../../src/shared/folderTree';

type Row = { id: string; class?: string; subject?: string };
const ref = (value?: string) => (value ? { key: value.toLowerCase(), label: value } : null);
const levels: FolderLevel<Row>[] = [
  { of: (row) => ref(row.class), compare: (left, right) => right.localeCompare(left) },
  { of: (row) => ref(row.subject) },
];
const rows: Row[] = [
  { id: '1', class: 'CE1', subject: 'Maths' },
  { id: '2', class: 'CP', subject: 'Maths' },
  { id: '3', class: 'CE1', subject: 'Arabe' },
  { id: '4', class: 'CE1', subject: 'Maths' },
  { id: '5' },
];
const open = (path: string[], from = rows) => openFolder(from, levels, path, 'Not assigned');

describe('folders made from a list', () => {
  it('counts each folder and puts the unnamed one last, whatever the order', () => {
    const { folders, files, trail } = open([]);
    expect(folders).toEqual([
      { key: 'cp', label: 'CP', count: 1 }, { key: 'ce1', label: 'CE1', count: 3 }, { key: NO_FOLDER, label: 'Not assigned', count: 1 },
    ]);
    expect(files).toEqual([]);
    expect(trail).toEqual([]);
  });

  it('opens a folder, then its files in the order of the list', () => {
    expect(open(['ce1']).folders.map(({ label, count }) => [label, count])).toEqual([['Arabe', 1], ['Maths', 2]]);
    const maths = open(['ce1', 'maths']);
    expect(maths.trail.map(({ label }) => label)).toEqual(['CE1', 'Maths']);
    expect(maths.files.map(({ id }) => id)).toEqual(['1', '4']);
    expect(maths.folders).toEqual([]);
  });

  it('files a row with no class or subject instead of losing it', () => {
    expect(open([NO_FOLDER, NO_FOLDER]).files.map(({ id }) => id)).toEqual(['5']);
  });

  it('stops at the nearest folder when the path no longer leads anywhere', () => {
    const withoutArabic = rows.filter(({ id }) => id !== '3');
    expect(open(['ce1', 'arabe'], withoutArabic).trail.map(({ key }) => key)).toEqual(['ce1']);
    expect(open(['gone', 'maths']).trail).toEqual([]);
    expect(open(['gone']).folders).toHaveLength(3);
  });

  it('gives a search every row under the open folder', () => {
    expect(open(['ce1']).inside.map(({ id }) => id)).toEqual(['1', '3', '4']);
  });
});
