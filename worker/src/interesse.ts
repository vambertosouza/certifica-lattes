/**
 * Rotas do cadastro de interesse (flag INTERESSE), da agenda de eventos (flag AGENDA)
 * e do informativo (flag INFORMATIVO). Com as flags desligadas, nada é coletado.
 * Saída e exclusão continuam funcionando mesmo com a flag desligada.
 */
import {
  AREAS, areasValidas, hojeBR, novaSugestao, publicos, ufValida, type Evento, type EventoPublico,
} from '@cl/shared';
import { aplicarBase, BaseMemoria, type Base, type Inscrito, type Metrica, type OpBase } from './base';
import { fila } from './cofre';
import { bearer, igual, normEmail, sha256, validEmail } from './licencas';
import { limitedText } from './security';
import type { Deps, Env } from './handler';

export interface Ajuda {
  json(body: unknown, status: number): Response;
  erro(codigo: string): Response;
  /** Confere o Turnstile quando o serviço exige; devolve a resposta de erro, se houver. */
  humano(token: unknown): Promise<Response | null>;
}

export const interesseLigado = (env: Env) => env.INTERESSE === '1' && !!(env.RESEND_API_KEY && env.EMAIL_REMETENTE);
export const agendaLigada = (env: Env) => env.AGENDA === '1';

const memoria = new BaseMemoria(), naFila = fila();
type Chamar = <T>(op: OpBase) => Promise<T>;
function baseDe(env: Env, deps: Deps): Chamar | null {
  const local = deps.base || (!env.COFRE && env.PROVEDOR === 'simulado' ? memoria : null);
  if (local) return <T>(op: OpBase) => naFila(() => aplicarBase(local as Base, op, deps.now)) as Promise<T>;
  const ns = env.COFRE; if (!ns) return null;
  return async <T>(op: OpBase) => {
    const r = await ns.get(ns.idFromName('interesse')).fetch('https://cofre/op', { method: 'POST', body: JSON.stringify(op) });
    if (!r.ok) throw new Error(`base ${r.status}`);
    return ((await r.json()) as { v: T }).v;
  };
}

const aleatorio = (n: number) => [...crypto.getRandomValues(new Uint8Array(n))].map(x => x.toString(16).padStart(2, '0')).join('');
const corpo = async (req: Request): Promise<any> => { try { return JSON.parse(await limitedText(req, 8 * 1024)); } catch { return null; } };
/** "id.segredo" do link de saída e da sessão de gerenciamento. */
const chave = (t: unknown) => { const m = /^([0-9a-f]{64})\.([0-9a-f]{32})$/.exec(String(t ?? '')); return m ? { id: m[1], segredo: m[2] } : null; };

async function enviar(env: Env, deps: Deps, para: string, assunto: string, texto: string, headers?: Record<string, string>): Promise<boolean> {
  try {
    const r = await (deps.fetchImpl || fetch)('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({ from: env.EMAIL_REMETENTE, to: [para], subject: assunto, text: texto, ...(headers ? { headers } : {}) }),
    });
    return r.ok;
  } catch { return false; }
}

