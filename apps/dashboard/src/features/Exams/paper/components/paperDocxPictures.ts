'use client';

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ExamPaper, ExamPaperQuestion } from '@sms/contracts';
import { PAPER_CSS } from '../config/paperDocument';
import { DRAWN_PX_MM, type ExportPicture, type ExportSource } from '../config/paperDocx';
import { pageSetup, type PageSetup } from '../config/paperPage';
import { Chart, Figure, ShapeFigure } from './PaperMath';

/**
 * The pictures a Word file of the paper needs, prepared in the browser: the
 * paper's own as they are (PNG and JPEG) or redrawn as PNG (WebP, which Word
 * does not open), and what the paper draws itself (a figure, a chart, a
 * shape, a picture's numbered points) drawn into a PNG at its printed size.
 * A picture that cannot be prepared is left out; the export tells it.
 */

/** The widest a picture is redrawn, in pixels: enough for print, small enough for the file. */
const MAX_PX = 2000;

const toBytes = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());

function canvasPicture(canvas: HTMLCanvasElement): Promise<ExportPicture | null> {
  return new Promise((resolve) => {
    canvas.toBlob(async (blob) => {
      resolve(blob ? { bytes: await toBytes(blob), type: 'png', width: canvas.width, height: canvas.height } : null);
    }, 'image/png');
  });
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('image'));
    image.src = url;
  });
}

/** A canvas with a white page under what is drawn on it. */
function sheet(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const context = canvas.getContext('2d');
  if (context) { context.fillStyle = '#fff'; context.fillRect(0, 0, canvas.width, canvas.height); }
  return { canvas, context };
}

/**
 * A picture's bytes. A data: URL is decoded here, never fetched: the app's
 * Content-Security-Policy lets `fetch` reach its own server only
 * (`connect-src 'self'`), and every picture put on a paper is a data: URL.
 */
export async function sourceBlob(src: string): Promise<Blob | null> {
  const data = /^data:([^,]*?)(;base64)?,([\s\S]*)$/u.exec(src);
  if (data) {
    const type = data[1].split(';')[0] || 'application/octet-stream';
    if (!data[2]) return new Blob([decodeURIComponent(data[3])], { type });
    const binary = atob(data[3]);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], { type });
  }
  const response = await fetch(src);
  return response.ok ? response.blob() : null;
}

