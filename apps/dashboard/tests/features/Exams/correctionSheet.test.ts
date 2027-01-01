import { describe, expect, it } from 'bun:test';
import type { FreeBlock } from '@sms/contracts';
import { correctionLabel, paperCorrection, underCorrectionLabel, wordCorrection } from '@/features/Exams/paper/config/correctionSheet';
import { createPart, createQuestion, emptyPaper, paperIssues } from '@/features/Exams/paper/config/examPaperModel';
import { type WordItem } from '@/features/Exams/paper/config/paperWordImport';
import { openingHeader } from '@/features/Exams/paper/config/wordHeader';

const text = (...paragraphs: string[]): WordItem => ({ kind: 'text', fragment: { paragraphs } });
const header: WordItem = { kind: 'table', rows: [['', 'الامتحان الموحد المحلي\nفي مادة النشاط العلمي\nعناصر الإجابة وسلم التنقيط', '']], align: ['left', 'center', 'right'], header: false, rightToLeft: true };
const name: WordItem = { kind: 'table', rows: [['Nom et prénom : ………  Classe : ……', 'Note … / 10']], align: ['left', 'left'], header: false, rightToLeft: false };
const body = text('Exercice 1 (1 pt)', 'Réponse : le diazote');
const word = (name: string, ...items: WordItem[]) => ({ name, items, notes: [] });

describe('a teacher’s correction', () => {
  it('is known by its heading', () => {
    for (const line of ['Corrigé', 'CORRIGÉ', 'Corrigé du contrôle 2', 'Contrôle continu 2 – corrigé', 'Correction', 'Correction de l’examen', 'Éléments de réponse', 'عناصر الإجابة وسلم التنقيط', 'تصحيح الفرض الأول', 'التصحيح', 'Answer key', 'Solucionario']) {
      expect([line, correctionLabel(line)]).toEqual([line, line]);
    }
  });
  it('is not every paper that speaks of correcting', () => {
    for (const line of ['Corrige les phrases suivantes.', '1) Corrige les erreurs :', 'صحح الأخطاء التالية:', 'Lis la correction de Karim et réponds.', 'أعد كتابة الجملة بعد تصحيح الخطأ.', 'Solution : ……………………', 'Réponse :', `Corrigé ${'mot '.repeat(40)}`]) {
      expect([line, correctionLabel(line)]).toEqual([line, null]);
    }
  });
  it('is known by its file’s name when nothing in it says so', () => {
    for (const name of ['ce6 mahali2 tasshih.docx', 'ce6_mahali4_tasshih.docx', 'Tashih.docx', 'Corrigé contrôle 2.docx', 'corrige_ce6.docx', 'تصحيح الفرض.docx']) expect([name, wordCorrection(word(name, body), 'fr')]).toEqual([name, 'Corrigé']);
    for (const name of ['ce6_mahali4 (1).docx', 'Éveil scientifique.docx', 'Correctionnel.docx']) expect([name, wordCorrection(word(name, body), 'fr')]).toEqual([name, null]);
  });
  it('keeps its heading when the school’s header takes the place of the file’s', () => {
    const file = word('sujet.docx', header, name, body);
    const label = wordCorrection(file, 'fr');
    expect(label).toBe('عناصر الإجابة وسلم التنقيط');
    // The file's own header kept: the heading is in it already.
    expect(underCorrectionLabel(file.items, label)).toBe(file.items);
    const left = openingHeader(file.items, 20)!.items;
    const kept = underCorrectionLabel(left, label);
    expect(kept).toHaveLength(left.length + 1);
    expect(kept[0]).toMatchObject({ kind: 'text', fragment: { paragraphs: [label!], layout: [{ align: 'center', direction: 'rtl' }] } });
  });
  it('is told among what to check, wherever its heading is', () => {
    const paper = (block: object) => ({ ...emptyPaper(), freeBlocks: [{ id: 'one', partId: null, beforeQuestionId: null, ...block } as FreeBlock] });
    const told = (block: object) => paperIssues(paper(block)).find((issue) => issue.kind === 'correction');
    expect(told({ kind: 'text', paragraphs: ['Corrigé', 'Exercice 1'] })).toMatchObject({ blockId: 'one', text: 'Corrigé' });
    expect(told({ ...header })).toMatchObject({ text: 'عناصر الإجابة وسلم التنقيط' });
    expect(told({ kind: 'text', paragraphs: ['Exercice 1'] })).toBeUndefined();
    expect(paperCorrection(emptyPaper())).toBeNull();
  });
  it('is told still once its heading is an exercise’s title or a question’s words', () => {
    const made = (title: string, ...prompts: string[]) => {
      return { ...emptyPaper(), parts: [{ ...createPart(title, 0, prompts.map((prompt, index) => createQuestion('short_answer', { id: `q${index}`, prompt }))), id: 'part' }] };
    };
    const told = (...of: Parameters<typeof made>) => paperIssues(made(...of)).find((issue) => issue.kind === 'correction');
    expect(told('Exercice 1 – Corrigé', 'Calcule 2 × 7. Réponse = 14')).toEqual({ kind: 'correction', partId: 'part', beforeQuestionId: null, text: 'Exercice 1 – Corrigé' });
    expect(told('التمرين 1 – عناصر الإجابة', 'احسب')).toMatchObject({ partId: 'part' });
    expect(told('Exercice 1', 'Calcule', 'Corrigé : 28')).toMatchObject({ partId: 'part', questionId: 'q1', text: 'Corrigé : 28' });
    expect(told('Exercice 1', `Exercice 2 – Corrigé : ${'calcule puis écris ta réponse. '.repeat(5)}`)).toMatchObject({ questionId: 'q0' });
    for (const prompt of ['Le maître a corrigé les cahiers.', 'Corrige les phrases.', 'Lis la correction de Karim.', 'Mets au passé composé : il corrige.']) expect([prompt, told('Exercice 1', prompt)]).toEqual([prompt, undefined]);
  });
});