export async function rotaInteresse(req: Request, env: Env, deps: Deps, rota: string, a: Ajuda): Promise<Response> {
  const url = new URL(req.url), base = baseDe(env, deps);
  const semRota = () => a.json({ ok: false, codigo: 'nao_encontrado', mensagem: 'Rota não encontrada.' }, 404);
  // Saída e exclusão: valem sempre.
  if (rota === 'sair' || rota === 'excluir') {
    if (req.method !== 'POST') return a.erro('metodo');
    const k = chave(url.searchParams.get('t') || (await corpo(req))?.token);
    if (!base) return a.erro('nao_configurado');
    if (k) await base({ tipo: 'int.excluir', ...k });
    return a.json({ ok: true }, 200);
  }
  if (!interesseLigado(env)) return semRota();
  if (!base) return a.erro('nao_configurado');
  if (req.method !== 'POST') return a.erro('metodo');
  const b = await corpo(req); if (!b) return a.erro('invalido');

  if (rota === 'metrica') {
    const n = Number(b.estrelas);
    const nome: Metrica | null = b.nome === 'convite_visto' ? 'convite_visto' : b.nome === 'avaliacao' && [1, 2, 3, 4, 5].includes(n) ? `avaliacao_${n}` as Metrica : null;
    if (!nome) return a.erro('invalido');
    await base({ tipo: 'int.metrica', nome });
    return a.json({ ok: true }, 200);
  }

  if (rota === 'codigo') {
    const email = normEmail(b.email);
    if (!validEmail(email)) return a.erro('email_invalido');
    const barrado = await a.humano(b.turnstile); if (barrado) return barrado;
    const areas = areasValidas(b.areas), novo = b.aceite === true;
    if (novo && !areas.length) return a.erro('invalido');
    const id = await sha256(email);
    const codigo = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');
    const enviarAgora = await base<boolean>({
      tipo: 'int.pedirCodigo', id, codigoHash: await sha256(`${codigo}|${id}`), limiteDia: Math.max(0, Number(env.INTERESSE_ENVIOS_DIA ?? 40)),
      ...(novo ? { cadastro: { areas, uf: ufValida(b.uf) } } : {}),
    });
    if (enviarAgora) {
      if (novo) await base({ tipo: 'int.metrica', nome: 'aceitou' });
      const ok = await enviar(env, deps, email, `Código para os avisos de eventos: ${codigo}`,
        `Seu código é ${codigo} e vale por 10 minutos.\n\nEle confirma o cadastro de interesse em eventos do CertificaR Acadêmico. Se você não pediu, ignore: nada será cadastrado.\n\nPolítica de privacidade: ${url.origin}/#privacidade`);
      if (!ok) console.log(JSON.stringify({ evento: 'interesse', ok: false, codigo: 'envio_email' }));
    }
    // Mesma resposta para quem já está cadastrado ou não.
    return a.json({ ok: true, mensagem: 'Se o pedido puder ser atendido, o código chega em instantes. Confira também o spam.' }, 200);
  }

  if (rota === 'confirmar') {
    const email = normEmail(b.email);
    if (!validEmail(email)) return a.erro('email_invalido');
    const id = await sha256(email);
    const r = await base<{ segredo: string; areas: string[]; uf: string } | null>({ tipo: 'int.confirmar', id, email, codigo: String(b.codigo ?? '').trim(), segredo: aleatorio(16) });
    if (!r) return a.erro('codigo_invalido');
    return a.json({ ok: true, token: `${id}.${r.segredo}`, areas: r.areas, uf: r.uf }, 200);
  }

  const k = chave(b.token); if (!k) return a.erro('sessao_interesse');
  if (rota === 'meus') {
    const r = await base<{ areas: string[]; uf: string } | null>({ tipo: 'int.ler', ...k });
    return r ? a.json({ ok: true, ...r }, 200) : a.erro('sessao_interesse');
  }
  if (rota === 'atualizar') {
    const areas = areasValidas(b.areas); if (!areas.length) return a.erro('invalido');
    return (await base<boolean>({ tipo: 'int.atualizar', ...k, cadastro: { areas, uf: ufValida(b.uf) } })) ? a.json({ ok: true }, 200) : a.erro('sessao_interesse');
  }
  return semRota();
}

export async function rotaEventos(req: Request, env: Env, deps: Deps, rota: string, a: Ajuda): Promise<Response> {
  const semRota = () => a.json({ ok: false, codigo: 'nao_encontrado', mensagem: 'Rota não encontrada.' }, 404);
  if (!agendaLigada(env)) return semRota();
  const base = baseDe(env, deps); if (!base) return a.erro('nao_configurado');
  const url = new URL(req.url);
  if (!rota && req.method === 'GET') {
    const eventos = publicos(await base<Evento[]>({ tipo: 'int.eventos' }), hojeBR(deps.now), { area: url.searchParams.get('area') || '', uf: url.searchParams.get('uf') || '' });
    return a.json({ ok: true, eventos }, 200);
  }
  if (rota === 'sugerir') {
    if (req.method !== 'POST') return a.erro('metodo');
    const b = await corpo(req); if (!b) return a.erro('invalido');
    const barrado = await a.humano(b.turnstile); if (barrado) return barrado;
    const evento = novaSugestao({ ...b, fonte: 'formulário' }, aleatorio(8));
    if (!evento) return a.erro('evento_invalido');
    if (!(await base<boolean>({ tipo: 'int.sugerir', evento }))) return a.erro('fila_cheia');
    return a.json({ ok: true, mensagem: 'Sugestão recebida. Ela só aparece depois de revisada.' }, 200);
  }
  return semRota();
}

