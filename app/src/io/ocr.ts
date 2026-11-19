/**
 * OCR no navegador com Tesseract.js (RF06). A imagem não sai do aparelho para o OCR.
 * O motor e o modelo de português vêm do próprio app na primeira vez e ficam em cache.
 */
import type { AppDoc } from '../state';

type TWorker = { recognize(img: Blob): Promise<{ data: { text: string; confidence: number } }>; terminate(): Promise<unknown> };
let workerP: Promise<TWorker> | null = null;

async function getWorker(onProgress: (msg: string) => void): Promise<TWorker> {
  if (!workerP) {
    workerP = (async () => {
      const { createWorker } = await import('tesseract.js');
      // Motor e modelo servidos pelo próprio app (public/ocr): nada vem de CDN de terceiros.
      const base = new URL('ocr/', document.baseURI).href;
      return createWorker('por', 1, {
        workerPath: base + 'worker.min.js',
        corePath: base,
        langPath: base.replace(/\/$/, ''),
        workerBlobURL: false,
        logger: (m: { status: string; progress: number }) => {
          if (m.status === 'loading language traineddata' || m.status === 'loading tesseract core') onProgress('Preparando o reconhecimento de texto (só na primeira vez)…');
        },
      }) as unknown as TWorker;
    })();
    workerP.catch(() => { workerP = null; });
  }
  return workerP;
}

/** Páginas sem texto selecionável que têm imagem. */
export const needsOCR = (doc: AppDoc) => !doc.pages.some(p => p.text && p.text.length > 30) && doc.pages.some(p => p.blob);

/** Extrai texto das páginas sem texto. Devolve true se algum texto foi obtido. */
export async function runOCR(doc: AppDoc, onProgress: (msg: string) => void, signal?: AbortSignal): Promise<boolean> {
  const w = await getWorker(onProgress);
  let got = false;
  const alvo = doc.pages.filter(p => p.blob && !p.text);
  for (const [i, p] of alvo.entries()) {
    if (signal?.aborted) throw new DOMException('cancelado', 'AbortError');
    onProgress(`Reconhecendo o texto da página ${i + 1} de ${alvo.length}…`);
    const r = await w.recognize(p.blob!);
    const text = (r.data.text || '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    if (text.length > 10) { p.text = text; p.ocr = true; got = true; }
  }
  return got;
}
