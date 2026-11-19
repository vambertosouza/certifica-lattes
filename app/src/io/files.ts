/** Abertura dos arquivos no navegador (PDF.js e canvas). Nada sai do aparelho aqui. */
import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { AppDoc } from '../state';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

export const MAX_BYTES = 10 * 1024 * 1024;
export const MAX_PAGES = 10;
/** Páginas convertidas em imagem (prévia e leitura). */
export const IMG_PAGES = 6;

export function canvasBlob(c: HTMLCanvasElement, type = 'image/jpeg', q = 0.88): Promise<Blob> {
  return new Promise((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('falha ao gerar imagem'))), type, q));
}

function loadImg(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const u = URL.createObjectURL(blob), i = new Image();
    i.onload = () => res(i); i.onerror = () => rej(new Error('imagem não pôde ser aberta')); i.src = u;
  });
}

export function classify(f: File): 'pdf' | 'image' | null {
  if (f.type === 'application/pdf' || /\.pdf$/i.test(f.name)) return 'pdf';
  if (/^image\/(jpeg|png|webp)$/.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name)) return 'image';
  return null;
}

export async function prepareDoc(doc: AppDoc): Promise<void> {
  if (!doc.file) throw new Error('arquivo ausente');
  if (doc.file.size > MAX_BYTES) throw new Error('o arquivo passa de 10 MB. Envie só as páginas do certificado.');
  if (doc.kind === 'pdf') {
    const pdf = await pdfjsLib.getDocument({ data: await doc.file.arrayBuffer(), isEvalSupported: false }).promise;
    if (pdf.numPages > MAX_PAGES) throw new Error(`o PDF tem ${pdf.numPages} páginas; o limite é ${MAX_PAGES}. Envie só as páginas do certificado.`);
    doc.pageCount = pdf.numPages;
    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const tc = await page.getTextContent();
      const text = tc.items.map((it: any) => (it.str || '') + (it.hasEOL ? '\n' : ' ')).join('').replace(/[ \t]+/g, ' ').replace(/\n\s+/g, '\n').trim();
      let blob: Blob | null = null, url: string | null = null;
      if (i <= IMG_PAGES) {
        const v0 = page.getViewport({ scale: 1 }); const scale = Math.min(2.5, 1600 / Math.max(v0.width, v0.height));
        const vp = page.getViewport({ scale }); const c = document.createElement('canvas');
        c.width = Math.round(vp.width); c.height = Math.round(vp.height);
        const ctx = c.getContext('2d')!; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        blob = await canvasBlob(c); url = URL.createObjectURL(blob);
      }
      doc.pages.push({ n: i, text, blob, url });
    }
  } else {
    const blob = await normalizeImage(doc.file, 0);
    doc.pageCount = 1; doc.pages = [{ n: 1, text: '', blob, url: URL.createObjectURL(blob) }];
  }
}

/** Corrige a orientação, reduz para no máximo 2000 px e gira, se pedido. */
export async function normalizeImage(src: Blob, rotation: number): Promise<Blob> {
  let img: ImageBitmap | HTMLImageElement;
  try { img = await createImageBitmap(src, { imageOrientation: 'from-image' }); } catch { img = await loadImg(src); }
  const iw = img.width, ih = img.height, s = Math.min(1, 2000 / Math.max(iw, ih));
  const w = Math.round(iw * s), h = Math.round(ih * s), rot = ((rotation % 360) + 360) % 360;
  const c = document.createElement('canvas');
  if (rot === 90 || rot === 270) { c.width = h; c.height = w; } else { c.width = w; c.height = h; }
  const ctx = c.getContext('2d')!; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(c.width / 2, c.height / 2); ctx.rotate(rot * Math.PI / 180); ctx.drawImage(img, -w / 2, -h / 2, w, h);
  return canvasBlob(c);
}

export async function rotatePages(doc: AppDoc) {
  for (const p of doc.pages) {
    if (!p.blob) continue;
    const b = await normalizeImage(p.blob, 90);
    if (p.url) URL.revokeObjectURL(p.url);
    p.blob = b; p.url = URL.createObjectURL(b);
    if (p.ocr) { p.text = ''; p.ocr = false; }
  }
}

export function releaseDoc(doc: AppDoc) {
  doc.ctl?.abort();
  doc.pages.forEach(p => p.url && URL.revokeObjectURL(p.url));
}

export async function blobToBase64(b: Blob): Promise<string> {
  const buf = new Uint8Array(await b.arrayBuffer());
  let s = ''; const CH = 0x8000;
  for (let i = 0; i < buf.length; i += CH) s += String.fromCharCode(...buf.subarray(i, i + CH));
  return btoa(s);
}
