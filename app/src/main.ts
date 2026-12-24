/** CertificaR Acadêmico 3.0 — inicialização, ações e eventos. */
import '@fontsource/figtree/400.css';
import '@fontsource/figtree/600.css';
import '@fontsource/figtree/700.css';
import '@fontsource/bricolage-grotesque/600.css';
import '@fontsource/bricolage-grotesque/700.css';
import '@fontsource/bricolage-grotesque/800.css';
import '@fontsource/source-serif-4/400.css';
import '@fontsource/source-serif-4/600.css';
import '@fontsource/ibm-plex-mono/400.css';
import './styles.css';
import { registerSW } from 'virtual:pwa-register';
import {
  applyAI, readLocal, guideModel, toCSV, toJSON, DEMOS, demoAnalysis, suggestComplementar, rulesetLabel, slug, ST_LABEL, fieldState, pendencias,
} from '@cl/shared';
import {
  S, $, APP_VERSION, docById, activeDoc, newDoc, toast, isReady, recalc, saveRules, resetRules, uid, type AppDoc,
} from './state';
import { classify, prepareDoc, rotatePages, releaseDoc, canvasBlob } from './io/files';
import { needsOCR, runOCR } from './io/ocr';
import { checkHealth, lerDocumento, ApiError, pedirCodigo, entrar, sair } from './io/api';
import { getTurnstileToken } from './io/turnstile';
import { buildPDF } from './export/pdf';
import { buildDOCX } from './export/docx';
import { saveBlob } from './export/download';
import { render, go, alertsHTML, pendHTML, exportable } from './views';
import { initSections, afterGuide, renderShare } from './sections';
import { initEventos, iniciarEventos } from './eventos';

/* ---------------- Arquivos ---------------- */
async function addFiles(list: FileList | File[]) {
  for (const f of [...list]) {
    const kind = classify(f);
    if (!kind) { toast(`${f.name}: formato não aceito. Envie PDF, JPG ou PNG.`); continue; }
    const doc = newDoc(f, kind); doc.tempos = { enviadoEm: new Date().toISOString() }; S.docs.push(doc); if (!S.activeId) S.activeId = doc.id; render();
    try { await prepareDoc(doc); doc.status = 'pronto'; }
    catch (e) { doc.status = 'erro'; doc.error = 'Não foi possível abrir o arquivo: ' + ((e as Error)?.message || e); }
    render();
  }
}

function deleteDoc(id: string) {
  const d = docById(id); if (!d) return;
  releaseDoc(d);
  S.docs = S.docs.filter(x => x.id !== id); if (S.activeId === id) S.activeId = S.docs[0]?.id || null;
  render(); toast('Arquivo e análise excluídos desta página.');
}

/* ---------------- Leitura ---------------- */
const BLOCKING = ['limite_global', 'nao_configurado'];

function setProgress(doc: AppDoc, msg: string) {
  doc.progress = msg; const el = document.getElementById('prog-' + doc.id); if (el) el.textContent = msg;
}

/** Leitura padrão: no aparelho, por regras. Nada é enviado. */
async function analyzeLocal(doc: AppDoc | null) {
  if (!doc || doc.status === 'analisando') return;
  doc.status = 'analisando'; doc.error = ''; doc.ctl = new AbortController(); setProgress(doc, 'Lendo no seu aparelho…'); render();
  try {
    if (needsOCR(doc)) await runOCR(doc, m => setProgress(doc, m), doc.ctl.signal);
    const r = readLocal(doc.pages.map(p => ({ n: p.n, texto: p.text })), doc.pages.some(p => p.ocr));
    applyAI(doc, r, S.rs.regras, { modelo: 'leitura local, no aparelho', versaoRegras: rulesetLabel(S.rs) });
    doc.status = 'analisado'; doc.demo = false;
    toast(`Leitura concluída no aparelho: ${doc.name}. Confira os campos.`);
  } catch (e) {
    const cancel = (e as Error).name === 'AbortError';
    doc.status = cancel ? 'pronto' : 'erro';
    doc.error = cancel ? 'Leitura interrompida.' : 'Não foi possível ler no aparelho: ' + ((e as Error)?.message || e);
  } finally { doc.ctl = null; doc.progress = ''; render(); }
}

