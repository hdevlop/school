import { existsSync } from 'node:fs';
import { readFile, unlink, writeFile } from 'node:fs/promises';
import { isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { nanoid } from 'nanoid';
import { db } from '../database/db';
import { env } from '../env';
import { photoFileName, shrinkPhotoBytes } from '../shared/photos';

// Bus and staff photos uploaded before photos were shrunk are stored as the
// phone took them (several MB, called *_photo.png or *_avatar.png). This
// shrinks each one as an upload is shrunk now (shared/photos), stores it under
// its .webp name, points the bus or the staff login at it, then removes the
// old file. Run once after the deploy that shrinks uploads; a photo already
// stored as .webp is left alone, so a second run changes nothing.
//
// Dry-run (default) reads and shrinks every photo and reports the sizes,
// writing nothing. --apply writes. --storage=<folder> overrides the uploads
// folder, which is otherwise the server's own (SCHOOL_STORAGE_PATH, relative
// to apps/dashboard, where the server runs).
const option = (name: string) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const apply = process.argv.includes('--apply');
const dashboardDir = fileURLToPath(new URL('../../../../apps/dashboard', import.meta.url));
const configured = option('storage') ?? env.app.storagePath;
const storageDir = isAbsolute(configured) ? configured : resolve(option('storage') ? process.cwd() : dashboardDir, configured);
if (!existsSync(storageDir)) throw new Error(`No uploads folder at ${storageDir}: pass --storage=<folder>`);

type Photo = { kind: 'vehicle' | 'staff'; ownerId: string; label: string; image: string; userId?: string };
// A stored path: /api/<namespace>/files/serve/<file>[?v=...]
const served = (namespace: string, image: string) => new RegExp(`^/api/${namespace}/files/serve/([^?]+)`).exec(image)?.[1];

const photos: Photo[] = [
  ...(await db.execute<{ id: string; name: string; image: string }>(sql`select id, name, image from vehicles where image is not null`))
    .map((row) => ({ kind: 'vehicle' as const, ownerId: row.id, label: row.name, image: row.image })),
  ...(await db.execute<{ id: string; name: string; image: string; user_id: string }>(sql`
      select s.id, u.name, u.image, u.id as user_id from staff s join users u on u.id = s.user_id where u.image is not null`))
    .map((row) => ({ kind: 'staff' as const, ownerId: row.id, label: row.name, image: row.image, userId: row.user_id })),
];

const mb = (bytes: number) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;
let before = 0, after = 0, done = 0;
const skipped: string[] = [];

for (const photo of photos) {
  const namespace = photo.kind === 'vehicle' ? 'vehicles' : 'staff';
  const file = served(namespace, photo.image);
  // A default illustration, a photo already shrunk, or a path this script does not know.
  if (!file || decodeURIComponent(file).endsWith('.webp')) continue;
  const source = join(storageDir, namespace, decodeURIComponent(file));
  if (!existsSync(source)) { skipped.push(`${photo.label}: ${namespace}/${file} is missing`); continue; }

  const original = await readFile(source);
  const shrunk = await shrinkPhotoBytes(original, photo.kind);
  if (!shrunk) { skipped.push(`${photo.label}: ${namespace}/${file} is not an image sharp can read`); continue; }
  before += original.length; after += shrunk.length; done += 1;
  console.log(`${photo.kind.padEnd(7)} ${photo.label}: ${mb(original.length)} → ${mb(shrunk.length)}`);
  if (!apply) continue;

  const name = photoFileName(photo.ownerId, photo.kind === 'vehicle' ? 'photo' : 'avatar');
  await writeFile(join(storageDir, namespace, name), shrunk);
  // The path changes, so a browser holding the old photo fetches the new one.
  const path = `/api/${namespace}/files/serve/${name}?v=${nanoid(8)}`;
  if (photo.kind === 'vehicle') await db.execute(sql`update vehicles set image = ${path} where id = ${photo.ownerId}`);
  else await db.execute(sql`update users set image = ${path} where id = ${photo.userId}`);
  await unlink(source);
}

console.log(`\n${apply ? 'Shrunk' : 'Would shrink'} ${done} photo(s): ${mb(before)} → ${mb(after)} (${storageDir})`);
for (const line of skipped) console.log(`skipped ${line}`);
if (!apply && done) console.log('Dry run: nothing written. Run again with --apply.');
process.exit(0);
