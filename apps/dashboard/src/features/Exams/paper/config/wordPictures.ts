import { FREE_IMAGE_CROP_MAX, type FreeImageCrop } from '@sms/contracts';

/**
 * The pictures of a text copied in Word. The HTML it puts on the clipboard
 * says where each stands and how large, but names a file on the teacher's
 * computer (`file:///…/clip_image001.png`) a page may not open; the picture
 * itself is in the RTF copied with it, as hexadecimal. Word numbers a shape
 * alike in both: `_x0000_i1030` or `o:spid` here, `\shplid1030` there.
 */

/** `floating`: placed apart from the words; `beside`: the side it stands at when the words run beside it. */
export type PastedPicture = {
  mediaType: string; bytes: Uint8Array;
  /** As shown: millimetres, and width over height. */
  width: number | null; ratio: number | null;
  crop?: FreeImageCrop; floating?: boolean; beside?: 'left' | 'right';
};

type RtfPicture = { id?: string; mediaType: string; start: number; end: number; crop?: FreeImageCrop; uncroppable?: boolean; ratio: number | null };

const BLIPS: Record<string, string> = { png: 'image/png', jpeg: 'image/jpeg' };
/** After the kind of picture: its other control words and its own number, then its bytes. */
const BLIP_END = /(?:\\(?!bin)[a-z]+-?\d* ?|\{\\\*\\blipuid[^{}]*\}|\s+)*/iuy;