/** One of the paper's pictures (a data: URL, the logo's address): kept as it is when Word reads it, else redrawn as PNG. */
async function sourcePicture(src: string): Promise<ExportPicture | null> {
  const blob = await sourceBlob(src);
  if (!blob) return null;
  // Drawn from a blob: address, which the policy lets a picture load (SVG included, which a bitmap cannot read).
  const url = URL.createObjectURL(blob);
  try {
    const image = await loadImage(url);
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    if (!width || !height) return null;
    if (blob.type === 'image/png' || blob.type === 'image/jpeg') {
      return { bytes: await toBytes(blob), type: blob.type === 'image/png' ? 'png' : 'jpeg', width, height };
    }
    const scale = Math.min(1, MAX_PX / width);
    const { canvas, context } = sheet(width * scale, height * scale);
    context?.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvasPicture(canvas);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The paper's styles for its figures and charts, for an SVG drawn on its own: `.exam-paper .figure .edge` becomes `.figure .edge`. */
const DRAWING_CSS = (PAPER_CSS.match(/\.exam-paper \.(?:figure|chart)[^{}]*\{[^}]*\}/gu) ?? []).map((rule) => rule.replaceAll('.exam-paper ', '')).join('');

/**
 * A drawing of the paper's as a PNG: its SVG as the paper prints it, with
 * the paper's styles, drawn at `DRAWN_PX_MM` pixels a millimetre so the
 * export gives it its printed size back.
 */
async function svgPicture(markup: string): Promise<ExportPicture | null> {
  // The classes of the block holding it (« figure cm », « chart »), which the paper's styles name.
  const wrapper = /<div class="([^"]*)"[^>]*>\s*<svg/u.exec(markup)?.[1] ?? '';
  const svg = /<svg[\s\S]*<\/svg>/u.exec(markup)?.[0];
  if (!svg) return null;
  const width = Number(/<svg[^>]*\swidth="([\d.]+)mm"/u.exec(svg)?.[1]);
  const height = Number(/<svg[^>]*\sheight="([\d.]+)mm"/u.exec(svg)?.[1]);
  if (!(width > 0 && height > 0)) return null;
  const own = svg.replace(/^<svg/u, `<svg xmlns="http://www.w3.org/2000/svg" class="${wrapper}"`)
    .replace(/(<svg[^>]*>)/u, `$1<style>${DRAWING_CSS}</style>`)
    .replace(/(<svg[^>]*?)\sclass="([^"]*)"([^>]*?)\sclass="([^"]*)"/u, '$1 class="$2 $4"$3');
  const url = URL.createObjectURL(new Blob([own], { type: 'image/svg+xml' }));
  try {
    const image = await loadImage(url);
    const { canvas, context } = sheet(width * DRAWN_PX_MM, height * DRAWN_PX_MM);
    context?.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvasPicture(canvas);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A « label » question's picture with its numbered points drawn on it, as the paper prints them. */
async function labelPicture(question: ExamPaperQuestion, setup: PageSetup): Promise<ExportPicture | null> {
  const image = question.image;
  if (!image) return null;
  const loaded = await loadImage(image.src);
  const printed = Math.min((image.width / 100) * setup.textWidth, (setup.pictureHeight * loaded.naturalWidth) / loaded.naturalHeight);
  const width = Math.min(MAX_PX, printed * DRAWN_PX_MM);
  const height = (width * loaded.naturalHeight) / loaded.naturalWidth;
  const { canvas, context } = sheet(width, height);
  if (!context) return null;
  context.drawImage(loaded, 0, 0, width, height);
  const pxMm = width / printed;
  const radius = 2.6 * pxMm;
  (question.labels ?? []).forEach((point, index) => {
    const x = (point.x / 100) * width;
    const y = (point.y / 100) * height;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fillStyle = '#fff';
    context.fill();
    context.lineWidth = 0.35 * pxMm;
    context.strokeStyle = '#111';
    context.stroke();
    context.fillStyle = '#111';
    context.font = `700 ${3 * pxMm}px Arial, sans-serif`;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.fillText(String(index + 1), x, y);
  });
  return canvasPicture(canvas);
}

/** Every picture the export of `paper` needs, by its id (paperExportSources); one that fails is not there. */
export async function prepareExportPictures(paper: ExamPaper, sources: readonly ExportSource[], key: boolean) {
  const questions = new Map(paper.parts.flatMap((part) => part.questions).map((question) => [question.id, question]));
  const prepared = new Map<string, ExportPicture>();
  await Promise.all(sources.map(async (source) => {
    try {
      let picture: ExportPicture | null = null;
      if ('src' in source) picture = await sourcePicture(source.src);
      else {
        const question = questions.get(source.questionId);
        if (!question) return;
        if (source.drawn === 'label') picture = await labelPicture(question, pageSetup(paper.header));
        else if (source.drawn === 'shape') picture = question.shape ? await svgPicture(renderToStaticMarkup(createElement(ShapeFigure, { shape: question.shape }))) : null;
        else if (source.drawn === 'figure') picture = await svgPicture(renderToStaticMarkup(createElement(Figure, { question, showKey: key })));
        else picture = await svgPicture(renderToStaticMarkup(createElement(Chart, { question, showKey: key })));
      }
      if (picture) prepared.set(source.id, picture);
    } catch {
      // Left out: the export tells it.
    }
  }));
  return prepared;
}

/** A name every file system accepts. */
export const docxFileName = (title: string) => `${title.replace(/[\u0000-\u001f<>:"/\\|?*]+/gu, ' ').replace(/\s+/gu, ' ').trim() || 'examen'}.docx`;

export function downloadDocx(bytes: Uint8Array, name: string) {
  const blob = new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  // Chrome reads the blob, and its name, after the click returns.
  setTimeout(() => URL.revokeObjectURL(url), 40_000);
}
