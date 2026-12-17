/** Telas do app (portadas da 1.0.0, com as novidades da 2.0). */
import {
  FIELD_DEFS, ST_LABEL, VERIF_LABEL, VERIF_CLASS, NIVEL_LABEL, PARAMS, buildRows, pendencias, fieldState,
  findDuplicates, fmtDate, rulesetLabel, pilotDoc, pilotSummary, type Alert,
} from '@cl/shared';
import { S, $, esc, fmtSize, docById, isReady, recalc, ruleOf, type AppDoc } from './state';
import { IMG_PAGES } from './io/files';

const STEPS: [string, string][] = [['enviar', 'Enviar'], ['conferir', 'Conferir'], ['revisar', 'Revisar enquadramento'], ['exportar', 'Exportar guia']];

export function go(step: string) { S.view = step; if (STEPS.some(s => s[0] === step)) S.step = step; render(); window.scrollTo({ top: 0 }); }

let dups = new Map<string, { com: string[]; motivo: string }>();

export function render() {
  S.docs.forEach(recalc);
  dups = findDuplicates(S.docs.filter(d => isReady(d) || d.status === 'analisando'));
  const analyzed = S.docs.filter(isReady).length, reviewed = S.docs.filter(d => d.reviewed).length;
  queueMicrotask(() => dispatchEvent(new Event('cl:render')));
  const counts: Record<string, number | ''> = { enviar: S.docs.length, conferir: analyzed, revisar: reviewed, exportar: '' };
  $('#stepsNav').innerHTML = STEPS.map(([k, l], i) => `<button class="stepbtn" data-act="go" data-step="${k}" ${S.view === k ? 'aria-current="step"' : ''}><span class="n">${i + 1}</span>${l}${counts[k] !== '' && counts[k] ? ` <span class="ct">${counts[k]}</span>` : ''}</button>`).join('');
  $('#rulesBtn').setAttribute('aria-pressed', String(S.view === 'regras'));
  for (const v of ['enviar', 'conferir', 'revisar', 'exportar', 'regras']) ($('#v-' + v) as HTMLElement).hidden = S.view !== v;
  ({ enviar: renderEnviar, conferir: renderConferir, revisar: renderRevisar, exportar: renderExportar, regras: renderRegras } as Record<string, () => void>)[S.view]();
  const idx = STEPS.findIndex(s => s[0] === S.view);
  if (idx > 0) {
    const prev = STEPS[idx - 1];
    $('#v-' + S.view).insertAdjacentHTML('afterbegin', `<div class="backbar row"><button class="btn sm" data-act="go" data-step="enviar">← Voltar ao início</button>${idx > 1 ? `<button class="btn sm ghost" data-act="go" data-step="${prev[0]}">← Etapa anterior: ${prev[1]}</button>` : ''}</div>`);
  }
}

const canAI = () => S.api.estado !== 'desligada' && !S.blocked && import.meta.env.VITE_PREVIEW !== '1';
const aiButton = (d: AppDoc) => `<button class="btn sm ghost" data-act="analyze-ai" data-id="${d.id}" ${canAI() ? '' : 'disabled'}>Ler com IA (envia o conteúdo)</button>`;

function statusChip(doc: AppDoc) {
  const m: Record<string, [string, string]> = {
    carregando: ['neutral', 'Abrindo'], pronto: ['interpretacao', 'Pronto para analisar'], analisando: ['editado', 'Analisando'],
    analisado: [doc.reviewed ? 'ok' : 'conferir', doc.reviewed ? 'Revisado' : 'Aguardando revisão'],
    manual: [doc.reviewed ? 'ok' : 'conferir', doc.reviewed ? 'Revisado' : 'Preenchimento manual'], erro: ['erro', 'Erro'],
  };
  const [c, l] = m[doc.status] || ['neutral', doc.status]; return `<span class="chip ${c}">${l}</span>`;
}
const thumb = (doc: AppDoc) => { const p = doc.pages.find(p => p.url); return p ? `<img class="thumb" src="${p.url}" alt="Prévia de ${esc(doc.name)}">` : `<div class="thumb blank">${doc.kind === 'pdf' ? 'PDF' : 'IMG'}</div>`; };

function dupNotice(d: AppDoc) {
  const x = dups.get(d.id); if (!x) return '';
  const nomes = x.com.map(id => docById(id)).filter(Boolean).map(o => `"${esc(o!.fields.atividade.valor || o!.name)}"`).join(', ');
  return `<p class="dup"><b>Possível duplicidade</b> com ${nomes} (${esc(x.motivo)}). Confira se é o mesmo certificado antes de cadastrar os dois.</p>`;
}