/** Leitura com IA: opcional, só depois de a pessoa autorizar o envio deste arquivo. */
async function analyze(doc: AppDoc | null) {
  if (!doc || doc.status === 'analisando') return;
  // Se já havia leitura no aparelho (ou preenchimento manual), uma falha da IA não pode escondê-la.
  const antes = doc.status, jaLido = antes === 'analisado' || antes === 'manual';
  doc.status = 'analisando'; doc.error = ''; doc.ctl = new AbortController(); setProgress(doc, 'Preparando…'); render();
  try {
    if (needsOCR(doc)) {
      try { await runOCR(doc, m => setProgress(doc, m), doc.ctl.signal); }
      catch (e) { if ((e as Error).name === 'AbortError') throw new ApiError('cancelado', 'Leitura interrompida.'); /* sem OCR, a IA lê a imagem */ }
    }
    setProgress(doc, 'Enviando ao serviço de leitura…');
    const token = S.api.turnstile ? await getTurnstileToken('ler', doc.ctl.signal) : undefined;
    setProgress(doc, 'Aguardando a leitura…');
    const t0 = performance.now();
    const r = await lerDocumento(doc, doc.ctl.signal, token);
    applyAI(doc, r.resultado, S.rs.regras, { modelo: r.modelo, versaoRegras: r.versaoRegras, repassado: r.repassado, leituraMs: Math.round(performance.now() - t0) });
    doc.status = 'analisado'; doc.demo = false;
    toast(`Leitura concluída: ${doc.name}.${r.repassado ? ' Revisada por um modelo maior.' : ''} Confira os campos.`);
  } catch (e) {
    const err = e instanceof ApiError ? e : new ApiError('erro', 'Não foi possível ler o documento: ' + ((e as Error)?.message || e));
    doc.status = jaLido ? antes : err.codigo === 'cancelado' ? 'pronto' : 'erro';
    doc.error = jaLido ? '' : err.message;
    if (jaLido) toast(`${err.message} A leitura anterior foi mantida.`);
    if (BLOCKING.includes(err.codigo) || ['limite_pessoa', 'sem_creditos', 'teste_esgotado', 'licenca_bloqueada'].includes(err.codigo)) S.blocked = err.message;
    if (err.codigo === 'teste_esgotado') { S.acesso.testeRestantes = 0; S.acesso.aberto = true; }
    if (err.codigo === 'sem_creditos') S.acesso.restantes = 0;
    if (err.codigo === 'sessao') { await sair(); S.acesso.aberto = true; S.acesso.msg = err.message; }
  } finally { doc.ctl = null; doc.progress = ''; render(); }
}

async function analyzeAll() {
  for (const d of S.docs.filter(d => d.status === 'pronto' || (d.status === 'erro' && d.pages.length))) await analyzeLocal(d);
}

/** O serviço de IA só é consultado depois que a pessoa pede. */
async function askAI(id: string) {
  const d = docById(id); if (!d) return;
  if (!confirm(`Enviar as páginas e o texto de "${d.name}" para leitura com IA?\n\nO conteúdo sai do seu aparelho: passa pelo serviço do CertificaR e é repassado à Anthropic (EUA). ${S.acesso.venda ? 'A leitura usa 1 crédito (ou uma das leituras grátis).' : 'Há um limite diário.'}`)) return;
  if (S.api.estado === 'verificando' || S.api.estado === 'offline') await checkHealth();
  if (S.api.estado !== 'ativa' && S.api.estado !== 'simulada') { toast('A leitura com IA não está disponível agora. Use a leitura no aparelho.'); render(); return; }
  await analyze(d);
}

function manual(doc: AppDoc | null) {
  if (!doc) return;
  doc.status = 'manual'; doc.error = ''; doc.modelo = undefined; doc.versaoRegras = rulesetLabel(S.rs);
  doc.meta = { legibilidade: '', resumo: 'Dados preenchidos manualmente.', confianca_extracao: '' };
  doc.cls = { regra: null, justificativa: 'Escolha a seção manualmente.', confianca: '', parametros: {}, confirmar: [], alternativa: null, origem: 'usuario' };
  S.activeId = doc.id; go('conferir');
}

/* ---------------- Demonstração ---------------- */
async function demoImage(lines: string[], blur?: boolean) {
  const c = document.createElement('canvas'); c.width = 1100; c.height = 780; const x = c.getContext('2d')!;
  x.fillStyle = '#fffdf8'; x.fillRect(0, 0, 1100, 780); x.strokeStyle = '#1957b8'; x.lineWidth = 10; x.strokeRect(24, 24, 1052, 732); x.strokeStyle = '#0f7f54'; x.lineWidth = 2; x.strokeRect(44, 44, 1012, 692);
  if (blur) x.filter = 'blur(5px)';
  x.fillStyle = '#0f233d'; x.textAlign = 'center'; x.font = 'bold 46px Georgia, serif'; x.fillText(lines[0], 550, 150);
  x.font = '26px Georgia, serif'; lines.slice(1).forEach((l, i) => x.fillText(l, 550, 250 + i * 58));
  x.filter = 'none'; x.fillStyle = '#b3261e'; x.font = 'bold 22px sans-serif'; x.fillText('EXEMPLO FICTÍCIO · DEMONSTRAÇÃO', 550, 700);
  return canvasBlob(c);
}

