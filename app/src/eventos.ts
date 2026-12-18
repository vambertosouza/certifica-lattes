/**
 * Aba Eventos: agenda (flag AGENDA), cadastro de interesse (flag INTERESSE), política e saída.
 * Com as flags desligadas nada aparece. Do certificado só se usa, no próprio aparelho, a sugestão de área.
 */
import { AREAS, POLITICA_VERSAO, UFS, sugerirArea, type AreaId, type EventoPublico } from '@cl/shared';
import { $, S, esc, store, toast } from './state';
import { getTurnstileToken } from './io/turnstile';
import { exportable } from './views';
import { showTab } from './sections';
import { CONTATO_URL } from './config';

const BASE = (import.meta.env.VITE_API_BASE as string | undefined) || '';
const SESSAO = 'cr4_interesse', VISTO = 'cr4_convite';
/** Lido ao carregar o módulo: a navegação troca o endereço antes de iniciarEventos. */
const HASH_INICIAL = location.hash;

const st = {
  etapa: 'form' as 'form' | 'codigo', email: '', areas: [] as AreaId[], uf: '', aceite: false, msg: '', enviando: false,
  token: store<string>(SESSAO), meus: null as { areas: AreaId[]; uf: string } | null,
  eventos: null as EventoPublico[] | null, filtro: '', filtroUf: '', sair: '',
};