function integrationList() {
  const pdf: [string, string] = S.pdfOk ? ['ok', 'Carregado no seu navegador'] : ['erro', 'Não carregou. Envie fotos ou imagens.'];
  const ia: [string, string] = S.blocked ? ['erro', S.blocked]
    : S.api.estado === 'offline' || S.api.estado === 'desligada' ? ['erro', 'Indisponível agora. A leitura no aparelho continua funcionando.']
    : S.api.estado === 'simulada' ? ['conferir', 'Modo de teste: a leitura com IA é simulada.']
    : ['interpretacao', S.acesso.venda ? (S.acesso.token ? `Opcional. ${S.acesso.restantes ?? '…'} crédito(s) na sua conta.` : `Opcional. ${S.acesso.testeRestantes ?? S.acesso.leiturasTeste} leitura(s) grátis; depois, créditos.`) : 'Opcional. Só envia um documento quando você autorizar.'];
  const li = (t: string, [c, l]: [string, string]) => `<li><span class="chip ${c}">${t}</span><span class="small">${esc(l)}</span></li>`;
  return `<ul class="integr">${li('Leitura no aparelho', ['ok', 'Padrão, sem usar créditos e sem envio'])}${li('Leitura com IA', ia)}${li('Leitor de PDF', pdf)}${li('Reconhecimento de texto', ['ok', 'No seu navegador, para fotos e PDFs digitalizados'])}${li('Exportação', ['ok', 'PDF, DOCX, CSV e JSON, direto no seu aparelho'])}</ul>`;
}