async function loadDemo() {
  for (const dm of DEMOS) {
    const a = demoAnalysis(dm, uid());
    const d: AppDoc = { ...newDoc(null, /\.pdf$/.test(dm.name) ? 'pdf' : 'image'), ...a };
    const blob = await demoImage(dm.lines, dm.blur);
    d.pages = [{ n: 1, text: '', blob, url: URL.createObjectURL(blob) }]; d.pageCount = 1;
    d.status = 'analisado'; d.versaoRegras = rulesetLabel(S.rs);
    S.docs.push(d);
  }
  S.activeId = S.docs.find(d => d.demo)?.id || null; render(); toast('Demonstração aberta com 5 exemplos fictícios.');
}

/* ---------------- Exportação ---------------- */
const stamp = () => new Date().toISOString().slice(0, 10);

async function exportGuide(fmt: string, id: string) {
  const docs = id === 'all' ? exportable() : [docById(id)].filter((d): d is AppDoc => !!d);
  if (!docs.length) return toast('Nenhum certificado revisado para exportar.');
  if (docs.some(d => !d.reviewed)) return toast('Revise o certificado antes de gerar o guia.');
  try {
    const model = guideModel(docs, S.rs);
    const name = `guia-lattes-${id === 'all' ? 'consolidado' : slug(model[0].titulo)}-${stamp()}.${fmt}`;
    const blob = fmt === 'pdf' ? buildPDF(model) : await buildDOCX(model);
    saveBlob(name, blob); afterGuide(name, blob);
    toast(`Arquivo baixado: ${name}`);
  } catch (e) { console.error(e); toast('Não foi possível gerar o arquivo: ' + ((e as Error)?.message || e)); }
}

function exportData(fmt: string) {
  const docs = exportable();
  if (!docs.length) return toast('Nenhum certificado revisado para exportar.');
  const name = `certificar-academico-${stamp()}.${fmt}`;
  if (fmt === 'csv') saveBlob(name, toCSV(docs, S.rs), 'text/csv;charset=utf-8');
  else saveBlob(name, toJSON(docs, S.rs, APP_VERSION), 'application/json');
  toast(`Arquivo baixado: ${name}`);
}

/* ---------------- Cópia ---------------- */
async function copyText(text: string, btn: HTMLElement, inp?: HTMLInputElement | HTMLTextAreaElement | null) {
  const done = (msg: string) => { const o = btn.textContent; btn.textContent = msg; setTimeout(() => { btn.textContent = o; }, 1400); };
  if (!text) { done('Vazio'); return; }
  try { await navigator.clipboard.writeText(text); done('Copiado'); }
  catch {
    if (inp) { inp.focus(); inp.select(); }
    let ok = false; try { ok = document.execCommand('copy'); } catch { /* sem suporte */ }
    done(ok ? 'Copiado' : 'Selecionado'); if (!ok) toast('Texto selecionado. Use Ctrl+C ou Cmd+C para copiar.');
  }
}

/* ---------------- Regras ---------------- */
function setRuleProp(i: number, prop: string, val: string) {
  const r = S.rs.regras[i] as any; if (!r) return;
  if (prop === 'caminho') r.caminho = val.split(/\s*[›>]\s*/).map(s => s.trim()).filter(Boolean);
  else if (prop === 'fontes') r.fontes = val.split(',').map(s => s.trim()).filter(Boolean);
  else if (prop === 'campos') r.campos = val.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const m = l.match(/^(.*?)\s*=\s*(.*?)(?:\s*\|\s*(.*))?$/); return m ? { nome: m[1].trim(), valor: m[2].trim(), dica: (m[3] || '').trim() } : { nome: l, valor: '', dica: '' }; });
  else r[prop] = val;
  saveRules();
}