async function api<T = any>(rota: string, body?: unknown): Promise<T> {
  let j: any;
  try {
    const r = await fetch(`${BASE}/api/${rota}`, body === undefined ? { cache: 'no-store' } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    j = await r.json();
  } catch { throw new Error('Sem conexão com o serviço. Tente de novo.'); }
  if (!j.ok) throw Object.assign(new Error(j.mensagem), { codigo: j.codigo });
  return j as T;
}
const humano = async () => S.api.turnstile ? await getTurnstileToken('interesse') : undefined;
const metrica = (nome: string, estrelas?: number) => { api('interesse/metrica', { nome, estrelas }).catch(() => {}); };

const br = (d: string) => d.split('-').reverse().join('/');
const marcas = (sel: AreaId[], nome: string) => Object.entries(AREAS).map(([k, l]) => `<label class="ck"><input type="checkbox" data-ev="${nome}" value="${k}" ${sel.includes(k as AreaId) ? 'checked' : ''}> ${l}</label>`).join('');
const estados = (sel: string, vazio: string) => `<option value="">${vazio}</option>` + UFS.map(u => `<option ${u === sel ? 'selected' : ''}>${u}</option>`).join('');

/** Área sugerida pelos certificados desta página. Nada é enviado; a pessoa marca se quiser. */
const sugestao = () => sugerirArea(exportable().flatMap(d => [...Object.values(d.fields).map(f => f.valor), d.meta?.resumo || '']));

const POLITICA = `
  <p><b>RASCUNHO, em revisão.</b> Este ainda não é o texto definitivo da política.</p>
  <p><b>Quem responde:</b> Vamberto Oliveira de Souza, desenvolvedor do CertificaR Acadêmico. <a href="${CONTATO_URL}" target="_blank" rel="noopener">Contato</a>.</p>
  <p><b>O que guardamos no cadastro de eventos:</b> o seu e-mail, as áreas que você marcou, o estado (se informar), a data e a versão do aceite e um código interno para o link de saída. Nenhum certificado, currículo ou dado lido deles entra neste cadastro.</p>
  <p><b>Para quê:</b> enviar avisos de eventos acadêmicos das suas áreas. A base é o seu consentimento.</p>
  <p><b>Quem processa:</b> a Cloudflare (hospedagem e proteção contra robôs) e o Resend (envio de e-mail), com servidores que podem ficar fora do Brasil.</p>
  <p><b>Por quanto tempo:</b> até você sair. Sair apaga o cadastro. Códigos pendentes vencem em 10 minutos; os registros de limite de envio, em um dia, e não guardam o e-mail em texto.</p>
  <p><b>Medição:</b> contamos, somados e sem identificar ninguém, quantas vezes o convite apareceu, quantas pessoas aceitaram e as notas de avaliação.</p>
  <p><b>Seus direitos:</b> ver, corrigir e excluir o cadastro nesta página, ou sair pelo link de qualquer e-mail de eventos. Para outros pedidos previstos na LGPD, use o contato acima.</p>
  <p class="muted">Versão ${POLITICA_VERSAO}.</p>`;

function cadastroHTML() {
  if (st.token && st.meus) return `<div class="panel stack"><h2>Meus interesses</h2>
    <div class="row">${marcas(st.meus.areas, 'meu')}</div>
    <label class="small">Estado (opcional)<select data-ev="meu-uf">${estados(st.meus.uf, 'Qualquer')}</select></label>
    <div class="row"><button class="btn primary sm" data-act="ev-salvar">Salvar</button><button class="btn sm danger" data-act="ev-excluir">Excluir meu cadastro</button><button class="btn sm ghost" data-act="ev-fechar">Fechar neste aparelho</button></div>
    <p class="small" role="status">${esc(st.msg)}</p></div>`;
  const s = sugestao();
  if (st.etapa === 'codigo') return `<form class="panel stack" id="evCodigo"><h2>Confirme o seu e-mail</h2>
    <p class="small">Enviamos um código para <b>${esc(st.email)}</b>.</p>
    <label class="small">Código de 6 dígitos<input type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" id="evCod" required></label>
    <div class="row"><button class="btn primary sm" type="submit" ${st.enviando ? 'disabled' : ''}>Confirmar</button><button class="btn sm ghost" type="button" data-act="ev-voltar">Voltar</button></div>
    <p class="small" role="status">${esc(st.msg)}</p></form>`;
  return `<form class="panel stack" id="evCadastro"><h2>Receber eventos da sua área</h2>
    <p class="small muted">Cadastro separado da compra: não cria conta paga nem mexe em créditos.</p>
    ${s && !st.areas.includes(s) ? `<p class="small">Pelos certificados desta página, parece que você atua em <b>${AREAS[s]}</b>. <button class="linkbtn" type="button" data-act="ev-sugerida" data-area="${s}">Marcar ${AREAS[s]}</button></p>` : ''}
    <label class="small">E-mail<input type="text" inputmode="email" autocomplete="email" data-ev="email" value="${esc(st.email)}" required></label>
    <div class="row">${marcas(st.areas, 'area')}</div>
    <label class="small">Estado (opcional)<select data-ev="uf">${estados(st.uf, 'Qualquer')}</select></label>
    <label class="ck"><input type="checkbox" data-ev="aceite" ${st.aceite ? 'checked' : ''}> Quero receber eventos por e-mail e li a política de privacidade.</label>
    <div class="row"><button class="btn primary sm" type="submit" ${st.enviando ? 'disabled' : ''}>Receber código</button><button class="btn sm ghost" type="button" data-act="ev-entrar">Já me cadastrei</button></div>
    <p class="small" role="status">${esc(st.msg)}</p></form>`;
}

function agendaHTML() {
  const lista = st.eventos;
  return `<div class="panel stack"><h2>Próximos eventos</h2>
    <div class="row"><label class="small">Área<select data-ev="filtro"><option value="">Todas</option>${Object.entries(AREAS).map(([k, l]) => `<option value="${k}" ${k === st.filtro ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="small">Estado<select data-ev="filtroUf">${estados(st.filtroUf, 'Todos')}</select></label></div>
    ${!lista ? '<p class="small muted">Carregando…</p>' : !lista.length ? '<p class="small muted">Nenhum evento publicado para este filtro.</p>' : lista.map(e => `<article class="stack" style="gap:2px"><a href="${esc(e.link)}" target="_blank" rel="noopener noreferrer"><b>${esc(e.nome)}</b></a>
      <span class="small muted">${AREAS[e.area]} · ${br(e.inicio)}${e.fim ? ' a ' + br(e.fim) : ''} · ${e.online ? 'on-line' : esc([e.cidade, e.uf].filter(Boolean).join('/'))}</span>
      ${e.submissao === 'aberta' ? `<span class="chip ok">Submissões até ${br(e.prazoSubmissao)}</span>` : e.submissao === 'encerrada' ? '<span class="chip neutral">Submissões encerradas</span>' : ''}</article>`).join('')}
    <details><summary>Divulgue seu evento</summary><form class="stack" id="evSugerir" style="margin-top:8px">
      <label class="small">Nome<input type="text" name="nome" maxlength="160" required></label>
      <label class="small">Área<select name="area">${Object.entries(AREAS).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label>
      <label class="ck"><input type="checkbox" name="online"> Evento on-line</label>
      <label class="small">Cidade<input type="text" name="cidade" maxlength="80"></label>
      <label class="small">Estado<select name="uf">${estados('', 'Escolha')}</select></label>
      <label class="small">Começa em<input type="date" name="inicio" required></label>
      <label class="small">Termina em (opcional)<input type="date" name="fim"></label>
      <label class="small">Prazo de submissão (opcional)<input type="date" name="prazoSubmissao"></label>
      <label class="small">Página oficial (https)<input type="url" name="link" required></label>
      <div><button class="btn sm" type="submit">Enviar para revisão</button></div></form></details></div>`;
}

function render() {
  const el = $('#evOut'); if (!el) return;
  const politicaAberta = location.hash === '#privacidade' || !!el.querySelector('#politica[open]');
  el.innerHTML = `
    ${st.sair ? `<div class="notice stack"><p><b>Sair dos avisos de eventos?</b> O seu cadastro será apagado.</p><div class="row"><button class="btn danger" data-act="ev-sair">Sair e apagar</button></div></div>` : ''}
    ${S.flags.agenda ? agendaHTML() : ''}
    ${S.flags.interesse ? cadastroHTML() : ''}
    <details class="panel" id="politica" ${politicaAberta ? 'open' : ''}><summary><b>Política de privacidade do cadastro de eventos</b></summary><div class="stack small" style="margin-top:8px">${POLITICA}</div></details>`;
}

async function carregarEventos() {
  if (!S.flags.agenda) return;
  try { st.eventos = (await api<{ eventos: EventoPublico[] }>(`eventos?area=${st.filtro}&uf=${st.filtroUf}`)).eventos; }
  catch { st.eventos = []; }
  render();
}
function esquecer(msg = '') { st.token = null; st.meus = null; st.etapa = 'form'; st.msg = msg; store(SESSAO, null); }
async function carregarMeus() {
  if (!st.token || !S.flags.interesse) return;
  try { const j = await api('interesse/meus', { token: st.token }); st.meus = { areas: j.areas, uf: j.uf }; }
  catch (e) { if ((e as { codigo?: string }).codigo === 'sessao_interesse') esquecer(); }
  render();
}

async function comEnvio(f: () => Promise<void>) {
  st.enviando = true; st.msg = ''; render();
  try { await f(); } catch (e) { st.msg = (e as Error).message; }
  st.enviando = false; render();
}

/** Abre a aba no cadastro. Nada vem marcado: a pessoa escolhe. */
function abrirCadastro() { showTab('eventos'); render(); $('#evCadastro')?.scrollIntoView({ behavior: 'smooth' }); }

function convite() {
  const el = document.getElementById('convite'); if (!el) return;
  if (!S.flags.interesse || st.token) { el.innerHTML = ''; return; }
  el.innerHTML = `<div class="panel stack"><h3>Quer receber eventos da sua área por e-mail?</h3><div><button class="btn sm" data-act="ev-abrir">Escolher minhas áreas</button></div></div>`;
  if (!store(VISTO)) { store(VISTO, 1); metrica('convite_visto'); }
}

/** Chamado depois que o serviço informa o que está ligado. */
export function iniciarEventos() {
  const aba = $('#tabEventos'); aba.hidden = !(S.flags.agenda || S.flags.interesse);
  if (location.hash === '#eventos' && aba.hidden && !st.sair) showTab('inicio');
  render(); carregarEventos(); carregarMeus(); convite();
}

export function initEventos() {
  const sair = new URLSearchParams(location.search).get('sair');
  if (sair) { st.sair = sair; history.replaceState(null, '', location.pathname + '#eventos'); showTab('eventos'); render(); }
  else if (HASH_INICIAL === '#privacidade') { showTab('eventos'); history.replaceState(null, '', '#privacidade'); render(); }

  addEventListener('cl:share', convite);
  addEventListener('cl:rateopen', () => {
    const on = !!S.flags.interesse && !st.token;
    $('#rateInvite').hidden = !on;
    if (S.flags.interesse) $('#rateNote').textContent = 'A sua nota entra somada, sem identificar você. O comentário fica só neste aparelho.';
    if (on && !store(VISTO)) { store(VISTO, 1); metrica('convite_visto'); }
  });
  addEventListener('cl:rated', e => {
    if (!S.flags.interesse) return;
    metrica('avaliacao', (e as CustomEvent<number>).detail);
    if (!$('#rateInvite').hidden && $<HTMLInputElement>('#rateEventos').checked) abrirCadastro();
  });

  document.addEventListener('input', e => {
    const t = e.target as HTMLInputElement, k = t.dataset?.ev;
    if (k === 'email') st.email = t.value;
  });
  document.addEventListener('change', e => {
    const t = e.target as HTMLInputElement, k = t.dataset?.ev; if (!k) return;
    const alterna = (l: AreaId[]) => t.checked ? [...l, t.value as AreaId] : l.filter(a => a !== t.value);
    if (k === 'area') st.areas = alterna(st.areas);
    else if (k === 'uf') st.uf = t.value;
    else if (k === 'aceite') st.aceite = t.checked;
    else if (k === 'meu' && st.meus) st.meus.areas = alterna(st.meus.areas);
    else if (k === 'meu-uf' && st.meus) st.meus.uf = t.value;
    else if (k === 'filtro' || k === 'filtroUf') { st[k] = t.value; st.eventos = null; render(); carregarEventos(); }
  });
  document.addEventListener('click', async e => {
    const b = (e.target as Element).closest<HTMLElement>('[data-act^="ev-"]'); if (!b) return;
    switch (b.dataset.act) {
      case 'ev-abrir': abrirCadastro(); break;
      case 'ev-sugerida': st.areas = [...new Set([...st.areas, b.dataset.area as AreaId])]; render(); break;
      case 'ev-voltar': st.etapa = 'form'; st.msg = ''; render(); break;
      case 'ev-entrar':
        if (!st.email) { st.msg = 'Digite o e-mail e toque de novo em "Já me cadastrei".'; render(); break; }
        await comEnvio(async () => { await api('interesse/codigo', { email: st.email, turnstile: await humano() }); st.etapa = 'codigo'; });
        break;
      case 'ev-salvar': await comEnvio(async () => { await api('interesse/atualizar', { token: st.token, ...st.meus }); st.msg = 'Salvo.'; }); break;
      case 'ev-excluir':
        if (!confirm('Excluir o seu cadastro de eventos? Os seus créditos não são afetados.')) break;
        await comEnvio(async () => { await api('interesse/excluir', { token: st.token }); esquecer(); toast('Cadastro de eventos excluído.'); });
        break;
      case 'ev-fechar': esquecer(); render(); break;
      case 'ev-sair':
        await comEnvio(async () => { await api('interesse/sair', { token: st.sair }); st.sair = ''; esquecer(); toast('Cadastro de eventos apagado.'); });
        break;
    }
  });
  document.addEventListener('submit', async e => {
    const f = e.target as HTMLFormElement;
    if (f.id === 'evCadastro') {
      e.preventDefault();
      if (!st.areas.length || !st.aceite) { st.msg = 'Marque pelo menos uma área e a caixa de aceite.'; render(); return; }
      await comEnvio(async () => { await api('interesse/codigo', { email: st.email, areas: st.areas, uf: st.uf, aceite: true, turnstile: await humano() }); st.etapa = 'codigo'; });
      $('#evCod')?.focus();
    } else if (f.id === 'evCodigo') {
      e.preventDefault();
      const codigo = $<HTMLInputElement>('#evCod').value.trim();
      await comEnvio(async () => {
        const j = await api('interesse/confirmar', { email: st.email, codigo });
        st.token = j.token; st.meus = { areas: j.areas, uf: j.uf }; st.etapa = 'form'; store(SESSAO, j.token); st.msg = 'Cadastro confirmado.';
      });
    } else if (f.id === 'evSugerir') {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(f)) as Record<string, unknown>;
      try { const j = await api('eventos/sugerir', { ...d, online: d.online === 'on', turnstile: await humano() }); toast(j.mensagem); f.reset(); }
      catch (err) { toast((err as Error).message); }
    }
  });
}
