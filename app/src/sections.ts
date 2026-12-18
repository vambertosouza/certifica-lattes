/** Seções novas da 3.0: navegação, Início, Diagnóstico, Gerar currículo, Apoio e avaliação. */
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  buildCV, canSeal, CHECKS, emptyCurriculo, lattesURL, MODELS, ORDERS, runChecks, score, SEC_LABEL, TITLES,
  type BlockId, type CheckId, type Curriculo, type Finding, type Item, type ModelId, type Sec,
} from '@cl/shared';
import { $, esc, store, toast } from './state';
import { openLattes } from './io/lattes';
import { saveBlob } from './export/download';
import { cvDOCX, cvHTML, cvPDF, type CVDoc } from './export/cv';
import { CONTADORES, CONTATO_URL, PATROCINADORES, PIX } from './config';

export const TABS = ['inicio', 'certificados', 'diagnostico', 'curriculo', 'apoio', 'eventos'] as const;
type Tab = typeof TABS[number];
const CV_KEY = 'cr3_curriculo';
const stamp = () => new Date().toISOString().slice(0, 10);

/* ---------------- estado ---------------- */
const saved = store<{ cv: Curriculo; conferido: boolean; editado: boolean }>(CV_KEY);
let cv: Curriculo | null = saved?.cv?.itens ? saved.cv : null;
let conferido = !!saved?.conferido, editado = !!saved?.editado;
let findings: Finding[] | null = null, filtro: CheckId | 'todos' = 'todos', lendo = false, erroLeitura = '';
let foto = '';
const opts = {
  modelo: 'acad' as ModelId, periodo: 0, ordem: [...ORDERS.acad], ocultas: [] as BlockId[],
  contato: true, resumo: true, competencias: '', idioma: 'pt' as 'pt' | 'en', qr: true, marca: true,
};
const persist = () => store(CV_KEY, cv ? { cv, conferido, editado } : null);

