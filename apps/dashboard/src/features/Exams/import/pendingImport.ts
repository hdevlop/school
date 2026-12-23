import type { PaperOwner } from '../paper/config/paperOwner';

/**
 * The files dropped on a folder, on their way to the editor of the paper
 * chosen for them. Kept in this tab only: a file never goes through an
 * address, and a page loaded again starts without one.
 */
let pending: { paper: string; files: File[] } | null = null;

const paperKey = (owner: PaperOwner, id: string) => `${owner}:${id}`;

export function sendToPaper(owner: PaperOwner, id: string, files: File[]) {
  pending = { paper: paperKey(owner, id), files };
}

/** The files sent to this paper, left where they are: React may draw a page twice before it is shown. */
export const filesForPaper = (owner: PaperOwner, id: string): File[] | null => (pending?.paper === paperKey(owner, id) ? pending.files : null);

/** Once the paper has taken them, or another one is opened. */
export function clearPaperFiles() { pending = null; }
