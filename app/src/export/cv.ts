/** Currículo gerado: prévia em HTML, PDF e DOCX, tudo no aparelho. */
import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import qrcode from 'qrcode-generator';
import type { Block, ModelId } from '@cl/shared';

export interface CVDoc {
  modelo: ModelId;
  nome: string;
  contato: string[];
  blocos: Block[];
  /** JPEG em data URL. */
  foto?: string;
  qrURL?: string;
  selo: string[];
}

const BLUE: [number, number, number] = [25, 87, 184];
const SIDE_BLOCKS = ['competencias', 'idiomas'];
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
const qr = (url: string) => { const q = qrcode(0, 'M'); q.addData(url); q.make(); return q; };

export function cvHTML(d: CVDoc): string {
  const block = (b: Block) => {
    let body = '';
    if (b.texto) body = `<p>${esc(b.texto)}</p>`;
    else if (b.barras) { const max = Math.max(1, ...b.barras.map(x => x[1])); body = b.barras.map(([y, n]) => `<div class="bar"><span>${y}</span><i style="width:${n / max * 100}%"></i><span>${n}</span></div>`).join(''); }
    else if (b.id === 'competencias') body = `<ul>${b.entradas!.map(e => `<li>${esc(e.titulo)}</li>`).join('')}</ul>`;
    else body = b.entradas!.map(e => `<div class="entry"><span class="y">${esc(e.quando || '')}</span><div><b>${esc(e.titulo)}</b>${e.detalhe ? `<br>${esc(e.detalhe)}` : ''}</div></div>`).join('');
    return `<h4>${esc(b.titulo)}</h4>${body}`;
  };
  const head = `<div class="cvhead">${d.foto ? `<img class="foto" src="${d.foto}" alt="Foto">` : ''}<div><div class="nm">${esc(d.nome || 'Seu nome')}</div><div class="sub">${d.contato.map(esc).join(' · ')}</div></div>${d.qrURL ? `<img class="qr" src="${qr(d.qrURL).createDataURL(4, 1)}" alt="QR code para o Lattes">` : ''}</div>`;
  const seal = d.selo.length ? `<div class="seal">${d.selo.map(s => `<span>${esc(s)}</span>`).join('')}</div>` : '';
  if (d.modelo !== 'info') return head + d.blocos.map(block).join('') + seal;
  return head + `<div class="infocols"><div class="side">${d.blocos.filter(b => SIDE_BLOCKS.includes(b.id)).map(block).join('')}</div><div>${d.blocos.filter(b => !SIDE_BLOCKS.includes(b.id)).map(block).join('')}</div></div>` + seal;
}

const safe = (s: unknown) => String(s ?? '').replace(/[“”„]/g, '"').replace(/[‘’‚]/g, "'").replace(/[–—]/g, '-').replace(/…/g, '...').replace(/[^\x0A\x20-\x7E\xA0-\xFF]/g, '');

export function cvPDF(d: CVDoc): Blob {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const M = 18, W = 210, BOTTOM = 280;
  let y = M, x = M, w = W - 2 * M;
  const newPage = () => { const next = doc.getCurrentPageInfo().pageNumber + 1; if (next > doc.getNumberOfPages()) doc.addPage(); else doc.setPage(next); y = M; };
  const text = (t: string, size = 10, style = 'normal', color: [number, number, number] = [27, 27, 27], indent = 0, gap = 1) => {
    doc.setFont('helvetica', style); doc.setFontSize(size); doc.setTextColor(...color);
    for (const line of doc.splitTextToSize(safe(t), w - indent) as string[]) {
      if (y + size * 0.45 > BOTTOM) newPage();
      doc.text(line, x + indent, y + size * 0.32); y += size * 0.45;
    }
    y += gap;
  };
  // cabeçalho
  let left = M, right = W - M;
  if (d.foto) { doc.addImage(d.foto, 'JPEG', M, M, 26, 32); left += 31; }
  if (d.qrURL) {
    const q = qr(d.qrURL), n = q.getModuleCount(), s = 24 / n; right -= 28;
    doc.setFillColor(0, 0, 0);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) doc.rect(W - M - 24 + c * s, M + r * s, s, s, 'F');
    doc.link(W - M - 24, M, 24, 24, { url: d.qrURL });
  }
  x = left; w = right - left; y = M + 2;
  text(d.nome, 19, 'bold', [15, 35, 61], 0, 2);
  text(d.contato.join(' · '), 9, 'normal', [85, 85, 85]);
  y = Math.max(y, d.foto ? M + 36 : d.qrURL ? M + 28 : y + 2);
  x = M; w = W - 2 * M;

  const block = (b: Block) => {
    if (y > BOTTOM - 20) newPage();
    y += 3; text(b.titulo.toUpperCase(), 10, 'bold', BLUE, 0, 0.5);
    doc.setDrawColor(...BLUE); doc.setLineWidth(0.3); doc.line(x, y, x + w, y); y += 2.5;
    if (b.texto) text(b.texto);
    else if (b.barras) {
      const max = Math.max(1, ...b.barras.map(v => v[1]));
      for (const [ano, n] of b.barras) {
        if (y > BOTTOM - 6) newPage();
        doc.setFontSize(9); doc.setTextColor(27, 27, 27); doc.text(ano, x, y + 3); doc.setFillColor(63, 123, 224);
        doc.rect(x + 12, y + 0.5, (w - 22) * n / max, 3, 'F'); doc.text(String(n), x + w - 6, y + 3); y += 5;
      }
    } else if (b.id === 'competencias') b.entradas!.forEach(e => text('• ' + e.titulo));
    else for (const e of b.entradas!) {
      const col = d.modelo === 'info' ? 0 : 24;
      if (y > BOTTOM - 12) newPage();
      if (e.quando && col) { doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(100, 100, 100); doc.text(safe(e.quando), x, y + 3.2); }
      text(e.quando && !col ? `${e.titulo} (${e.quando})` : e.titulo, 10, 'bold', [27, 27, 27], col, 0.2);
      if (e.detalhe) text(e.detalhe, 9, 'normal', [70, 70, 70], col, 0.2);
      y += 1;
    }
  };
  if (d.modelo === 'info') {
    const top = y; x = M; w = 50;
    d.blocos.filter(b => SIDE_BLOCKS.includes(b.id)).forEach(block);
    doc.setPage(1); y = top; x = M + 58; w = W - 2 * M - 58;
    d.blocos.filter(b => !SIDE_BLOCKS.includes(b.id)).forEach(block);
  } else d.blocos.forEach(block);

  if (d.selo.length) {
    const n = doc.getNumberOfPages();
    for (let p = 1; p <= n; p++) { doc.setPage(p); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(120, 120, 120); doc.text(safe(d.selo.join('  ·  ')), M, 290); }
  }
  return doc.output('blob');
}

