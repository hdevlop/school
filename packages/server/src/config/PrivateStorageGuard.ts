import { createGuard } from 'najm-guard';
import { Ctx, Injectable, Params } from '../najm';
import { PhotoAccessRepository } from '../modules/students/PhotoAccessRepository';

/**
 * Namespaces the generic file route never serves. Massar originals and
 * previews are internal inputs. Homework photos can show pupils' faces and
 * names, so they are read only through their homework, which checks who is
 * asking (GET /homework/:id/attachments/:attachmentId). Bus invoices and
 * fuel tickets are read through their visit or fill-up
 * (GET /maintenance/:id/receipt, GET /refuels/:id/receipt). A teacher's own
 * files are read through their row, which knows whose they are
 * (GET /teacher-files/:id/content).
 */
export const PRIVATE_STORAGE_NAMESPACES: readonly string[] = ['massar', 'homework', 'transport', 'teacher-files'];

/**
 * Namespaces of personal photos, `<owner id>_avatar.<ext>`, served only to
 * whoever may read the owner's record (PhotoAccessRepository): a pupil's to
 * the pupil, their parents, the teachers who taught them, their monitor or
 * supervisor and school-wide roles; a parent's to the parent, their children
 * and their children's teachers. Other namespaces follow the signed-in
 * sharing policy (docs/tests/production-browser/security.md): staff photos are
 * shown beside timetables, announcements and messages to every role.
 */
export const OWNED_PHOTO_NAMESPACES = ['students', 'parents'] as const;
type PhotoNamespace = (typeof OWNED_PHOTO_NAMESPACES)[number];

/** The owner's id in a photo's file name; null for any other name, which is refused. */
export function photoOwnerId(filePath: string): string | null {
  return /^([A-Za-z0-9_-]{1,64})_avatar\.[A-Za-z0-9]{1,8}$/u.exec(filePath)?.[1] ?? null;
}

/** The file path as najm-storage reads it (StorageController.extractFilePath). */
function requestedFile(c: RouteContext, namespace: string): string {
  const wildcard = c.req.param('*');
  if (wildcard) return wildcard;
  for (const segment of ['files/serve/', 'files/preview/']) {
    const marker = `${namespace}/${segment}`;
    const at = c.req.path.indexOf(marker);
    if (at !== -1) {
      try {
        return decodeURIComponent(c.req.path.slice(at + marker.length));
      } catch {
        return '';
      }
    }
  }
  return '';
}

type RouteContext = { req: { param(name: string): string | undefined; path: string } };

/** Case-insensitive because local storage also runs on Windows. */
@Injectable()
export class PrivateStorageGuard {
  constructor(private photos: PhotoAccessRepository) {}

  async canActivate(@Params('namespace') namespace: string | undefined, @Ctx() c: RouteContext) {
    const name = namespace?.toLowerCase() ?? '';
    if (PRIVATE_STORAGE_NAMESPACES.includes(name)) return false;
    if (!(OWNED_PHOTO_NAMESPACES as readonly string[]).includes(name)) return true;
    const owner = photoOwnerId(requestedFile(c, namespace!));
    if (!owner) return false;
    return (name as PhotoNamespace) === 'students' ? this.photos.canSeeStudent(owner) : this.photos.canSeeParent(owner);
  }
}
export const privateStorage = createGuard(PrivateStorageGuard);