/** Painel de acesso: saldo, entrar com o e-mail da compra e link para comprar créditos. */
export function acessoPanel() {
  const a = S.acesso;
  if (!a.venda) return '';
  const comprar = a.linkCompra ? `<a class="btn primary" href="${esc(a.linkCompra)}" target="_blank" rel="noopener">Comprar créditos</a>` : '';
  const msg = a.msg ? `<p class="small" role="status">${esc(a.msg)}</p>` : '';
  if (a.token) {
    return `<div class="panel stack" id="acesso"><h3>Sua conta</h3>
      <p class="small"><b>${esc(a.email)}</b><br>${a.restantes ?? '…'} crédito(s) de leitura por IA. Cada documento lido com IA usa 1 crédito; se a leitura falhar, o crédito volta.</p>
      ${msg}<div class="row">${a.linkCompra ? `<a class="btn" href="${esc(a.linkCompra)}" target="_blank" rel="noopener">Comprar mais créditos</a>` : ''}<button class="btn ghost sm" data-act="acesso-sair">Sair</button></div></div>`;
  }
  const teste = a.testeRestantes ?? a.leiturasTeste;
  const form = !a.aberto ? `<button class="btn" data-act="acesso-abrir">Já comprei: entrar</button>`
    : `<form class="stack" id="acessoForm" style="gap:8px">
        <label class="small" style="display:flex;flex-direction:column;gap:4px;font-weight:600">E-mail usado na compra
          <input type="text" inputmode="email" autocomplete="email" id="acEmail" value="${esc(a.email || '')}" ${a.etapa === 'codigo' ? 'readonly' : ''} required></label>
        ${a.etapa === 'codigo' ? `<label class="small" style="display:flex;flex-direction:column;gap:4px;font-weight:600">Código de 6 dígitos
          <input type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" id="acCodigo" required></label>` : ''}
        <div class="row"><button class="btn primary sm" type="submit" ${a.enviando ? 'disabled' : ''}>${a.etapa === 'codigo' ? 'Entrar' : a.ativacao === 'codigo' ? 'Receber código' : 'Entrar'}</button>
        ${a.etapa === 'codigo' ? `<button class="btn ghost sm" type="button" data-act="acesso-voltar">Trocar e-mail</button>` : ''}</div>
      </form>`;
  return `<div class="panel stack" id="acesso"><h3>Leitura por IA</h3>
    <p class="small">${teste > 0 ? `Você tem <b>${teste} leitura(s) grátis</b> para testar.` : 'Suas leituras grátis acabaram.'} Para continuar usando a IA, compre um pacote de créditos na Kiwify e entre com o e-mail da compra. A leitura no aparelho e o preenchimento manual não usam créditos. Para entrar, o seu e-mail é enviado ao serviço.</p>
    ${msg}<div class="row">${comprar}</div>${form}</div>`;
}

function renderEnviar() {
  const docs = S.docs;
  $('#v-enviar').innerHTML = `
  <div class="intro"><span class="eyebrow">Etapa 1 de 4</span><h1>Do certificado ao Lattes, campo por campo</h1>
  <p class="muted">Envie certificados e declarações. O app lê cada documento no seu aparelho, mostra de onde saiu cada dado, sugere a seção do Lattes e monta um guia com os campos prontos para copiar.</p></div>
  <div class="grid2">
    <div class="stack">
      <label class="drop" id="drop" for="fileInput" tabindex="0">
        <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true"><rect x="7" y="4" width="22" height="30" rx="3" fill="none" stroke="var(--blue)" stroke-width="2"/><path d="M18 26V13m-5 5l5-5 5 5" stroke="var(--green)" stroke-width="2.4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>
        <strong>Arraste os arquivos ou clique para escolher</strong>
        <span class="small muted">PDF, JPG ou PNG, inclusive fotos de certificados. Até 10 MB e 10 páginas cada.</span>
      </label>
      ${docs.some(d => d.demo) ? `<p class="demo-banner"><b>Demonstração:</b> os documentos marcados como exemplo são fictícios e já vêm com campos preenchidos para mostrar o fluxo. Nenhum arquivo foi lido. Exclua-os antes de exportar seus guias.</p>` : ''}
      ${docs.length ? `
      <div class="row" style="justify-content:space-between"><h2>Documentos (${docs.length})</h2>
        <div class="row"><button class="btn primary" data-act="analyze-all" ${docs.some(d => d.status === 'pronto') ? '' : 'disabled'}>Ler todos no aparelho</button>
        <button class="btn danger" data-act="ask-delete-all">Excluir tudo</button></div></div>
      <div id="confirmDel"></div>
      <div class="doclist">${docs.map(docCard).join('')}</div>`
      : `<div class="empty"><p>Nenhum documento enviado ainda.</p><p class="small">Quer ver o fluxo antes? Abra a demonstração com os exemplos de oficina, mentoria, workshop de embaixadores, unidade de curso e um documento ilegível.</p><button class="btn" data-act="demo">Abrir demonstração</button></div>`}
    </div>
    <div class="stack">
      <div class="notice"><h3>Para onde vão os seus arquivos</h3>
        <p class="small">A leitura padrão é feita no seu aparelho: <b>nenhum arquivo é enviado</b>. Ela usa regras simples, então confira os campos e complete o que faltar.</p>
        <p class="small">Se quiser uma leitura mais precisa, use <b>Ler com IA</b> em um certificado. Só nesse caso, e depois de você confirmar, as páginas e o texto dele vão para o serviço do CertificaR e para a Anthropic (EUA). O serviço não guarda o conteúdo. Antes do envio, a Cloudflare pode fazer uma verificação contra robôs. A leitura com IA usa créditos.</p>
        <p class="small">Se você comprar créditos e entrar na conta, o e-mail da compra e o saldo ficam registrados no serviço.</p></div>
      ${acessoPanel()}
      <div class="panel stack"><h3>Estado das integrações</h3>${integrationList()}</div>
      <div class="panel stack"><h3>Como funciona</h3>
        <ol class="small" style="margin:0;padding-left:20px;display:flex;flex-direction:column;gap:4px">
          <li><b>Enviar:</b> escolha os arquivos e clique em Ler.</li>
          <li><b>Conferir:</b> compare cada dado com o trecho e a página de origem e corrija o que precisar.</li>
          <li><b>Revisar enquadramento:</b> veja a seção sugerida, os campos do Lattes e as pendências, e marque como revisado.</li>
          <li><b>Exportar guia:</b> baixe o guia em PDF ou DOCX, ou os dados em CSV e JSON.</li></ol></div>
    </div>
  </div>`;
}

function docCard(d: AppDoc) {
  const busy = d.status === 'analisando';
  return `<article class="doccard">${thumb(d)}<div style="min-width:0">
    <div class="row" style="justify-content:space-between;gap:6px"><span class="name">${esc(d.name)}${d.demo ? ' <span class="chip neutral">Exemplo</span>' : ''}</span>${statusChip(d)}</div>
    <div class="meta"><span>${d.kind === 'pdf' ? 'PDF' : 'Imagem'}</span>${d.pageCount ? `<span>${d.pageCount} página(s)</span>` : ''}${d.size ? `<span>${fmtSize(d.size)}</span>` : ''}${d.meta?.confianca_extracao ? `<span>Extração: confiança ${d.meta.confianca_extracao}</span>` : ''}${d.pages.some(p => p.ocr) ? '<span>Texto por OCR</span>' : ''}</div>
    ${busy ? `<p class="prog"><span class="spin" aria-hidden="true"></span><span id="prog-${d.id}">${esc(d.progress)}</span></p>` : ''}
    ${d.status === 'erro' ? `<p class="small" style="color:var(--red)">${esc(d.error)}</p>` : ''}
    ${dupNotice(d)}
    <div class="row">
      ${busy ? `<button class="btn sm" data-act="stop" data-id="${d.id}">Parar</button>` : ''}
      ${!busy && !d.demo && d.pages.length && d.status !== 'carregando' ? `<button class="btn sm ${d.status === 'pronto' ? 'primary' : ''}" data-act="analyze" data-id="${d.id}">${['analisado', 'erro'].includes(d.status) ? 'Ler de novo' : 'Ler no aparelho'}</button>${aiButton(d)}` : ''}
      ${isReady(d) ? `<button class="btn sm" data-act="open-conf" data-id="${d.id}">Conferir</button>` : ''}
      ${!busy && !d.demo && ['pronto', 'erro'].includes(d.status) && d.pages.length ? `<button class="btn sm ghost" data-act="manual" data-id="${d.id}">Preencher manualmente</button>` : ''}
      ${!busy && !d.demo && d.pages.some(p => p.blob) ? `<button class="btn sm ghost" data-act="rotate" data-id="${d.id}" aria-label="Girar ${esc(d.name)} 90 graus">Girar</button>` : ''}
      <button class="btn sm ghost danger" data-act="delete" data-id="${d.id}">Excluir</button>
    </div></div></article>`;
}

function asideList(filterFn: (d: AppDoc) => boolean) {
  const list = S.docs.filter(filterFn);
  if (!list.length) return '';
  if (!list.some(d => d.id === S.activeId)) S.activeId = list[0].id;
  return `<nav class="aside" aria-label="Certificados">${list.map(d => `<button class="asidebtn" data-act="pick" data-id="${d.id}" aria-current="${d.id === S.activeId}"><span class="t">${esc(d.fields.atividade.valor || d.name)}</span>${statusChip(d)}</button>`).join('')}</nav>`;
}
const emptyStep = (msg: string) => `<div class="empty"><p>${msg}</p><button class="btn primary" data-act="go" data-step="enviar">Ir para Enviar</button></div>`;

function renderConferir() {
  const el = $('#v-conferir');
  const aside = asideList(isReady);
  if (!aside) { el.innerHTML = `<div class="intro"><span class="eyebrow">Etapa 2 de 4</span><h1>Conferir os dados extraídos</h1></div>${emptyStep('Nenhum documento analisado ainda. Envie e analise um arquivo, ou use "Preencher manualmente".')}`; return; }
  const d = docById(S.activeId)!; recalc(d);
  const imgs = d.pages.filter(p => p.url);
  el.innerHTML = `<div class="intro"><span class="eyebrow">Etapa 2 de 4</span><h1>Conferir os dados extraídos</h1><p class="muted">Compare cada valor com o trecho e a página de origem. Ao editar um campo, ele passa a valer como corrigido por você.</p></div>
  <div class="work">${aside}<div class="stack" style="min-width:0">
    ${d.demo ? `<p class="demo-banner"><b>Exemplo fictício.</b> Estes dados foram preparados para a demonstração; não vêm de uma leitura real.</p>` : ''}
    ${dupNotice(d)}
    <div class="panel row" style="justify-content:space-between"><div style="min-width:0"><h2 style="word-break:break-word">${esc(d.fields.atividade.valor || d.name)}</h2><p class="small muted">${esc(d.meta?.resumo || '')}</p></div>
      <div class="badges">${d.meta?.legibilidade ? `<span class="conf">Legibilidade: <b>${({ boa: 'boa', parcial: 'parcial', ilegivel: 'ilegível' } as Record<string, string>)[d.meta.legibilidade] || d.meta.legibilidade}</b></span>` : ''}${d.meta?.confianca_extracao ? `<span class="conf">Confiança na extração: <b>${d.meta.confianca_extracao}</b></span>` : ''}${d.modelo ? `<span class="conf">Leitura: <b>${esc(d.modelo)}</b></span>` : ''}</div></div>
    <div class="grid2">
      <div class="panel stack" style="min-width:0"><div class="row" style="justify-content:space-between"><h3>Campos</h3><span class="small muted">${FIELD_DEFS.length} campos</span></div>
        <div class="fields">${FIELD_DEFS.map(f => fieldRow(d, f)).join('')}</div></div>
      <div class="stack" style="min-width:0">
        <div class="panel stack"><h3>Documento</h3>${imgs.length ? `<div class="preview">${imgs.map(p => `<figure><img src="${p.url}" alt="Página ${p.n} de ${esc(d.name)}"><figcaption>Página ${p.n}</figcaption></figure>`).join('')}${d.pageCount > imgs.length ? `<p class="small muted">Prévia das ${IMG_PAGES} primeiras páginas.</p>` : ''}</div>` : '<p class="small muted">Sem prévia.</p>'}</div>
        <div class="panel stack" id="conf-alerts">${alertsHTML(d)}</div>
        <div class="row">${!d.demo && d.status === 'analisado' ? `<button class="btn" data-act="analyze" data-id="${d.id}">Ler de novo no aparelho</button>${aiButton(d)}` : ''}<button class="btn primary" data-act="go" data-step="revisar">Revisar enquadramento</button></div>
      </div></div></div></div>`;
}

function fieldRow(d: AppDoc, f: typeof FIELD_DEFS[number]) {
  const x = d.fields[f.k], st = fieldState(d, f.k);
  const ph = st === 'conferir' && !x.valor ? 'Precisa de conferência' : 'Não informado no documento';
  const input = f.multi ? `<textarea id="f-${f.k}" data-bind="field-val" data-k="${f.k}" placeholder="${ph}" rows="3">${esc(x.valor)}</textarea>` : `<input type="text" id="f-${f.k}" data-bind="field-val" data-k="${f.k}" value="${esc(x.valor)}" placeholder="${ph}">`;
  return `<div class="field" data-copyrow><div class="lab"><label for="f-${f.k}">${f.l}</label><span id="chip-${f.k}" class="chip ${st}">${ST_LABEL[st]}</span></div>
    <div class="ctl">${input}<button class="btn sm" data-act="copy" aria-label="Copiar ${f.l}">Copiar</button>
    <select data-bind="field-st" data-k="${f.k}" aria-label="Situação de ${f.l}" id="s-${f.k}">${(['confirmado', 'conferir', 'ausente', 'editado'] as const).map(o => `<option value="${o}" ${x.status === o ? 'selected' : ''}>${({ confirmado: 'Lido', conferir: 'Conferir', ausente: 'Ausente', editado: 'Corrigido' })[o]}</option>`).join('')}</select></div>
    ${x.trecho ? `<p class="evid">Página ${x.pagina || '?'}: <q>${esc(x.trecho)}</q></p>` : ''}</div>`;
}

export function alertsHTML(d: AppDoc) {
  const a = d._alerts || [];
  return `<h3>Alertas (${a.length})</h3>${a.length ? `<ul class="pend">${a.map(x => `<li class="${x.nivel}"><span class="small"><b>${NIVEL_LABEL[x.nivel]}:</b> ${esc(x.texto)}</span></li>`).join('')}</ul>` : '<p class="small muted">Nenhum alerta.</p>'}`;
}

function renderRevisar() {
  const el = $('#v-revisar');
  const aside = asideList(isReady);
  if (!aside) { el.innerHTML = `<div class="intro"><span class="eyebrow">Etapa 3 de 4</span><h1>Revisar enquadramento</h1></div>${emptyStep('Nenhum documento analisado ainda.')}`; return; }
  const d = docById(S.activeId)!; recalc(d);
  const rule = ruleOf(d), rows = buildRows(d, rule), pend = pendencias(d, S.rs.regras);
  const alt = d.cls.alternativa && S.rs.regras.find(r => r.id === d.cls.alternativa!.regra);
  el.innerHTML = `<div class="intro"><span class="eyebrow">Etapa 3 de 4</span><h1>Revisar enquadramento</h1><p class="muted">Confirme a seção do Lattes, ajuste os valores e resolva as pendências. O guia só inclui certificados marcados como revisados.</p></div>
  <div class="work">${aside}<div class="stack" style="min-width:0">
    ${d.demo ? `<p class="demo-banner"><b>Exemplo fictício</b> preparado para a demonstração.</p>` : ''}
    ${dupNotice(d)}
    <div class="panel stack">
      <div class="row" style="justify-content:space-between;align-items:flex-start">
        <div style="min-width:0;flex:1 1 280px"><span class="eyebrow">Seção sugerida no Lattes</span>
          <h2 style="margin-top:4px">${rule ? esc(rule.secao) + ' <span class="muted" style="font-weight:600">· ' + esc(rule.subsecao) + '</span>' : 'Nenhuma seção escolhida'}</h2></div>
        <label class="small" style="display:flex;flex-direction:column;gap:3px;font-weight:600">Trocar seção
          <select data-bind="rule" id="ruleSel"><option value="">Escolha…</option>${S.rs.regras.map(r => `<option value="${r.id}" ${r.id === d.cls.regra ? 'selected' : ''}>${esc(r.secao)} · ${esc(r.subsecao)}</option>`).join('')}</select></label>
      </div>
      ${rule ? `<div class="crumb" aria-label="Caminho de navegação">${rule.caminho.map((c, i) => `${i ? '<span class="sep" aria-hidden="true">›</span>' : ''}<span class="node">${esc(c)}</span>`).join('')}</div>
      <div class="badges"><span class="chip ${VERIF_CLASS[rule.verificacao]}">${VERIF_LABEL[rule.verificacao]}</span>
        <span class="conf">Confiança na extração: <b>${d.meta?.confianca_extracao || 'não avaliada'}</b></span>
        <span class="conf">Confiança no enquadramento: <b>${d.cls.origem === 'usuario' ? 'escolhido por você' : (d.cls.confianca || 'não avaliada')}</b></span>
        <span class="conf">Regras: <b>${esc(d.versaoRegras || rulesetLabel(S.rs))}</b></span></div>
      <p class="small muted">${esc(rule.nota_verificacao)} Fontes: ${rule.fontes.map(id => { const s = S.rs.fontes.find(s => s.id === id); return s ? `<a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.titulo)}</a> (conferido em ${fmtDate(s.conferido)})` : ''; }).join('; ')}.</p>` : ''}
      ${d.cls.justificativa ? `<p><b>Justificativa:</b> ${esc(d.cls.justificativa)}</p>` : ''}
      ${alt ? `<div class="notice info"><p class="small"><b>Alternativa:</b> ${esc(alt.secao)} · ${esc(alt.subsecao)}. ${esc(d.cls.alternativa!.motivo)}</p><div><button class="btn sm" data-act="use-alt">Usar esta alternativa</button></div></div>` : ''}
    </div>
    ${rule ? paramsHTML(d, rule) : ''}
    ${rule ? `<div class="panel stack"><div class="row" style="justify-content:space-between"><h3>Campos do Lattes</h3><span class="small muted">Edite o valor se precisar. Use Copiar e cole no Lattes.</span><button class="btn sm" data-act="copy-all">Copiar todos</button></div>
      <div class="tablewrap"><table><thead><tr><th scope="col">Campo do Lattes</th><th scope="col">Valor sugerido</th><th scope="col">Situação</th><th scope="col"><span class="sr">Copiar</span></th></tr></thead><tbody>
      ${rows.map((r, i) => `<tr data-copyrow><td class="campo">${esc(r.campo)}</td><td class="val"><input type="text" id="row-${i}" data-bind="row-val" data-name="${esc(r.campo)}" value="${esc(r.valor)}" placeholder="${r.st === 'conferir' ? 'Precisa de conferência' : 'Não informado no documento'}" aria-label="${esc(r.campo)}">${r.dica ? `<div class="dica">${esc(r.dica)}</div>` : ''}</td><td><span class="chip ${r.st}">${ST_LABEL[r.st]}</span></td><td><button class="btn sm" data-act="copy" aria-label="Copiar ${esc(r.campo)}">Copiar</button></td></tr>`).join('')}
      </tbody></table></div></div>` : ''}
    <div class="panel stack" data-copyrow><div class="row" style="justify-content:space-between"><h3><label for="compl">Texto para informações complementares</label></h3><div class="row"><button class="btn sm ghost" data-act="regen-compl">Gerar de novo a partir dos campos</button><button class="btn sm" data-act="copy">Copiar</button></div></div>
      <textarea id="compl" data-bind="compl" rows="4" maxlength="2000">${esc(d.complementar)}</textarea><p class="small muted">${d.complEdited ? 'Texto editado por você.' : 'Gerado a partir dos campos e atualizado quando eles mudam.'} Use no campo de informações adicionais, quando o formulário tiver, ou em Outras informações relevantes. <span id="complCount">${d.complementar.length}</span>/2.000 caracteres.</p></div>
    <div class="panel stack" id="pendBox">${pendHTML(pend)}</div>
    <label class="reviewbox"><input type="checkbox" data-bind="reviewed" id="rev-${d.id}" ${d.reviewed ? 'checked' : ''}><span><b>Revisei este certificado.</b> Conferi os dados no documento original e concordo com a seção escolhida. Só certificados revisados entram no guia.</span></label>
    <div class="row"><button class="btn primary" data-act="go" data-step="exportar">Ir para Exportar guia</button></div>
  </div></div>`;
}

/** Parâmetros da seção (nível, natureza...) editáveis, para o preenchimento manual. */
function paramsHTML(d: AppDoc, rule: NonNullable<ReturnType<typeof ruleOf>>) {
  const keys = [...new Set(rule.campos.flatMap(c => [...c.valor.matchAll(/\{(\w+)\}/g)].map(m => m[1])).filter(k => PARAMS[k]))];
  if (!keys.length) return '';
  return `<div class="panel stack"><h3>Opções da seção</h3><div class="rulegrid">${keys.map(k => {
    const c = rule.campos.find(c => c.valor.includes('{' + k + '}'));
    return `<label>${esc(PARAMS[k])}<input type="text" data-bind="param" data-k="${k}" value="${esc(d.cls.parametros?.[k] || '')}" placeholder="${esc(c?.dica || '')}"></label>`;
  }).join('')}</div></div>`;
}

export const pendHTML = (p: Alert[]) => `<h3>Pendências (${p.length})</h3>${p.length ? `<ul class="pend">${p.map(x => `<li class="${x.nivel}"><span class="small"><b>${NIVEL_LABEL[x.nivel]}:</b> ${esc(x.texto)}</span></li>`).join('')}</ul>` : '<p class="small muted">Nenhuma pendência.</p>'}`;

export const exportable = () => S.docs.filter(d => isReady(d) && d.reviewed && d.include && ruleOf(d));

function renderExportar() {
  const el = $('#v-exportar');
  const ready = S.docs.filter(isReady);
  const ok = exportable();
  el.innerHTML = `<div class="intro"><span class="eyebrow">Etapa 4 de 4</span><h1>Exportar guia</h1><p class="muted">O guia traz identificação, seção, caminho, passo a passo, tabela de campos, pendências e fontes. CPF, assinatura e QR code não entram.</p></div>
  ${!ready.length ? emptyStep('Nenhum documento analisado ainda.') : `
  <div class="grid2"><div class="panel stack"><h3>Certificados</h3><div class="exlist">
    ${ready.map(d => { const r = ruleOf(d); const can = d.reviewed && r; return `<div class="exrow"><input type="checkbox" data-bind="include" data-id="${d.id}" id="inc-${d.id}" ${d.include && can ? 'checked' : ''} ${can ? '' : 'disabled'} aria-label="Incluir ${esc(d.fields.atividade.valor || d.name)} no guia consolidado">
      <div style="min-width:0"><label for="inc-${d.id}" style="font-weight:600;word-break:break-word">${esc(d.fields.atividade.valor || d.name)}</label>${d.demo ? ' <span class="chip neutral">Exemplo</span>' : ''}<div class="small muted">${r ? esc(r.secao + ' · ' + r.subsecao) : 'Sem seção escolhida'} · ${d.reviewed ? '<span style="color:var(--green)">revisado</span>' : '<span style="color:var(--amber)">falta revisar</span>'}${dups.has(d.id) ? ' · <span style="color:var(--amber)">possível duplicidade</span>' : ''}</div></div>
      <div class="row">${can ? `<button class="btn sm" data-act="export" data-fmt="pdf" data-id="${d.id}">PDF</button><button class="btn sm" data-act="export" data-fmt="docx" data-id="${d.id}">DOCX</button>` : `<button class="btn sm" data-act="open-rev" data-id="${d.id}">Revisar</button>`}</div></div>`; }).join('')}
  </div></div>
  <div class="stack">
  <div id="share"></div>
  <div class="panel stack"><h3>Guia consolidado</h3><p class="small muted">Um arquivo com índice e uma seção por certificado. ${ok.length} certificado(s) selecionado(s).</p>
    ${ok.some(d => d.demo) ? `<p class="demo-banner small">Há exemplos fictícios selecionados. O guia vai marcá-los como demonstração.</p>` : ''}
    <div class="row"><button class="btn primary" data-act="export" data-fmt="pdf" data-id="all" ${ok.length ? '' : 'disabled'}>Baixar PDF</button><button class="btn" data-act="export" data-fmt="docx" data-id="all" ${ok.length ? '' : 'disabled'}>Baixar DOCX</button></div></div>
  <div class="panel stack"><h3>Dados estruturados</h3><p class="small muted">Os mesmos certificados selecionados, para planilha (CSV) ou outros sistemas (JSON). O JSON traz também a versão das regras, o modelo de IA e a data da revisão de cada análise.</p>
    <div class="row"><button class="btn" data-act="export-data" data-fmt="csv" ${ok.length ? '' : 'disabled'}>Baixar CSV</button><button class="btn" data-act="export-data" data-fmt="json" ${ok.length ? '' : 'disabled'}>Baixar JSON</button></div></div>
  ${pilotPanel()}
  </div></div>`}`;
}

function renderRegras() {
  const rs = S.rs;
  $('#v-regras').innerHTML = `<div class="intro"><span class="eyebrow">Configuração</span><h1>Base de regras do Lattes</h1>
  <p class="muted">Seções, caminhos e campos usados nas sugestões. Versão <b>${esc(rulesetLabel(rs))}</b> (${fmtDate(rs.data)}). Edite quando a tela do Lattes mudar: as alterações ficam salvas só neste navegador e valem para a revisão e o guia. A leitura por IA usa sempre a base oficial.</p></div>
  <div class="row" style="margin-bottom:14px"><button class="btn" data-act="close-rules">Voltar</button><button class="btn" data-act="export-rules">Baixar base (JSON)</button><button class="btn danger" data-act="ask-reset-rules">Restaurar padrão</button><span id="confirmReset"></span></div>
  <div class="stack">
  <div class="panel stack"><h3>Fontes consultadas</h3><p class="small muted">"Conferido em" é a data em que o manual foi consultado, não a data de uma conferência na tela do Lattes.</p>
    ${rs.fontes.map((s, i) => `<div class="rulegrid"><label class="full">Título<input type="text" id="src-t-${i}" data-bind="src" data-i="${i}" data-prop="titulo" value="${esc(s.titulo)}"></label><label>Endereço<input type="text" id="src-u-${i}" data-bind="src" data-i="${i}" data-prop="url" value="${esc(s.url)}"></label><label>Conferido em (AAAA-MM-DD)<input type="text" id="src-c-${i}" data-bind="src" data-i="${i}" data-prop="conferido" value="${esc(s.conferido)}"></label></div>`).join('<hr style="border:none;border-top:1px solid var(--line);width:100%">')}</div>
  ${rs.regras.map((r, i) => `<div class="panel rulecard"><div class="row" style="justify-content:space-between"><h3>${esc(r.secao)} · ${esc(r.subsecao)}</h3><span class="chip ${VERIF_CLASS[r.verificacao]}">${VERIF_LABEL[r.verificacao]}</span></div>
    <details><summary>Editar</summary><div class="rulegrid" style="margin-top:10px">
      <label>Seção<input type="text" id="r-${i}-secao" data-bind="rule-prop" data-i="${i}" data-prop="secao" value="${esc(r.secao)}"></label>
      <label>Subseção<input type="text" id="r-${i}-sub" data-bind="rule-prop" data-i="${i}" data-prop="subsecao" value="${esc(r.subsecao)}"></label>
      <label class="full">Caminho (separe com ›)<input type="text" id="r-${i}-cam" data-bind="rule-prop" data-i="${i}" data-prop="caminho" value="${esc(r.caminho.join(' › '))}"></label>
      <label>Verificação<select id="r-${i}-ver" data-bind="rule-prop" data-i="${i}" data-prop="verificacao">${Object.entries(VERIF_LABEL).map(([k, l]) => `<option value="${k}" ${r.verificacao === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Fontes (ids separados por vírgula)<input type="text" id="r-${i}-fon" data-bind="rule-prop" data-i="${i}" data-prop="fontes" value="${esc(r.fontes.join(', '))}"></label>
      <label class="full">Nota de verificação<textarea id="r-${i}-nota" data-bind="rule-prop" data-i="${i}" data-prop="nota_verificacao" rows="2">${esc(r.nota_verificacao)}</textarea></label>
      <label class="full">Quando usar<textarea id="r-${i}-qd" data-bind="rule-prop" data-i="${i}" data-prop="quando" rows="2">${esc(r.quando)}</textarea></label>
      <label class="full">Evitar quando<textarea id="r-${i}-ev" data-bind="rule-prop" data-i="${i}" data-prop="evitar" rows="2">${esc(r.evitar)}</textarea></label>
      <label class="full">Campos (uma linha por campo: Nome = valor | dica). Variáveis: ${['{' + FIELD_DEFS.map(f => f.k).join('}, {') + '}', '{ano}, {ano_inicio}, {ano_fim}, {carga_horas}, {titulo_lattes}, {texto_complementar}', Object.keys(PARAMS).map(k => '{' + k + '}').join(', ')].join(', ')}
        <textarea id="r-${i}-cps" class="mono" data-bind="rule-prop" data-i="${i}" data-prop="campos" rows="${r.campos.length + 1}">${esc(r.campos.map(c => `${c.nome} = ${c.valor}${c.dica ? ' | ' + c.dica : ''}`).join('\n'))}</textarea></label>
    </div></details></div>`).join('')}</div>`;
}

/** Indicadores do piloto calculados com os documentos revisados desta sessão. */
function pilotPanel() {
  const docs = S.docs.filter(d => !d.demo).map(pilotDoc).filter((x): x is NonNullable<typeof x> => !!x);
  if (!docs.length) return '';
  const s = pilotSummary(docs);
  const pct = (v: number | null) => v === null ? '—' : `${String(v).replace('.', ',')}%`;
  const nome = (k: string) => FIELD_DEFS.find(f => f.k === k)?.l || k;
  return `<div class="panel stack"><h3>Indicadores do piloto</h3><p class="small muted">Calculados com os ${s.documentos} documento(s) lidos pela IA e revisados nesta sessão. A sua revisão é o gabarito: cada campo corrigido conta como erro da leitura. O JSON exportado leva esses dados.</p>
    <div class="tablewrap"><table><tbody>
      <tr><td class="campo">Campos mantidos sem correção</td><td>${pct(s.precisaoCampos)} <span class="small muted">(meta ≥ 95%)</span></td></tr>
      <tr><td class="campo">Seção sugerida mantida</td><td>${pct(s.acuraciaSecao)} <span class="small muted">(meta ≥ 90%)</span></td></tr>
      <tr><td class="campo">Leituras repassadas ao modelo maior</td><td>${pct(s.taxaRepasse)}</td></tr>
      <tr><td class="campo">Tempo médio da leitura</td><td>${s.leituraMediaS === null ? '—' : String(s.leituraMediaS).replace('.', ',') + ' s'}</td></tr>
      <tr><td class="campo">Do envio à revisão (mediana)</td><td>${s.ateRevisaoMedianaS === null ? '—' : Math.round(s.ateRevisaoMedianaS / 60 * 10) / 10 + ' min'}</td></tr>
      ${s.camposMaisCorrigidos.length ? `<tr><td class="campo">Campos mais corrigidos</td><td>${s.camposMaisCorrigidos.map(([k, n]) => `${esc(nome(k))} (${n})`).join(', ')}</td></tr>` : ''}
    </tbody></table></div></div>`;
}