const xe = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!)).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '');
const b64 = (dataURL: string) => dataURL.slice(dataURL.indexOf(',') + 1);

export async function cvDOCX(d: CVDoc): Promise<Blob> {
  const media: { id: string; file: string; data: string }[] = [];
  const image = (dataURL: string, ext: string, cx: number, cy: number) => {
    const n = media.length + 1, id = 'rIdImg' + n, EMU = 36000;
    media.push({ id, file: `media/img${n}.${ext}`, data: b64(dataURL) });
    return `<w:r><w:drawing><wp:inline><wp:extent cx="${cx * EMU}" cy="${cy * EMU}"/><wp:docPr id="${n}" name="img${n}"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${n}" name="img${n}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx * EMU}" cy="${cy * EMU}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  };
  const run = (t: string, { b = false, color = '', size = 0 } = {}) => `<w:r><w:rPr>${b ? '<w:b/>' : ''}${color ? `<w:color w:val="${color}"/>` : ''}${size ? `<w:sz w:val="${size}"/>` : ''}</w:rPr><w:t xml:space="preserve">${xe(t)}</w:t></w:r>`;
  const p = (inner: string, pPr = '') => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${inner}</w:p>`;
  let body = '';
  if (d.foto) body += p(image(d.foto, 'jpeg', 26, 32));
  body += p(run(d.nome, { b: true, size: 38, color: '0F233D' }));
  body += p(run(d.contato.join(' · '), { size: 18, color: '555555' }));
  if (d.qrURL) body += p(image(qr(d.qrURL).createDataURL(6, 2), 'gif', 24, 24));
  for (const b of d.blocos) {
    body += p(run(b.titulo.toUpperCase(), { b: true, color: '1957B8' }), '<w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="8" w:color="1957B8"/></w:pBdr><w:spacing w:before="240"/>');
    if (b.texto) body += p(run(b.texto));
    else if (b.barras) { const max = Math.max(1, ...b.barras.map(x => x[1])); body += b.barras.map(([y, n]) => p(run(y + '  ') + run('█'.repeat(Math.max(1, Math.round(n / max * 30))), { color: '3F7BE0' }) + run('  ' + n))).join(''); }
    else for (const e of b.entradas!) {
      body += p(run((e.quando ? e.quando + '   ' : '') + (b.id === 'competencias' ? '• ' : ''), { color: '666666' }) + run(e.titulo, { b: b.id !== 'competencias' }), '<w:spacing w:after="0"/>');
      if (e.detalhe) body += p(run(e.detalhe, { color: '464646', size: 18 }));
    }
  }
  if (d.selo.length) body += p(run(d.selo.join('  ·  '), { size: 16, color: '777777' }), '<w:spacing w:before="360"/>');
  const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';
  const zip = new JSZip(), XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  zip.file('[Content_Types].xml', `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Default Extension="gif" ContentType="image/gif"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`);
  zip.file('_rels/.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file('word/_rels/document.xml.rels', `${XML}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${media.map(m => `<Relationship Id="${m.id}" Type="${REL}image" Target="${m.file}"/>`).join('')}</Relationships>`);
  media.forEach(m => zip.file('word/' + m.file, m.data, { base64: true }));
  zip.file('word/document.xml', `${XML}<w:document ${NS}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1021" w:right="1021" w:bottom="1021" w:left="1021" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}
