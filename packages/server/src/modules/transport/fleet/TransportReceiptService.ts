import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { StorageService } from 'najm-storage';
import { count, eq } from 'drizzle-orm';
import { DB } from '../../../database/db';
import { maintenance, refuels } from '../../../database/schema';
import { Err, I18n, Repository, Service } from '../../../najm';

/**
 * Private: the generic storage route refuses it (PrivateStorageGuard), so an
 * invoice is read only through the maintenance or fuel route that holds it.
 */
export const TRANSPORT_NAMESPACE = 'transport';
/** A stored receipt's name: the hash of its stored bytes, so one file is kept once. */
export const TRANSPORT_RECEIPT_NAME = /^([0-9a-f]{64})\.(webp|pdf)$/;

const IMAGE_FORMATS = new Set(['jpeg', 'png', 'webp', 'heif']);
const PDF_MAGIC = Buffer.from('%PDF-');
// A 40-megapixel ceiling refuses a decompression bomb before it is decoded.
const MAX_INPUT_PIXELS = 40_000_000;
// An invoice must stay readable: larger than a homework photo.
const MAX_EDGE = 2000;
const WEBP_QUALITY = 80;
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const MAX_PDF_BYTES = 10 * 1024 * 1024;

const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

export const receiptMimeType = (fileName: string) => fileName.endsWith('.pdf') ? 'application/pdf' : 'image/webp';

/** The first File in a multipart body, whatever its field is called. */
export const firstUploadedFile = (body: Record<string, unknown>): File | null => {
  for (const value of Object.values(body ?? {})) {
    if (value instanceof File) return value;
    if (Array.isArray(value)) {
      const file = value.find((item): item is File => item instanceof File);
      if (file) return file;
    }
  }
  return null;
};

// The reader was already checked against the record, so the browser may keep
// the file for the session; a shared cache may not.
export function receiptResponse(bytes: Uint8Array, mimeType: string) {
  return new Response(new Blob([new Uint8Array(bytes)], { type: mimeType }), {
    headers: {
      'Content-Type': mimeType,
      'Content-Disposition': 'inline',
      'Cache-Control': 'private, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

/** Which garage visits and fill-ups still name a stored receipt, in every year. */
@Repository()
export class TransportReceiptRepository {
  declare db: DB;

  async referenceCount(fileName: string) {
    const [visits] = await this.db.select({ count: count() }).from(maintenance).where(eq(maintenance.receiptFile, fileName));
    const [fillUps] = await this.db.select({ count: count() }).from(refuels).where(eq(refuels.receiptFile, fileName));
    return Number(visits?.count ?? 0) + Number(fillUps?.count ?? 0);
  }
}

/**
 * The invoice of a garage visit or the ticket of a fill-up. The browser
 * shrinks a photo first, but that is a convenience: what is written is decided
 * here. A PDF is kept as received; an image is turned upright, fitted in
 * 2000 px and re-encoded as WebP, which drops its GPS position and camera.
 */
@Service()
export class TransportReceiptService {
  @I18n('fleet.errors') private t!: (key: string) => string;

  constructor(
    private storage: StorageService,
    private repository: TransportReceiptRepository,
  ) {}

  /** Stores the upload and returns its stored name. */
  async store(upload: File | null): Promise<string> {
    if (!upload) return Err(400, this.t('receiptMissing'));
    if (upload.size > MAX_UPLOAD_BYTES) return Err(413, this.t('receiptTooLarge'));
    const source = Buffer.from(await upload.arrayBuffer());
    let bytes: Buffer;
    let extension: 'pdf' | 'webp';
    if (source.subarray(0, PDF_MAGIC.length).equals(PDF_MAGIC)) {
      if (source.length > MAX_PDF_BYTES) return Err(413, this.t('receiptTooLarge'));
      bytes = source;
      extension = 'pdf';
    } else {
      bytes = await this.encode(source);
      extension = 'webp';
    }
    const fileName = `${sha256(bytes)}.${extension}`;
    if (!(await this.storage.getInfo(TRANSPORT_NAMESPACE, fileName))) {
      await this.storage.save(TRANSPORT_NAMESPACE, fileName, bytes, receiptMimeType(fileName));
    }
    return fileName;
  }

  private async encode(source: Buffer): Promise<Buffer> {
    try {
      const { format } = await sharp(source, { limitInputPixels: MAX_INPUT_PIXELS }).metadata();
      if (!format || !IMAGE_FORMATS.has(format)) return Err(415, this.t('receiptUnsupported'));
      return await sharp(source, { limitInputPixels: MAX_INPUT_PIXELS })
        .rotate()
        .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: WEBP_QUALITY })
        .toBuffer();
    } catch (error) {
      if ((error as { status?: number })?.status) throw error;
      return Err(415, this.t('receiptUnsupported'));
    }
  }

  async read(fileName: string | null | undefined) {
    if (!fileName || !TRANSPORT_RECEIPT_NAME.test(fileName)) return Err(404, this.t('receiptNotFound'));
    const bytes = await this.storage.get(TRANSPORT_NAMESPACE, fileName);
    if (!bytes) return Err(404, this.t('receiptNotFound'));
    return { bytes: bytes as Uint8Array, mimeType: receiptMimeType(fileName) };
  }

  /** Deletes a receipt no visit or fill-up names any more. Call after the row changed. */
  async releaseIfUnreferenced(fileName: string | null | undefined) {
    if (!fileName || !TRANSPORT_RECEIPT_NAME.test(fileName)) return;
    if (await this.repository.referenceCount(fileName) > 0) return;
    await this.storage.delete(TRANSPORT_NAMESPACE, fileName);
  }
}
