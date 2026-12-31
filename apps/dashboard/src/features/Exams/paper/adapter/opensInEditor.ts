import type { ExamPaper } from '@sms/contracts';
import { checkDocument } from 'najm-editor';
import { schoolHost } from './schoolHost';
import { toDocument } from './toDocument';

/**
 * Whether the editor this page has can open the paper. One it cannot open
 * must never be saved: the teacher would find an error in its place, and
 * loading the page again would not bring it back.
 */
export const opensInEditor = (paper: ExamPaper) => checkDocument(toDocument(paper), schoolHost).length === 0;

/** Whether a change leaves the paper one the editor can open. One that already could not be may change: that is how it is mended. */
export const staysOpenable = (next: ExamPaper, from: ExamPaper) => opensInEditor(next) || !opensInEditor(from);
