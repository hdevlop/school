import { describe, expect, test } from 'bun:test';
import { freeTextFits, type FreeTableBlock, type FreeTextBlock } from '@sms/contracts';
import { clearedPaper, createQuestion, emptyPaper, insertPaperQuestion, isPaperBlank, openedPaper, questionCount } from '@/features/Exams/paper/config/examPaperModel';
import { blankTable, editTable, insertFreeTable, updateFreeTable } from '@/features/Exams/paper/config/freeTable';
import { withCellWriting } from '@/features/Exams/paper/config/tableWriting';
import { withWritingBlock, writingAt } from '@/features/Exams/paper/config/paperFreeText';
import { BLOCK, paginate } from '@/features/Exams/paper/config/paperPages';

const blank = clearedPaper(emptyPaper());
const gap = { partId: null, beforeQuestionId: null };
const at = { ...gap, start: 0, end: 0 };
const grid: FreeTableBlock = { ...gap, id: 'g', kind: 'table', ...blankTable(2, 2) };
const cell = { id: 'g', row: 0, column: 0 };
const text: FreeTextBlock = { ...gap, id: 't', kind: 'text', paragraphs: ['AAxxBB'], runs: [{ start: 0, end: 6, bold: true }] };

describe('ungraded paper tables', () => {
  test('insert between styled runs and reopen without creating questions or changing marks', () => {
    const before = withWritingBlock(blank, text)!;
    const paper = insertFreeTable(before, { ...at, id: text.id, start: 2, end: 4 }, { table: blankTable(2, 2) }, grid.id)!;
    const [first, middle, last] = writingAt(paper, null);
    expect(first).toEqual({ ...text, paragraphs: ['AA'], runs: [{ start: 0, end: 2, bold: true }] });
    expect(middle).toEqual(grid);
    expect(last).toEqual({ ...(first as FreeTextBlock), id: last.id, paragraphs: ['BB'] });
    expect(last.id).not.toBe(first.id);
    expect(before.freeBlocks).toEqual([text]);
    expect(questionCount(paper)).toBe(0);
    expect(paper.header).toEqual(blank.header);
    expect(openedPaper(JSON.parse(JSON.stringify(paper))).freeBlocks).toEqual(paper.freeBlocks);
  });

  test('tables alone count as writing and preserve order beside text and guided questions', () => {
    const paper = insertFreeTable(blank, at, { table: blankTable() }, grid.id)!;
    expect(isPaperBlank(paper)).toBe(false);
    expect(isPaperBlank(updateFreeTable(paper, grid.id, null)!)).toBe(true);
    const before = withWritingBlock(paper, text, grid.id)!;
    expect(writingAt(before, null).map((item) => item.id)).toEqual(['t', 'g']);
    const split = insertPaperQuestion(before, null, createQuestion('writing'), undefined, { ...at, id: text.id, start: 2, end: 2 });
    expect(writingAt(split, split.parts[0].id).map((item) => item.kind)).toEqual(['text', 'table']);
    const after = insertPaperQuestion(paper, null, createQuestion('writing'), undefined, { ...at, id: grid.id });
    expect(writingAt(after, null)[0].id).toBe(grid.id);
  });

  test('edits immutable cells, headers and columns and rejects invalid sizes without truncation', () => {
    const filled = withCellWriting(grid, { row: 0, column: 0 }, { paragraphs: ['عدد'] });
    const wider = editTable(editTable(filled, cell, 'right'), cell, 'column');
    const taller = editTable(wider, cell, 'row');
    expect(taller.align).toEqual(['right', 'right', 'center']);
    expect(taller.rows).toEqual([['عدد', '', ''], ['', '', ''], ['', '', '']]);
    expect(editTable(taller, cell, 'header').header).toBe(false);
    const reduced = editTable(editTable(taller, cell, 'deleteColumn'), cell, 'deleteRow');
    expect(reduced.rows).toEqual(grid.rows);
    expect(freeTextFits([withCellWriting(grid, { row: 0, column: 0 }, { paragraphs: ['a'.repeat(241)] })])).toBe(false);
    expect(insertFreeTable(blank, at, { table: blankTable(101) }, 'big')).toBeNull();
    expect(insertFreeTable(blank, at, { table: blankTable(3, 13) }, 'wide')).toBeNull();
    expect(grid.rows[0][0]).toBe('');
  });

  test('reserves the repeated header and splits only at row boundaries', () => {
    const key = BLOCK.table('g');
    const rows = Array.from({ length: 5 }, (_, index) => ({ top: 20 + index * 35, bottom: 55 + index * 35 }));
    expect(paginate([{ key, rows, top: 0, bottom: 195, lead: 20 }], 100)).toEqual([
      [key + '@0-2'], [key + '@2-4'], [key + '@4-'],
    ]);
  });
});
