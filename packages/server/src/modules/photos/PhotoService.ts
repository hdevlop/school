import type { PhotoKind } from '@sms/contracts';
import { Err, I18n, Service } from '../../najm';
import { shrinkPhotoBytes } from '../../shared/photos';

/** Uploaded photos as they are stored: shrunk (shared/photos), or refused. */
@Service()
export class PhotoService {
  @I18n('files.errors') private t!: (key: string) => string;

  /** The upload as a WebP file ready for `StorageService.processFile`; refused when it is no image. */
  async shrink(input: Blob, kind: PhotoKind): Promise<File> {
    const bytes = await shrinkPhotoBytes(Buffer.from(await input.arrayBuffer()), kind);
    if (!bytes) Err(415, this.t('invalidImageType'));
    return new File([new Uint8Array(bytes)], 'photo.webp', { type: 'image/webp' });
  }
}