/** The RTF's PNG and JPEG pictures, in its order. Its copies for older programs (Windows metafiles) are left out. */
export function rtfPictures(rtf: string): RtfPicture[] {
  const found: RtfPicture[] = [];
  for (const match of rtf.matchAll(/\\(png|jpeg)blip(?![a-z])/gu)) {
    let open = rtf.lastIndexOf('\\pict', match.index);
    // Not its properties (\picprop, \picwgoal…): the picture's own group.
    while (open > 0 && /[a-z]/u.test(rtf[open + 5])) open = rtf.lastIndexOf('\\pict', open - 1);
    if (open < 0) continue;
    const head = rtf.slice(open, match.index);
    BLIP_END.lastIndex = match.index + match[0].length;
    const start = match.index + match[0].length + (BLIP_END.exec(rtf)?.[0].length ?? 0);
    const end = rtf.indexOf('}', start);
    if (end <= start || !/^[0-9a-f\s]{8}/iu.test(rtf.slice(start, start + 8))) continue;

    // A picture among the words has its number in its properties; a floating one is the fill of the shape around it.
    let id = /\\picprop[^{}]*\\shplid(\d+)/u.exec(head)?.[1];
    if (id) id = `i${id}`;
    else if (/\\sn pib\}\s*\{\\sv\s*\{\s*$/u.test(rtf.slice(Math.max(0, open - 60), open))) {
      const shape = /\\shplid(\d+)/u.exec(rtf.slice(rtf.lastIndexOf('\\shplid', open), open))?.[1];
      if (shape) id = `s${shape}`;
    }

    const twips = (name: string) => Number(new RegExp(`\\\\${name}(-?\\d+)`, 'u').exec(head)?.[1] ?? 0);
    const size = { width: twips('picwgoal'), height: twips('pichgoal') };
    const share = (side: string, whole: number) => (whole > 0 ? Math.max(0, Math.round((twips(side) / whole) * 1000) / 10) : 0);
    const crop = { left: share('piccropl', size.width), top: share('piccropt', size.height), right: share('piccropr', size.width), bottom: share('piccropb', size.height) };
    const cut = Object.values(crop).some((value) => value > 0);
    const uncroppable = crop.left + crop.right > FREE_IMAGE_CROP_MAX || crop.top + crop.bottom > FREE_IMAGE_CROP_MAX;
    const shown = {
      width: size.width * (1 - (crop.left + crop.right) / 100) * (twips('picscalex') || 100),
      height: size.height * (1 - (crop.top + crop.bottom) / 100) * (twips('picscaley') || 100),
    };
    found.push({
      ...(id ? { id } : {}), mediaType: BLIPS[match[1]], start, end, ...(cut && !uncroppable ? { crop } : {}), ...(uncroppable ? { uncroppable } : {}),
      ratio: shown.width > 0 && shown.height > 0 ? shown.width / shown.height : null,
    });
  }
  return found;
}

/** Hexadecimal written over several lines, read without a copy of it: a photograph's is millions of characters. */
function hexBytes(text: string, start: number, end: number): Uint8Array {
  const bytes = new Uint8Array((end - start) >> 1);
  let count = 0;
  let high = -1;
  for (let at = start; at < end; at += 1) {
    const code = text.charCodeAt(at);
    const digit = code >= 48 && code <= 57 ? code - 48 : code >= 97 && code <= 102 ? code - 87 : code >= 65 && code <= 70 ? code - 55 : -1;
    if (digit < 0) continue;
    if (high < 0) high = digit;
    else { bytes[count++] = high * 16 + digit; high = -1; }
  }
  return bytes.slice(0, count);
}

const UNIT_MM: Record<string, number> = { pt: 25.4 / 72, in: 25.4, cm: 10, mm: 1, px: 25.4 / 96 };
function measure(css: string, name: string): number {
  const match = new RegExp(`(?:^|;)\\s*${name}\\s*:\\s*(-?[\\d.]+)(pt|in|cm|mm|px)`, 'iu').exec(css);
  return match ? Number(match[1]) * UNIT_MM[match[2].toLowerCase()] : 0;
}

type Shown = Omit<PastedPicture, 'mediaType' | 'bytes' | 'crop'>;

/** A picture's size and place as the HTML gives them: an `<img>`, or Word's `<v:shape>` around a `<v:imagedata>`. */
function shownAs(element: Element, textWidth: number): Shown {
  const css = element.getAttribute('style') ?? '';
  const vector = element.localName === 'v:shape';
  const pixels = (name: string) => measure(css, name) || (vector ? 0 : (parseFloat(element.getAttribute(name) ?? '') || 0) * UNIT_MM.px);
  const width = pixels('width');
  const height = pixels('height');
  const shown: Shown = { width: width > 0 ? width : null, ratio: width > 0 && height > 0 ? width / height : null };
  if (!vector) {
    const side = /(?:^|;)\s*float\s*:\s*(left|right)/iu.exec(css)?.[1] ?? element.getAttribute('align');
    if (side === 'left' || side === 'right') return { ...shown, floating: true, beside: side };
    return element.closest('[style*="position:absolute"]') ? { ...shown, floating: true } : shown;
  }
  if (!/position\s*:\s*absolute/iu.test(css)) return shown;
  const wrap = Array.from(element.getElementsByTagName('*')).find((item) => item.localName === 'w:wrap')?.getAttribute('type');
  if (!/^(square|tight|through)$/u.test(wrap ?? '')) return { ...shown, floating: true };
  const place = /mso-position-horizontal\s*:\s*(left|right)/iu.exec(css)?.[1];
  const beside = place === 'left' || place === 'right' ? place : measure(css, 'margin-left') + width / 2 < textWidth / 2 ? 'left' : 'right';
  return { ...shown, floating: true, beside };
}

const EMBEDDED = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/iu;

/** The pictures of a pasted document that can be read, by the element each stands at. */
export function pastedPictures(root: DocumentFragment, html: string, rtf: string, textWidth: number): Map<Element, PastedPicture> {
  const found = new Map<Element, PastedPicture>();
  const elements = Array.from(root.querySelectorAll('img, v\\:shape'))
    .filter((element) => element.localName === 'img' || Array.from(element.getElementsByTagName('*')).some((item) => item.localName === 'v:imagedata'));
  if (!elements.length) return found;

  const waiting: { element: Element; id: string | null; shown: Shown }[] = [];
  for (const element of elements) {
    const shown = shownAs(element, textWidth);
    const embedded = EMBEDDED.exec(element.getAttribute('src') ?? '');
    if (embedded) {
      try {
        found.set(element, { ...shown, mediaType: embedded[1].toLowerCase(), bytes: Uint8Array.from(atob(embedded[2].replace(/\s/gu, '')), (char) => char.charCodeAt(0)) });
      } catch { /* Not a picture after all: told as one that cannot be read. */ }
      continue;
    }
    // Drawings grouped in Word name several shapes: no one picture of the RTF is what they show.
    const name = (element.getAttribute('v:shapes') ?? element.getAttribute('id') ?? '').trim();
    if (!/\s/u.test(name)) waiting.push({ element, id: element.getAttribute('o:spid') ?? (name || null), shown });
  }
  if (!waiting.length || !rtf) return found;

  const pictures = rtfPictures(rtf);
  // A shape Word named (« Image 1 ») has its number in the drawing beside it, in a comment for browsers.
  const numbers = new Map<string, string>();
  for (const [tag] of html.matchAll(/<v:shape\s[^>]*>/gu)) {
    const id = /\sid="([^"]+)"/u.exec(tag)?.[1];
    const number = /\so:spid="([^"]+)"/u.exec(tag)?.[1];
    if (id && number) numbers.set(id, number);
  }
  const take = ({ element, shown }: (typeof waiting)[number], picture: RtfPicture) => {
    found.set(element, {
      ...shown, mediaType: picture.mediaType, bytes: hexBytes(rtf, picture.start, picture.end),
      ...(picture.crop ? { crop: picture.crop } : {}),
      // Cut to almost nothing in Word: it comes whole, its shape then its own.
      ...(picture.uncroppable ? { ratio: null } : {}),
    });
  };
  const used = new Set<RtfPicture>();
  const left = waiting.filter((item) => {
    const number = /^_x0000_([is]\d+)$/u.exec((item.id && numbers.get(item.id)) ?? item.id ?? '')?.[1];
    const picture = number && pictures.find((candidate) => candidate.id === number);
    if (!picture) return true;
    used.add(picture);
    take(item, picture);
    return false;
  });
  // Copied by another program, without numbers: as many on each side, in order, each of the same shape.
  const others = pictures.filter((picture) => !used.has(picture));
  const alike = (a: number | null, b: number | null) => a !== null && b !== null && Math.abs(a / b - 1) < 0.05;
  if (left.length === others.length && left.every((item, index) => alike(item.shown.ratio, others[index].ratio))) {
    left.forEach((item, index) => take(item, others[index]));
  }
  return found;
}
