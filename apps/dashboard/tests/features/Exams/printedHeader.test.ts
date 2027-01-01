import { describe, expect, it } from 'bun:test';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { ExamPaper, ExamPaperLanguage, FreeBlock } from '@sms/contracts';
import { readDocxWriting } from '@/features/Exams/paper/config/docxWriting';
import { emptyPaper } from '@/features/Exams/paper/config/examPaperModel';
import { paperDocx } from '@/features/Exams/paper/config/paperDocx';
import { type WordItem } from '@/features/Exams/paper/config/paperWordImport';
import { wordHeaderOf } from '@/features/Exams/paper/config/wordHeader';

const LINE = 'Classe : 6B — Groupe B — Durée 45 min';
const written = (language: ExamPaperLanguage, showLetterhead: boolean, ...paragraphs: string[]): ExamPaper => {
  const block: FreeBlock = { id: 'w', kind: 'text', partId: null, beforeQuestionId: null, paragraphs };
  const paper = emptyPaper({ language, header: { kind: 'continuous', subject: 'Sciences', level: '6ème', session: '2026/2027' } });
  return { ...paper, language, parts: [], freeBlocks: [block], header: { ...paper.header, showLetterhead } };
};
const fileOf = (paper: ExamPaper) => paperDocx(paper, { key: false, pictures: new Map(), title: 'T' }).bytes;
/** The file with its document changed, as a teacher would in Word. */
const changed = (bytes: Uint8Array, change: (xml: string) => string) => {
  const files = unzipSync(bytes);
  const before = strFromU8(files['word/document.xml']);
  const after = change(before);
  expect(after).not.toBe(before);
  return zipSync({ ...files, 'word/document.xml': strToU8(after) });
};
const headerOf = (bytes: Uint8Array) => {
  const read = readDocxWriting(bytes);
  const items = read.items as WordItem[];
  return { items, found: wordHeaderOf(items, 20, read.headerSignature) };
};
const words = (items: readonly WordItem[]) => items.flatMap((item) => (item.kind === 'text' ? item.fragment.paragraphs : item.kind === 'table' ? item.rows.flat() : []));

describe('the header of the paper’s own Word copy', () => {
  it.each(['fr', 'ar'] as const)('is known to the word, and goes alone: a line like one after it stays (%s)', (language) => {
    const { found } = headerOf(fileOf(written(language, true, LINE, 'Calcule.')));
    expect(found?.printed).toBe(true);
    expect(words(found!.items)).toEqual([LINE, 'Calcule.']);
    expect(found!.header.join(' ')).toContain('Sciences');
    expect(found!.header.join(' ')).not.toContain('6B');
  });

  it('prints a certificate’s exam under its official title, known to the word as well', () => {
    const paper = written('fr', true, LINE);
    const title = ['الامتحان الموحد المحلي على صعيد المؤسسة', 'في مادة النشاط العلمي', 'السنة السادسة من التعليم الابتدائي', '2026 - 2027'];
    const { found } = headerOf(fileOf({ ...paper, header: { ...paper.header, officialTitle: title } }));
    expect(found?.printed).toBe(true);
    for (const line of title) expect(found!.header.join('\n')).toContain(line);
    expect(found!.header.join(' ')).not.toContain('Sciences');
    expect(words(found!.items)).toEqual([LINE]);
  });

  it('is never taken from a copy printed without one: a line that may be the exam’s stays', () => {
    const { items, found } = headerOf(fileOf(written('fr', false, LINE, 'Calcule.')));
    expect(words(items)).toEqual([LINE, 'Calcule.']);
    expect(found).toBeNull();
    expect(headerOf(fileOf(written('fr', false, 'Nom : …… Classe : 6B', 'Calcule.'))).found).toMatchObject({ printed: false, header: ['Nom : …… Classe : 6B'] });
  });

  it('is only a likely one once a teacher wrote in it in Word', () => {
    const { found } = headerOf(changed(fileOf(written('fr', true, 'Calcule.')), (xml) => xml.replace('>Sciences<', '>Sciences – durée 45 min<')));
    expect(found?.printed).toBe(false);
    expect(found?.header.join(' ')).toContain('durée 45 min');
  });

  it('is only a likely one once its words were moved about in Word', () => {
    const paper = written('fr', true, 'Calcule.');
    paper.header.session = 'Groupe A matin — Groupe B soir';
    const file = fileOf(paper);
    expect(headerOf(file).found?.printed).toBe(true);
    const { found } = headerOf(changed(file, (xml) => xml.replace('Groupe A matin — Groupe B soir', 'Groupe B matin — Groupe A soir')));
    expect(found?.printed).toBe(false);
    expect(found?.header.join(' ')).toContain('Groupe B matin — Groupe A soir');
  });

  it('is only a likely one in a copy made before headers were signed', () => {
    const files = unzipSync(fileOf(written('fr', true, 'Calcule.')));
    const styles = strFromU8(files['word/styles.xml']).replace(/<w:style [^>]*w:styleId="ExamPaperHeader[^"]*">.*?<\/w:style>/u, '');
    const { found } = headerOf(zipSync({ ...files, 'word/styles.xml': strToU8(styles) }));
    expect(found?.printed).toBe(false);
  });

  it('keeps the formatting of what follows, its header gone', () => {
    const paper = written('fr', true, LINE);
    paper.freeBlocks = [{ ...paper.freeBlocks![0], runs: [{ start: 0, end: 6, bold: true }] } as FreeBlock];
    const { found } = headerOf(fileOf(paper));
    expect(found!.items).toMatchObject([{ kind: 'text', fragment: { paragraphs: [LINE], runs: [{ start: 0, end: 6, bold: true }] } }]);
  });
});

describe('the running header and footer of a Word file’s pages', () => {
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const file = (...headers: string[]) => zipSync({
    '[Content_Types].xml': strToU8('<Types/>'),
    'word/document.xml': strToU8(`<w:document ${W}><w:body><w:p><w:r><w:t>Calcule.</w:t></w:r></w:p></w:body></w:document>`),
    ...Object.fromEntries(headers.map((xml, index) => [`word/header${index + 1}.xml`, strToU8(`<w:hdr ${W}><w:p>${xml}</w:p></w:hdr>`)])),
  });
  const footed = (xml: string) => { const files = unzipSync(file()); return zipSync({ ...files, 'word/footer1.xml': strToU8(`<w:ftr ${W}><w:p>${xml}</w:p></w:ftr>`) }); };
  const words = (text: string) => `<w:r><w:t xml:space="preserve">${text}</w:t></w:r>`;
  const page = '<w:fldSimple w:instr=" PAGE "><w:r><w:t>1</w:t></w:r></w:fldSimple>';
  const read = (bytes: Uint8Array) => {
    const { notes } = readDocxWriting(bytes);
    const told = (kind: string) => notes.filter((note) => note.kind === kind).map((note) => note.near);
    return { headers: told('header'), footers: told('footer') };
  };

  it('is told by its words, each once', () => {
    expect(read(file(words('Contrôle n°2 — 45 min'), words('Contrôle n°2 — 45 min'), words('Première page')))).toEqual({ headers: ['Contrôle n°2 — 45 min', 'Première page'], footers: [] });
    expect(read(footed(words('Bon travail — page ') + page))).toEqual({ headers: [], footers: ['Bon travail'] });
  });

  it('tells nothing when it is empty, or only numbers the pages', () => {
    const none = { headers: [], footers: [] };
    expect(read(file())).toEqual(none);
    expect(read(file('', words('Page ') + page))).toEqual(none);
    expect(read(footed(words('Page ') + page))).toEqual(none);
  });
});