/* ---------------- Eventos ---------------- */
document.addEventListener('click', e => {
  const b = (e.target as Element).closest<HTMLElement>('[data-act]'); if (!b) return;
  const act = b.dataset.act!, id = b.dataset.id!, d = id ? docById(id) : activeDoc();
  switch (act) {
    case 'go': go(b.dataset.step!); break;
    case 'open-rules': go(S.view === 'regras' ? S.step : 'regras'); break;
    case 'close-rules': go(S.step); break;
    case 'analyze': analyzeLocal(d); break;
    case 'analyze-ai': askAI(id); break;
    case 'analyze-all': analyzeAll(); break;
    case 'stop': d?.ctl?.abort(); break;
    case 'manual': manual(d); break;
    case 'rotate': if (d) rotatePages(d).then(() => { render(); toast('Imagem girada 90°. Se já tinha analisado, analise de novo.'); }); break;
    case 'delete': deleteDoc(id); break;
    case 'ask-delete-all': $('#confirmDel').innerHTML = `<div class="notice crit"><p class="small">Excluir todos os ${S.docs.length} arquivos e análises desta página?</p><div class="row"><button class="btn sm danger" data-act="delete-all">Excluir tudo</button><button class="btn sm" data-act="cancel-del">Cancelar</button></div></div>`; break;
    case 'cancel-del': $('#confirmDel').innerHTML = ''; break;
    case 'delete-all': S.docs.forEach(releaseDoc); S.docs = []; S.activeId = null; render(); toast('Todos os arquivos e análises foram excluídos.'); break;
    case 'demo': loadDemo(); break;
    case 'open-conf': S.activeId = id; go('conferir'); break;
    case 'open-rev': S.activeId = id; go('revisar'); break;
    case 'pick': S.activeId = id; render(); break;
    case 'copy-all': {
      const rows = [...b.closest('.panel')!.querySelectorAll<HTMLInputElement>('input[data-name]')].filter(i => i.value.trim());
      copyText(rows.map(i => `${i.dataset.name}: ${i.value}`).join('\n'), b); break;
    }
    case 'copy': { const row = b.closest('[data-copyrow]'); const inp = row?.querySelector<HTMLInputElement>('input[type=text],textarea'); copyText(inp?.value || '', b, inp); break; }
    case 'use-alt': if (d?.cls.alternativa) { const prev = d.cls.regra!; d.cls.regra = d.cls.alternativa.regra; d.cls.alternativa = { regra: prev, motivo: 'Seção sugerida originalmente.' }; d.cls.origem = 'usuario'; d.reviewed = false; render(); } break;
    case 'regen-compl': if (d) { d.complEdited = false; d.complementar = suggestComplementar(d); render(); } break;
    case 'export': exportGuide(b.dataset.fmt!, id); break;
    case 'export-data': exportData(b.dataset.fmt!); break;
    case 'export-rules': saveBlob(`certificar-academico-regras-${S.rs.versao}${S.rs.personalizada ? '-personalizada' : ''}.json`, JSON.stringify(S.rs, null, 2), 'application/json'); break;
    case 'ask-reset-rules': $('#confirmReset').innerHTML = `<button class="btn sm danger" data-act="reset-rules">Confirmar restauração</button>`; break;
    case 'reset-rules': resetRules(); render(); toast('Base de regras restaurada.'); break;
    case 'install': promptInstall(); break;
    case 'acesso-abrir': S.acesso.aberto = true; S.acesso.msg = ''; render(); $<HTMLInputElement>('#acEmail')?.focus(); break;
    case 'acesso-voltar': S.acesso.etapa = 'email'; S.acesso.msg = ''; render(); break;
    case 'acesso-sair': sair().then(() => { S.acesso.etapa = 'email'; S.acesso.aberto = false; S.acesso.msg = ''; render(); toast('Você saiu da sua conta neste aparelho.'); }); break;
  }
});

document.addEventListener('input', e => {
  const t = e.target as HTMLInputElement, bind = t.dataset?.bind; if (!bind) return;
  const d = activeDoc();
  if (bind === 'field-val' && d) {
    const f = d.fields[t.dataset.k!]; f.valor = t.value; f.status = t.value.trim() ? 'editado' : 'ausente';
    recalc(d); const st = fieldState(d, t.dataset.k!), chip = $('#chip-' + t.dataset.k); chip.className = 'chip ' + st; chip.textContent = ST_LABEL[st];
    const sel = $<HTMLSelectElement>('#s-' + t.dataset.k); if (sel) sel.value = f.status;
    $('#conf-alerts').innerHTML = alertsHTML(d);
  } else if (bind === 'row-val' && d) {
    const rid = d.cls.regra!; d.overrides[rid] = d.overrides[rid] || {}; d.overrides[rid][t.dataset.name!] = t.value;
    const chip = t.closest('tr')!.querySelector('.chip')!, st = t.value.trim() ? 'editado' : 'ausente'; chip.className = 'chip ' + st; chip.textContent = ST_LABEL[st];
    $('#pendBox').innerHTML = pendHTML(pendencias(d, S.rs.regras));
  } else if (bind === 'compl' && d) { d.complementar = t.value; d.complEdited = true; $('#complCount').textContent = String(t.value.length); }
  else if (bind === 'src') { (S.rs.fontes[+t.dataset.i!] as any)[t.dataset.prop!] = t.value; saveRules(); }
  else if (bind === 'rule-prop' && t.tagName !== 'SELECT') setRuleProp(+t.dataset.i!, t.dataset.prop!, t.value);
});