/* ---------------- navegação ---------------- */
export function showTab(id: string) {
  const t: Tab = (TABS as readonly string[]).includes(id) ? id as Tab : 'inicio';
  TABS.forEach(x => { $('#t-' + x).hidden = x !== t; });
  document.querySelectorAll<HTMLElement>('nav.tabs button').forEach(b => b.dataset.tab === t ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  if (t === 'diagnostico') renderDiag();
  if (t === 'curriculo') renderCVPage();
  history.replaceState(null, '', '#' + t); window.scrollTo({ top: 0 });
}

/* ---------------- Início e Apoio ---------------- */
function renderHome() {
  const c = CONTADORES as import('./config').Contadores | null, el = $('#counter');
  el.hidden = !c;
  $('.hero').classList.toggle('single', !c);
  if (c) el.innerHTML = `<div class="num">${c.certificados.toLocaleString('pt-BR')}</div><div>certificados lidos desde ${esc(c.desde)}</div><p>${c.curriculos.toLocaleString('pt-BR')} currículos analisados · ★ ${c.mediaAvaliacoes.toLocaleString('pt-BR')} em ${c.avaliacoes} avaliações</p>`;
}

function renderApoio() {
  const pix = PIX as import('./config').Pix | null;
  const slots = (nivel: 'institucional' | 'apoiador', n: number, vazio: string) => {
    const l = PATROCINADORES.filter(p => p.nivel === nivel).map(p => `<a class="slot" href="${esc(p.url)}" target="_blank" rel="noopener"><img src="${esc(p.logo)}" alt="${esc(p.nome)}"></a>`);
    while (l.length < n) l.push(`<div class="slot">${vazio}</div>`);
    return `<div class="slots">${l.join('')}</div>`;
  };
  $('#apoioCards').innerHTML = `
    <div class="grid3">
      <div class="panel stack"><h3>Créditos</h3><p class="small muted">A leitura com IA é paga com créditos, com 3 leituras grátis para testar. A leitura no aparelho, o diagnóstico e o currículo não usam créditos.</p></div>
      <div class="panel stack"><h3>Apoie o projeto</h3><p class="small muted">Pix voluntário, com valor livre e sem contrapartida.</p>
        ${pix ? `<div data-copyrow class="row"><input type="text" readonly value="${esc(pix.chave)}" aria-label="Chave Pix"><button class="btn sm" data-act="copy">Copiar chave</button></div><p class="small">Titular: ${esc(pix.titular)}${pix.valorSugerido ? ` · Sugestão: ${esc(pix.valorSugerido)}` : ''}</p><p class="small muted">${esc(pix.avisoFiscal)}</p>`
        : '<div class="notice"><p class="small">Pix <b>em definição</b>. Nenhuma chave está publicada.</p></div>'}</div>
      <div class="panel stack"><h3>Patrocine</h3><p class="small muted">Fale sobre apoio institucional ou patrocínio.</p><div><a class="btn primary" href="${CONTATO_URL}" target="_blank" rel="noopener">Falar com o desenvolvedor</a></div></div>
    </div>
    <div class="grid2" style="align-items:start">
      <div class="stack">
        <div class="tier"><div class="row between"><h3>Apoio institucional</h3><span class="chip info">até 3</span></div><p class="small muted">Universidades, programas de pós, fundações de amparo, associações científicas.</p>${slots('institucional', 3, 'Espaço para logo')}</div>
        <div class="tier"><div class="row between"><h3>Apoiadores</h3><span class="chip neutral">até 6</span></div><p class="small muted">Empresas e iniciativas ligadas a educação, pesquisa e carreira.</p>${slots('apoiador', 6, 'Logo')}</div>
      </div>
      <div class="panel stack"><h3>Compromissos com quem usa</h3><ul class="small principles" style="margin:0;padding-left:18px">
        <li><b>Sem anúncio dentro do uso.</b> As marcas ficam só nesta aba e no rodapé.</li>
        <li><b>Sem rastreamento.</b> Nenhum código de anunciante, nenhum cookie de terceiros.</li>
        <li><b>Apoio não muda resultado.</b> Patrocinador não interfere em enquadramento, diagnóstico ou currículo.</li></ul></div>
    </div>`;
  $('#footSponsors').innerHTML = PATROCINADORES.map(p => `<a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.nome)}</a>`).join(' · ');
}

function setMode(m: 'pdf' | 'xml') {
  document.querySelectorAll<HTMLElement>('.seg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
  $('#modeHelp').innerHTML = m === 'pdf'
    ? '<div class="notice small"><b>PDF: o caminho fácil.</b> No Lattes, abra o seu currículo e use <b>Imprimir currículo → Salvar como PDF</b>. A leitura é aproximada: campos que o PDF não mostra aparecem como "conferir".</div>'
    : '<div class="notice small"><b>XML: o completo (recomendado).</b> No Lattes, com o seu login, escolha <b>Exportar → XML</b>. Envie o arquivo .zip ou .xml. Cada campo vem separado, com identificadores e vínculos.</div>';
  $('#dropLabel').textContent = m === 'pdf' ? 'Arraste o PDF do seu Lattes' : 'Arraste o XML (ou o ZIP) do seu Lattes';
}

/* ---------------- Diagnóstico ---------------- */
async function loadLattes(file: File) {
  lendo = true; erroLeitura = ''; renderDiag(); renderCVPage();
  try {
    cv = await openLattes(file); conferido = false; editado = false; findings = runChecks(cv); filtro = 'todos'; persist();
    toast('Lattes lido no seu aparelho.');
  } catch (e) { erroLeitura = (e as Error)?.message || String(e); }
  lendo = false; renderDiag(); renderCVPage();
}

function renderDiag() {
  const el = $('#diagOut');
  $('#diagStatus').innerHTML = lendo ? '<p class="small">Lendo o arquivo…</p>' : erroLeitura ? `<p class="small erro">${esc(erroLeitura)}</p>` : '';
  if (!cv || cv.fonte === 'manual') { el.innerHTML = ''; return; }
  findings ||= runChecks(cv);
  const all = findings, n = (s: string) => all.filter(f => f.sev === s).length;
  const tipos = [...new Set(all.map(f => f.check))];
  const list = all.filter(f => filtro === 'todos' || f.check === filtro);
  const SEV = { crit: 'Corrigir', warn: 'Revisar', info: 'Conferir' };
  el.innerHTML = `
    <div class="row between"><div><h2>Resultado${cv.nome ? ': ' + esc(cv.nome) : ''}</h2>
      <p class="small muted">Lattes em ${cv.fonte.toUpperCase()}${cv.atualizado ? ` · atualizado em ${esc(cv.atualizado.split('-').reverse().join('/'))}` : ''}${cv.fonte === 'pdf' ? ' · a leitura de PDF é aproximada; o XML é o caminho completo' : ''}</p></div>
      <div class="row"><button class="btn sm" data-act="diag-report">Baixar relatório</button><button class="btn sm primary" data-act="tab" data-tab="curriculo">Usar estes dados no currículo</button></div></div>
    <div class="kpis"><div class="kpi"><b>${score(all)}</b><span>nota de 0 a 100</span></div><div class="kpi"><b>${cv.itens.length}</b><span>itens analisados</span></div><div class="kpi crit"><b>${n('crit')}</b><span>para corrigir</span></div><div class="kpi warn"><b>${n('warn')}</b><span>para revisar</span></div><div class="kpi"><b>${n('info')}</b><span>para conferir</span></div></div>
    <p class="small muted">A nota começa em 100 e perde 6 pontos por item a corrigir, 3 por item a revisar e 1 por item a conferir. É um indicador desta ferramenta, não do CNPq.</p>
    <div class="row filters"><button data-act="diag-filter" data-f="todos" aria-pressed="${filtro === 'todos'}">Todos (${all.length})</button>${tipos.map(t => `<button data-act="diag-filter" data-f="${t}" aria-pressed="${filtro === t}">${CHECKS[t]}</button>`).join('')}</div>
    ${list.map(f => `<article class="finding ${f.sev}"><div class="row between"><span class="chip ${f.sev === 'crit' ? 'erro' : f.sev === 'warn' ? 'conferir' : 'interpretacao'}">${SEV[f.sev]} · ${CHECKS[f.check]}</span><span class="path mono">${esc(f.caminho)}</span></div>
      <p><b>${esc(f.evidencia)}</b></p><p class="small muted">${esc(f.explica)}</p><p class="small"><b>Como resolver:</b> ${esc(f.correcao)}</p></article>`).join('') || '<p class="notice">Nenhum apontamento nas 16 conferências.</p>'}`;
}

function diagReport() {
  if (!cv || !findings) return;
  const doc: any = new jsPDF({ unit: 'mm', format: 'a4' });
  const s = (t: string) => t.replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/›/g, '>').replace(/[^\x0A\x20-\x7E\xA0-\xFF]/g, '');
  doc.setFontSize(15); doc.text('CertificaR Acadêmico - Diagnóstico do Lattes', 14, 18);
  doc.setFontSize(10); doc.text(s(`${cv.nome} · Nota ${score(findings)}/100 · ${cv.itens.length} itens · ${new Date().toLocaleDateString('pt-BR')}`), 14, 25);
  doc.setFontSize(8); doc.text('Ferramenta independente, não oficial do CNPq. Confira cada apontamento no seu Lattes.', 14, 30);
  autoTable(doc, { startY: 34, styles: { fontSize: 8, overflow: 'linebreak' }, head: [['Conferência', 'Evidência', 'Como resolver', 'Onde']], body: findings.map(f => [CHECKS[f.check], s(f.evidencia), s(f.correcao), s(f.caminho)]), columnStyles: { 0: { cellWidth: 28 }, 1: { cellWidth: 68 }, 2: { cellWidth: 50 } } });
  saveBlob(`diagnostico-lattes-${stamp()}.pdf`, doc.output('blob'));
}

/* ---------------- Currículo ---------------- */
/** Seções do preenchimento manual: uma linha por item, "ano | título | instituição". */
const MANUAL: Sec[] = ['formacao', 'atuacao', 'artigo', 'projeto', 'complementar', 'premio', 'idioma'];
const manualText = (sec: Sec) => cv?.itens.filter(i => i.sec === sec).map(i => sec === 'idioma' ? [i.titulo, i.nivel].filter(Boolean).join(' | ')
  : [i.anoInicio ? `${i.anoInicio}${i.anoFim ? '-' + i.anoFim : i.situacao ? '-atual' : ''}` : i.ano ?? i.anoFim ?? '', i.titulo, i.instituicao || ''].join(' | ')).join('\n') || '';
function parseManual(sec: Sec, text: string): Item[] {
  return text.split('\n').filter(l => l.trim()).map(l => {
    const p = l.split('|').map(s => s.trim());
    if (sec === 'idioma') return { sec, titulo: p[0], nivel: p[1] || undefined };
    if (p.length === 1) return { sec, titulo: p[0] };
    const y = p[0].match(/^(\d{4})(?:\s*[-–]\s*(\d{4}|atual))?$/i);
    const it: Item = { sec, titulo: p[1] || '', instituicao: p[2] || undefined };
    if (y?.[2]) { it.anoInicio = +y[1]; if (/\d/.test(y[2])) it.anoFim = +y[2]; else it.situacao = 'Em andamento'; }
    else if (y) { if (sec === 'formacao' || sec === 'complementar') it.anoFim = +y[1]; else it.ano = +y[1]; }
    return it;
  });
}

function cvDoc(): CVDoc {
  const c = cv || emptyCurriculo();
  const url = lattesURL(c), idioma = opts.modelo === 'ingles' ? 'en' : opts.idioma, en = idioma === 'en';
  const blocos = buildCV(c, { ...opts, idioma });
  const selo: string[] = [];
  if (canSeal(cv, { conferido, editado })) selo.push(en ? 'Checked against the Lattes CV' : 'Conferido com o Lattes');
  if (opts.marca) selo.push(en ? 'Created with CertificaR Acadêmico' : 'Criado com CertificaR Acadêmico');
  return {
    modelo: opts.modelo, nome: c.nome,
    contato: opts.contato ? [c.contato.cidade, c.contato.email, c.contato.telefone, url.replace('http://', '')].filter((x): x is string => !!x) : [],
    blocos, foto: foto || undefined, qrURL: opts.qr && url ? url : undefined, selo,
  };
}

const paint = () => { $('#paper').innerHTML = cvHTML(cvDoc()); $('#sealState').textContent = sealText(); };
function sealText() {
  if (canSeal(cv, { conferido, editado })) return 'Selo "Conferido com o Lattes" incluído.';
  if (!cv || cv.fonte === 'manual') return 'Sem selo: ele só vale para dados importados do Lattes.';
  if (editado) return 'Sem selo: há dados alterados à mão. Importe o Lattes de novo para recuperá-lo.';
  return 'Sem selo: marque que você conferiu os dados com o seu Lattes.';
}

function renderCVPage() {
  const imported = !!cv && cv.fonte !== 'manual';
  const models = (g: string) => (Object.keys(MODELS) as ModelId[]).filter(k => MODELS[k].grupo === g).map(k => `<button data-act="cv-model" data-k="${k}" aria-pressed="${k === opts.modelo}"><b>${MODELS[k].nome}</b><span>${MODELS[k].desc}</span></button>`).join('');
  const field = (k: string, l: string, v = '') => `<label class="small">${l}<input type="text" data-cv="${k}" value="${esc(v)}"></label>`;
  const check = (k: string, l: string, on: boolean) => `<label class="ck"><input type="checkbox" data-opt="${k}" ${on ? 'checked' : ''}> ${l}</label>`;
  $('#cvOpts').innerHTML = `
    <p class="eyebrow">Acadêmico</p><div class="typegrid">${models('Acadêmico')}</div>
    <p class="eyebrow">Profissional</p><div class="typegrid">${models('Profissional')}</div>
    <p class="eyebrow">Opções</p>
    <label class="small">Período<select data-opt="periodo">${[[0, 'Tudo'], [5, 'Últimos 5 anos'], [10, 'Últimos 10 anos']].map(([v, l]) => `<option value="${v}" ${opts.periodo === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="small">Idioma dos títulos<select data-opt="idioma"><option value="pt" ${opts.idioma === 'pt' ? 'selected' : ''}>Português</option><option value="en" ${opts.idioma === 'en' ? 'selected' : ''}>Inglês</option></select></label>
    <p class="small muted">Os textos do seu currículo não são traduzidos: só os títulos das seções.</p>
    ${check('contato', 'Contato', opts.contato)}${check('resumo', 'Resumo', opts.resumo)}${check('qr', 'QR code para o Lattes', opts.qr)}
    <label class="small">Foto (opcional)<input type="file" id="fotoInput" accept="image/jpeg,image/png,image/webp"></label>${foto ? '<button class="btn sm ghost" data-act="cv-nofoto">Remover foto</button>' : ''}
    <label class="small">Competências (uma por linha; vazio usa as áreas de atuação)<textarea data-opt="competencias" rows="3">${esc(opts.competencias)}</textarea></label>
    <p class="small"><b>Seções e ordem</b></p>
    <ul class="order">${opts.ordem.map((b, i) => `<li><label class="ck"><input type="checkbox" data-block="${b}" ${opts.ocultas.includes(b) ? '' : 'checked'}> ${TITLES.pt[b]}</label><span><button class="btn sm" data-act="cv-move" data-i="${i}" data-d="-1" aria-label="Subir ${TITLES.pt[b]}">↑</button><button class="btn sm" data-act="cv-move" data-i="${i}" data-d="1" aria-label="Descer ${TITLES.pt[b]}">↓</button></span></li>`).join('')}</ul>
    ${check('marca', 'Rodapé "Criado com CertificaR Acadêmico"', opts.marca)}
    <div class="row"><button class="btn primary" data-act="cv-export" data-fmt="docx">Baixar DOCX</button><button class="btn" data-act="cv-export" data-fmt="pdf">Baixar PDF</button></div>
    <p class="eyebrow">Fonte dos dados</p>
    <p class="small">${imported ? `Lattes em ${cv!.fonte.toUpperCase()}${cv!.nome ? ' de ' + esc(cv!.nome) : ''}.` : cv ? 'Preenchimento manual.' : 'Envie o Lattes ou preencha abaixo.'}</p>
    <div class="row"><button class="btn sm" data-act="pick-lattes">${imported ? 'Trocar arquivo' : 'Enviar Lattes (XML ou PDF)'}</button>${cv ? '<button class="btn sm ghost" data-act="cv-clear">Limpar dados</button>' : ''}</div>
    ${lendo ? '<p class="small">Lendo o arquivo…</p>' : erroLeitura ? `<p class="small erro">${esc(erroLeitura)}</p>` : ''}
    ${imported ? `<label class="ck"><input type="checkbox" data-opt="conferido" ${conferido ? 'checked' : ''}> Conferi estes dados com o meu Lattes</label>` : ''}
    <p class="small muted" id="sealState"></p>
    <details ${cv && !imported ? 'open' : ''}><summary>Dados do currículo</summary><div class="stack">
      ${field('nome', 'Nome', cv?.nome)}${field('cidade', 'Cidade', cv?.contato.cidade)}${field('email', 'E-mail', cv?.contato.email)}${field('telefone', 'Telefone', cv?.contato.telefone)}
      <label class="small">Resumo<textarea data-cv="resumo" rows="4">${esc(cv?.resumo || '')}</textarea></label>
      ${imported ? '' : MANUAL.map(s => `<label class="small">${SEC_LABEL[s]}<textarea data-cvsec="${s}" rows="2" placeholder="${s === 'idioma' ? 'idioma | nível' : 'ano | título | instituição'}">${esc(manualText(s))}</textarea></label>`).join('')}
    </div></details>`;
  paint();
}

async function exportCV(fmt: string) {
  const d = cvDoc();
  if (!d.nome.trim() && !d.blocos.length) return toast('Envie o Lattes ou preencha os dados antes de baixar.');
  try { saveBlob(`curriculo-${opts.modelo}-${stamp()}.${fmt}`, fmt === 'pdf' ? cvPDF(d) : await cvDOCX(d)); toast('Currículo baixado.'); }
  catch (e) { console.error(e); toast('Não foi possível gerar o arquivo: ' + ((e as Error)?.message || e)); }
}

function photo(file: File) {
  const u = URL.createObjectURL(file), img = new Image();
  img.onload = () => {
    const c = document.createElement('canvas'); c.width = 390; c.height = 480;
    const s = Math.max(c.width / img.width, c.height / img.height);
    c.getContext('2d')!.drawImage(img, (c.width - img.width * s) / 2, (c.height - img.height * s) / 2, img.width * s, img.height * s);
    foto = c.toDataURL('image/jpeg', 0.88); URL.revokeObjectURL(u); renderCVPage();
  };
  img.onerror = () => { URL.revokeObjectURL(u); toast('Não foi possível abrir a imagem.'); };
  img.src = u;
}

/* ---------------- avaliação e compartilhamento ---------------- */
let asked = false, nota = 0, lastGuide: File | null = null;
export function afterGuide(name: string, blob: Blob) {
  lastGuide = new File([blob], name, { type: blob.type });
  renderShare();
  if (!asked && !store('cr3_avaliacao')) { asked = true; setTimeout(() => { $('#rateModal').hidden = false; dispatchEvent(new Event('cl:rateopen')); }, 700); }
}
export function renderShare() {
  const el = document.getElementById('share'); if (!el || !lastGuide) return;
  const text = `Atualizei meu Currículo Lattes com o CertificaR Acadêmico: ele lê os certificados, sugere a seção e monta o passo a passo do cadastro.\n\n${location.origin}`;
  queueMicrotask(() => dispatchEvent(new Event('cl:share')));
  el.innerHTML = `<div class="panel stack"><h3>Guia baixado</h3><div class="row">
    <button class="btn" data-act="share-mail">Enviar o guia por e-mail</button>
    <a class="btn primary" target="_blank" rel="noopener" href="https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(text)}">Publicar no LinkedIn</a></div>
    <p class="small muted">O LinkedIn abre com o texto pronto e nada é publicado sozinho. O guia não vai junto.</p></div><div id="convite"></div>`;
}
async function mail() {
  if (!lastGuide) return;
  if (navigator.canShare?.({ files: [lastGuide] })) { try { await navigator.share({ files: [lastGuide], title: 'Guia de cadastro no Lattes' }); } catch { /* cancelado */ } return; }
  location.href = `mailto:?subject=${encodeURIComponent('Guia de cadastro no Lattes')}&body=${encodeURIComponent(`Anexe o arquivo ${lastGuide.name}, que está na sua pasta de downloads.`)}`;
}

/* ---------------- apagar tudo ---------------- */
async function wipe() {
  try { localStorage.clear(); sessionStorage.clear(); } catch { /* indisponível */ }
  try { for (const db of await indexedDB.databases?.() || []) if (db.name) indexedDB.deleteDatabase(db.name); } catch { /* sem suporte */ }
  try { await caches.delete('ocr'); } catch { /* sem cache */ }
  cv = null; history.replaceState(null, '', location.pathname); location.reload();
}

/* ---------------- eventos ---------------- */
export function initSections() {
  document.addEventListener('click', e => {
    const b = (e.target as Element).closest<HTMLElement>('[data-act]'); if (!b) return;
    switch (b.dataset.act) {
      case 'tab': showTab(b.dataset.tab!); break;
      case 'mode': setMode(b.dataset.mode as 'pdf' | 'xml'); break;
      case 'pick-lattes': $('#lattesInput').click(); break;
      case 'diag-filter': filtro = b.dataset.f as CheckId; renderDiag(); break;
      case 'diag-report': diagReport(); break;
      case 'cv-model': opts.modelo = b.dataset.k as ModelId; opts.ordem = [...ORDERS[opts.modelo]]; opts.ocultas = []; renderCVPage(); break;
      case 'cv-move': { const i = +b.dataset.i!, j = i + +b.dataset.d!; if (opts.ordem[j]) [opts.ordem[i], opts.ordem[j]] = [opts.ordem[j], opts.ordem[i]]; renderCVPage(); break; }
      case 'cv-nofoto': foto = ''; renderCVPage(); break;
      case 'cv-clear': cv = null; findings = null; conferido = editado = false; persist(); renderCVPage(); break;
      case 'cv-export': exportCV(b.dataset.fmt!); break;
      case 'fav': $('#favPop').hidden = !$('#favPop').hidden; break;
      case 'star': nota = +b.dataset.n!; document.querySelectorAll<HTMLElement>('#stars button').forEach(s => { const n = +s.dataset.n!; s.classList.toggle('on', n <= nota); s.setAttribute('aria-checked', String(n === nota)); }); $<HTMLButtonElement>('#rateSend').disabled = false; break;
      case 'rate-skip': $('#rateModal').hidden = true; break;
      case 'rate-send': store('cr3_avaliacao', { nota, comentario: $<HTMLTextAreaElement>('#rateComment').value, em: stamp() }); $('#rateModal').hidden = true; toast('Obrigado pela avaliação!'); dispatchEvent(new CustomEvent('cl:rated', { detail: nota })); break;
      case 'share-mail': mail(); break;
      case 'ask-wipe': $('#wipeBox').innerHTML = 'Apagar tudo o que está salvo neste navegador? <button class="btn sm danger" data-act="wipe">Apagar</button> <button class="btn sm" data-act="cancel-wipe">Cancelar</button>'; break;
      case 'cancel-wipe': $('#wipeBox').innerHTML = ''; break;
      case 'wipe': wipe(); break;
    }
  });
  document.addEventListener('input', e => {
    const t = e.target as HTMLInputElement;
    if (t.dataset?.cv || t.dataset?.cvsec) {
      cv ||= emptyCurriculo('manual');
      if (t.dataset.cvsec) { const s = t.dataset.cvsec as Sec; cv.itens = [...cv.itens.filter(i => i.sec !== s), ...parseManual(s, t.value)]; }
      else if (t.dataset.cv === 'nome' || t.dataset.cv === 'resumo') cv[t.dataset.cv] = t.value;
      else (cv.contato as Record<string, string>)[t.dataset.cv!] = t.value;
      editado = true; persist(); paint();
    } else if (t.dataset?.opt === 'competencias') {
      opts.competencias = t.value; if (cv && cv.fonte !== 'manual') { editado = true; persist(); } paint();
    }
  });
  document.addEventListener('change', e => {
    const t = e.target as HTMLInputElement;
    if (t.id === 'lattesInput' && t.files?.[0]) { loadLattes(t.files[0]); t.value = ''; }
    else if (t.id === 'fotoInput' && t.files?.[0]) photo(t.files[0]);
    else if (t.dataset.block) { const b = t.dataset.block as BlockId; opts.ocultas = t.checked ? opts.ocultas.filter(x => x !== b) : [...opts.ocultas, b]; paint(); }
    else if (t.dataset.opt && t.dataset.opt !== 'competencias') {
      const k = t.dataset.opt;
      if (k === 'conferido') { conferido = t.checked; persist(); }
      else if (k === 'periodo') opts.periodo = +t.value;
      else if (k === 'idioma') opts.idioma = t.value as 'pt' | 'en';
      else (opts as any)[k] = t.checked;
      paint();
    }
  });
  document.addEventListener('dragover', e => { if ((e.target as Element).closest?.('#lattesDrop')) e.preventDefault(); });
  document.addEventListener('drop', e => { if ((e.target as Element).closest?.('#lattesDrop')) { e.preventDefault(); const f = e.dataTransfer?.files[0]; if (f) loadLattes(f); } });
  $('#favKeys').textContent = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘ + D' : 'Ctrl + D';
  renderHome(); renderApoio(); setMode('xml'); showTab(location.hash.slice(1));
}
