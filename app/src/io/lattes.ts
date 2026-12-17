/** Abre o arquivo do Lattes (XML, ZIP ou PDF) no próprio aparelho. */
import JSZip from 'jszip';
import * as pdfjsLib from 'pdfjs-dist';
import { decodeXML, parseLattesText, parseLattesXML, type Curriculo } from '@cl/shared';
import './files'; // configura o worker do PDF.js

const MAX = 30 * 1024 * 1024;

async function pdfLines(data: ArrayBuffer): Promise<string[]> {
  const pdf = await pdfjsLib.getDocument({ data, isEvalSupported: false }).promise;
  const lines: string[] = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const tc = await (await pdf.getPage(n)).getTextContent();
    let line = '', y: number | null = null;
    for (const it of tc.items as any[]) {
      const iy = Math.round(it.transform?.[5] ?? 0);
      if (y !== null && Math.abs(iy - y) > 3 && line.trim()) { lines.push(line); line = ''; }
      line += (line && !line.endsWith(' ') ? ' ' : '') + it.str; y = iy;
      if (it.hasEOL) { if (line.trim()) lines.push(line); line = ''; y = null; }
    }
    if (line.trim()) lines.push(line);
  }
  return lines;
}

export async function openLattes(file: File): Promise<Curriculo> {
  if (file.size > MAX) throw new Error('O arquivo passa de 30 MB.');
  const name = file.name.toLowerCase();
  if (name.endsWith('.pdf')) return parseLattesText(await pdfLines(await file.arrayBuffer()));
  let bytes: Uint8Array = new Uint8Array(await file.arrayBuffer());
  if (name.endsWith('.zip')) {
    const entry = Object.values((await JSZip.loadAsync(bytes)).files).find(f => /\.xml$/i.test(f.name));
    if (!entry) throw new Error('O ZIP não tem um arquivo XML.');
    bytes = await entry.async('uint8array');
    if (bytes.length > MAX) throw new Error('O XML passa de 30 MB.');
  } else if (!name.endsWith('.xml')) throw new Error('Envie o Lattes em XML, ZIP ou PDF.');
  return parseLattesXML(decodeXML(bytes));
}