document.addEventListener('change', e => {
  const t = e.target as HTMLInputElement, bind = t.dataset?.bind;
  if (t.id === 'fileInput') { addFiles(t.files!); t.value = ''; return; }
  if (!bind) return;
  const d = activeDoc();
  if (bind === 'field-st' && d) { (d.fields[t.dataset.k!] as any).status = t.value; render(); }
  else if (bind === 'rule' && d) { d.cls.regra = t.value || null; d.cls.origem = 'usuario'; d.reviewed = false; render(); }
  else if (bind === 'param' && d) { d.cls.parametros = { ...d.cls.parametros, [t.dataset.k!]: t.value }; render(); }
  else if (bind === 'reviewed' && d) {
    d.reviewed = t.checked; d.reviewedAt = t.checked ? new Date().toISOString() : undefined;
    if (t.checked) { d.include = true; if (!d.versaoRegras || S.rs.personalizada) d.versaoRegras = rulesetLabel(S.rs); }
    render(); toast(t.checked ? 'Certificado marcado como revisado.' : 'Revisão desmarcada.');
  }
  else if (bind === 'include') { const x = docById(t.dataset.id); if (x) { x.include = t.checked; render(); } }
  else if (bind === 'rule-prop' && t.tagName === 'SELECT') { setRuleProp(+t.dataset.i!, t.dataset.prop!, t.value); render(); }
});

/* acesso com o e-mail da compra */
document.addEventListener('submit', async e => {
  if ((e.target as Element).id !== 'acessoForm') return;
  e.preventDefault();
  const a = S.acesso, email = $<HTMLInputElement>('#acEmail').value.trim(), codigo = $<HTMLInputElement>('#acCodigo')?.value.trim();
  a.enviando = true; a.msg = ''; render();
  try {
    if (a.ativacao === 'codigo' && a.etapa === 'email') {
      a.email = email; a.msg = await pedirCodigo(email); a.etapa = 'codigo';
    } else {
      await entrar(email, codigo);
      a.etapa = 'email'; a.aberto = false; a.msg = ''; S.blocked = '';
      toast(`Conta conectada: ${a.restantes} crédito(s) de leitura.`);
    }
  } catch (err) { a.msg = (err as Error).message; }
  finally { a.enviando = false; render(); if (a.etapa === 'codigo') $<HTMLInputElement>('#acCodigo')?.focus(); }
});

/* arrastar e soltar */
document.addEventListener('dragover', e => { const z = (e.target as Element).closest?.('#drop'); if (z) { e.preventDefault(); z.classList.add('over'); } });
document.addEventListener('dragleave', e => { (e.target as Element).closest?.('#drop')?.classList.remove('over'); });
document.addEventListener('drop', e => { const z = (e.target as Element).closest?.('#drop'); if (z) { e.preventDefault(); z.classList.remove('over'); addFiles(e.dataTransfer!.files); } });
document.addEventListener('keydown', e => { if ((e.target as Element).id === 'drop' && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); $('#fileInput').click(); } });

/* ---------------- PWA ---------------- */
let installEvt: any = null;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('#installBtn').classList.add('show'); });
window.addEventListener('appinstalled', () => { installEvt = null; $('#installBtn').classList.remove('show'); toast('CertificaR Acadêmico instalado.'); });
async function promptInstall() { if (!installEvt) return; installEvt.prompt(); await installEvt.userChoice; installEvt = null; $('#installBtn').classList.remove('show'); }
if (import.meta.env.VITE_PREVIEW !== '1') { try { registerSW({ immediate: true }); } catch { /* sem service worker */ } }

/* ---------------- Início ---------------- */
$('#appVersion').textContent = APP_VERSION;
render();
initSections();
initEventos();
checkHealth().then(() => { render(); iniciarEventos(); }); // só consulta o serviço (saldo e venda); nenhum arquivo é enviado
addEventListener('cl:render', renderShare);
// aviso ao fechar a aba com trabalho não exportado
window.addEventListener('beforeunload', e => { if (S.docs.some(d => isReady(d) && !d.demo)) { e.preventDefault(); e.returnValue = ''; } });
