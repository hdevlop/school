import 'reflect-metadata';
import { describe, expect, it } from 'bun:test';
import { PrivateStorageGuard, photoOwnerId } from '../../src/config/PrivateStorageGuard';

// The repository's answer is the ownership rule's (StudentGuards, ParentGuards);
// here it says yes for pupil "kid-1" and parent "mum-1" only, and records what was asked.
function guarded() {
  const asked: string[] = [];
  const guard = new PrivateStorageGuard({
    canSeeStudent: async (id: string) => { asked.push(`student:${id}`); return id === 'kid-1'; },
    canSeeParent: async (id: string) => { asked.push(`parent:${id}`); return id === 'mum-1'; },
  } as never);
  return { guard, asked };
}
const at = (path: string, wildcard?: string) => ({ req: { param: (name: string) => (name === '*' ? wildcard : undefined), path } });

describe('personal photos', () => {
  it('reads the owner from the file name, and nothing else', () => {
    expect(photoOwnerId('kid-1_avatar.png')).toBe('kid-1');
    // nanoid ids may hold an underscore.
    expect(photoOwnerId('a_b9_avatar.png')).toBe('a_b9');
    for (const name of ['kid-1.png', 'kid-1_avatar', '../kid-1_avatar.png', 'dir/kid-1_avatar.png', '_avatar.png']) {
      expect(photoOwnerId(name), name).toBeNull();
    }
  });

  it('serves a pupil’s photo to whoever may read the pupil, whatever the case or route', async () => {
    const { guard, asked } = guarded();
    expect(await guard.canActivate('students', at('/api/students/files/serve/kid-1_avatar.png'))).toBe(true);
    expect(await guard.canActivate('Students', at('/api/Students/files/preview/kid-1_avatar.png'))).toBe(true);
    expect(await guard.canActivate('students', at('/api/students/files/serve/kid-2_avatar.png'))).toBe(false);
    // The router's wildcard, when it gives one, is the file path.
    expect(await guard.canActivate('students', at('/ignored', 'kid-2_avatar.png'))).toBe(false);
    expect(asked).toEqual(['student:kid-1', 'student:kid-1', 'student:kid-2', 'student:kid-2']);
  });

  it('serves a parent’s photo by the parent rule', async () => {
    const { guard, asked } = guarded();
    expect(await guard.canActivate('parents', at('/api/parents/files/serve/mum-1_avatar.png'))).toBe(true);
    expect(await guard.canActivate('parents', at('/api/parents/files/serve/dad-9_avatar.png'))).toBe(false);
    expect(asked).toEqual(['parent:mum-1', 'parent:dad-9']);
  });

  it('refuses any other file in a photo namespace without asking', async () => {
    const { guard, asked } = guarded();
    for (const path of ['/api/students/files/serve/list.pdf', '/api/students/files/serve/%E0%A4%A', '/api/students/files/serve/']) {
      expect(await guard.canActivate('students', at(path)), path).toBe(false);
    }
    expect(asked).toEqual([]);
  });

  it('leaves the other namespaces to the signed-in sharing policy', async () => {
    const { guard, asked } = guarded();
    for (const namespace of ['staff', 'teachers', 'users', 'fee-types']) {
      expect(await guard.canActivate(namespace, at(`/api/${namespace}/files/serve/x_avatar.png`)), namespace).toBe(true);
    }
    expect(asked).toEqual([]);
  });
});