function textoInformativo(eventos: EventoPublico[], sair: string, origem: string) {
  const br = (d: string) => d.split('-').reverse().join('/');
  const itens = eventos.slice(0, 15).map(e => `- ${e.nome} (${AREAS[e.area]}), ${br(e.inicio)}, ${e.online ? 'on-line' : [e.cidade, e.uf].filter(Boolean).join('/')}${e.submissao === 'aberta' ? `, submissões até ${br(e.prazoSubmissao)}` : ''}\n  ${e.link}`);
  return `Próximos eventos das suas áreas:\n\n${itens.join('\n\n')}\n\nConfira datas e prazos na página oficial de cada evento.\n\nPara sair e apagar o seu cadastro: ${sair}\nPolítica de privacidade: ${origem}/#privacidade`;
}

/** Rotas do responsável (Authorization: Bearer ADMIN_TOKEN). Curadoria, medição e informativo. */
export async function rotaAdmin(req: Request, env: Env, deps: Deps, rota: string, a: Ajuda): Promise<Response> {
  if (!env.ADMIN_TOKEN || !igual(bearer(req), env.ADMIN_TOKEN)) return a.erro('nao_autorizado');
  const base = baseDe(env, deps); if (!base) return a.erro('nao_configurado');

  if (rota === 'interesse' && req.method === 'GET') return a.json({ ok: true, ...await base<object>({ tipo: 'int.resumo' }) }, 200);
  if (rota === 'eventos' && req.method === 'GET') return a.json({ ok: true, eventos: await base<Evento[]>({ tipo: 'int.eventos' }) }, 200);
  if (req.method !== 'POST') return a.erro('metodo');
  const b = await corpo(req); if (!b) return a.erro('invalido');

  if (rota === 'eventos') {
    // {sugerir: {...}} é a entrada da varredura; {id, status} aprova ou rejeita.
    if (b.sugerir) {
      const evento = novaSugestao(b.sugerir, aleatorio(8));
      if (!evento) return a.erro('evento_invalido');
      return (await base<boolean>({ tipo: 'int.sugerir', evento })) ? a.json({ ok: true, id: evento.id }, 200) : a.erro('fila_cheia');
    }
    if (b.status !== 'aprovado' && b.status !== 'rejeitado') return a.erro('invalido');
    return (await base<boolean>({ tipo: 'int.moderar', id: String(b.id), status: b.status })) ? a.json({ ok: true }, 200) : a.erro('evento_invalido');
  }

  if (rota === 'informativo') {
    const todos = await base<(Inscrito & { id: string })[]>({ tipo: 'int.inscritos' });
    const eventos = publicos(await base<Evento[]>({ tipo: 'int.eventos' }), hojeBR(deps.now));
    const para = todos.map(i => ({ i, ev: eventos.filter(e => i.areas.includes(e.area) && (!i.uf || e.online || e.uf === i.uf)) })).filter(x => x.ev.length);
    const resumo = { cadastrados: todos.length, comEventos: para.length };
    // Sem "enviar": true é só uma simulação. O envio exige as duas flags ligadas.
    if (b.enviar !== true) return a.json({ ok: true, simulacao: true, ...resumo }, 200);
    if (env.INFORMATIVO !== '1' || !interesseLigado(env)) return a.erro('informativo_desligado');
    const inicio = Math.max(0, Math.floor(Number(b.inicio) || 0)), lote = para.slice(inicio, inicio + 40);
    const origem = new URL(req.url).origin;
    let enviados = 0;
    for (const { i, ev } of lote) {
      const t = `${i.id}.${i.segredo}`;
      const ok = await enviar(env, deps, i.email, 'Eventos da sua área — CertificaR Acadêmico', textoInformativo(ev, `${origem}/?sair=${t}`, origem), {
        'List-Unsubscribe': `<${origem}/api/interesse/sair?t=${t}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      });
      if (ok) enviados++;
    }
    const proximo = inicio + lote.length < para.length ? inicio + lote.length : null;
    return a.json({ ok: true, ...resumo, enviados, falhas: lote.length - enviados, proximo }, 200);
  }
  return a.json({ ok: false, codigo: 'nao_encontrado', mensagem: 'Rota não encontrada.' }, 404);
}
