import { strFromU8, unzipSync } from 'fflate';
import { readDocxWriting, type DocxItem } from '@/features/Exams/paper/config/docxWriting';
import { paperIssues, paperKeyIssues, paperPoints, partTotal, questionNames } from '@/features/Exams/paper/config/examPaperModel';
import { paperDocx, paperExportSources } from '@/features/Exams/paper/config/paperDocx';
import { paperUnits } from '@/features/Exams/paper/config/paperSpan';
import { leftToRight, mathExpressions, mathTokens } from '@/features/Exams/paper/config/writingMath';
import { EXPRESSIONS, pictures, type BaselineCase } from './papers';

/** A picture's bytes say nothing in a comparison: its length tells it changed. */
const short = (_key: string, value: unknown) => (typeof value === 'string' && value.startsWith('data:') ? `data:…${value.length}` : value);
const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value, short)) as T;

/** Every part of a Word file that says something: its text, whatever the part. */
function archive(bytes: Uint8Array) {
  const files = unzipSync(bytes);
  const entries = Object.keys(files).sort();
  const xml = strFromU8(files['word/document.xml']);
  const lines = [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/gu)].map(([paragraph]) => paragraph
    .replace(/<w:(?:tab|br)\/>/gu, ' ').replace(/<[^>]+>/gu, '')).filter((line) => line.trim());
  return { entries, lines, everything: entries.map((name) => strFromU8(files[name], !/\.(?:xml|rels)$/u.test(name))).join('\n') };
}

/** What the importer makes of the file, the pictures by number. */
const readBack = (items: readonly DocxItem[]) => items.map((item) => (item.kind === 'text' ? { kind: item.kind, ...item.fragment } : item));

export function documentOf({ paper }: BaselineCase) {
  const units = paperUnits(paper).map((unit) => ('block' in unit ? { key: unit.key, ...unit.block }
    : unit.kind === 'title' ? { key: unit.key, kind: unit.kind, title: unit.part.title }
      : { key: unit.key, kind: unit.kind, type: unit.question.type, points: unit.question.points, ...(unit.question.sub ? { sub: true } : {}) }));
  const copy = (key: boolean) => {
    const { bytes, notes } = paperDocx(paper, { key, pictures, title: paper.title || 'Copie' });
    const { entries, lines } = archive(bytes);
    const back = readDocxWriting(bytes);
    return { entries, lines, notes, sources: paperExportSources(paper, key).length, readBack: { items: readBack(back.items), pictures: back.pictures.length, notes: back.notes, page: back.page } };
  };
  return plain({
    units,
    points: { paper: paperPoints(paper), parts: paper.parts.map((part) => partTotal(paper, part)) },
    names: [...questionNames(paper)],
    issues: { pupil: paperIssues(paper), key: paperKeyIssues(paper) },
    word: { pupil: copy(false), key: copy(true) },
  });
}

/** Everything a Word copy's archive holds, as text: where nothing of the key may be on the pupils'. */
export const everythingIn = ({ paper }: BaselineCase, key: boolean) =>
  archive(paperDocx(paper, { key, pictures, title: paper.title || 'Copie' }).bytes).everything;

/** The maths of E1 with its offsets: the cases `najm-editor` takes with it. */
export const mathsOf = () => EXPRESSIONS.map((text) => ({ text, tokens: mathTokens(text), expressions: mathExpressions(text), leftToRight: leftToRight(text) }));
