/**
 * Venda de créditos pela Kiwify.
 *
 * - A Kiwify avisa cada compra, reembolso ou chargeback pelo webhook (POST /api/kiwify/webhook).
 * - Cada e-mail de comprador tem uma licença com créditos (1 crédito = 1 leitura por IA).
 * - A pessoa entra no app com o e-mail da compra (em produção, um código enviado por e-mail)
 *   e recebe um token de sessão, guardado no navegador.
 *
 * Chaves no KV (LICENCAS):
 *   lic:<hash do e-mail>      licença (JSON)
 *   sessao3:<hash do token>   e-mail da sessão (expira em 7 dias); as antigas "sessao:" e "sessao2:" não valem mais
 *   codigo:<hash do e-mail>   código de acesso pendente (expira em 5 min)
 *   envio:<hash do e-mail>    trava de reenvio do código (60 s)
 *   teste:<hash do IP>        leituras de teste usadas sem compra
 */
import type { Counter } from './limits';

export interface Store extends Counter { delete?(key: string): Promise<void> }

export interface Pedido { creditos: number; status: 'pago' | 'reembolsado' | 'chargeback'; em: string; produto?: string }
export interface Licenca {
  email: string;
  creditos: number;
  usados: number;
  status: 'ativa' | 'bloqueada';
  pedidos: Record<string, Pedido>;
  criada: string;
  atualizada: string;
}

export const SESSAO_TTL = 60 * 60 * 24 * 7;
const CODIGO_TTL = 60 * 5;
const CODIGO_TENTATIVAS = 5;

export const normEmail = (e: unknown) => String(e ?? '').trim().toLowerCase();
export const validEmail = (e: string) => e.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
export const saldo = (l: Licenca) => Math.max(0, l.creditos - l.usados);

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
export async function sha256(s: string): Promise<string> { return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))); }

export async function hmacSha1Hex(key: string, body: string): Promise<string> {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(body)));
}

/** Comparação em tempo constante, para não vazar a assinatura por tempo de resposta. */
export function igual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const licKey = async (email: string) => `lic:${await sha256(normEmail(email))}`;

export async function getLic(s: Store, email: string): Promise<Licenca | null> {
  const raw = await s.get(await licKey(email));
  try { return raw ? JSON.parse(raw) as Licenca : null; } catch { return null; }
}
export async function putLic(s: Store, l: Licenca, now = new Date()): Promise<void> {
  l.atualizada = now.toISOString();
  await s.put(await licKey(l.email), JSON.stringify(l));
}
export function novaLic(email: string, now = new Date()): Licenca {
  const t = now.toISOString();
  return { email: normEmail(email), creditos: 0, usados: 0, status: 'ativa', pedidos: {}, criada: t, atualizada: t };
}

/* ---------------- Sessões ---------------- */
function tokenAleatorio(): string {
  const b = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export async function criarSessao(s: Store, email: string): Promise<string> {
  const token = tokenAleatorio();
  await s.put(`sessao3:${await sha256(token)}`, normEmail(email), { expirationTtl: SESSAO_TTL });
  return token;
}
export async function emailDaSessao(s: Store, token: string): Promise<string | null> {
  if (!token || token.length > 100) return null;
  return (await s.get(`sessao3:${await sha256(token)}`)) || null;
}
export async function encerrarSessao(s: Store, token: string): Promise<void> {
  const k = `sessao3:${await sha256(token)}`;
  if (s.delete) await s.delete(k); else await s.put(k, '', { expirationTtl: 60 });
}
export function bearer(req: Request): string {
  const h = req.headers.get('authorization') || '';
  return h.toLowerCase().startsWith('bearer ') ? h.slice(7).trim() : '';
}

/* ---------------- Código de acesso por e-mail ---------------- */
export async function podeEnviar(s: Store, email: string): Promise<boolean> {
  const k = `envio:${await sha256(normEmail(email))}`;
  if (await s.get(k)) return false;
  await s.put(k, '1', { expirationTtl: 60 });
  return true;
}
export async function gerarCodigo(s: Store, email: string): Promise<string> {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000;
  const codigo = String(n).padStart(6, '0'), e = normEmail(email);
  await s.put(`codigo:${await sha256(e)}`, JSON.stringify({ h: await sha256(`${codigo}|${e}`), t: 0, ate: Date.now() + CODIGO_TTL * 1000 }), { expirationTtl: CODIGO_TTL });
  return codigo;
}
export async function conferirCodigo(s: Store, email: string, codigo: string): Promise<boolean> {
  const e = normEmail(email), k = `codigo:${await sha256(e)}`;
  const raw = await s.get(k); if (!raw) return false;
  let reg: { h: string; t: number; ate: number };
  try { reg = JSON.parse(raw); } catch { return false; }
  if (!Number.isFinite(reg.ate) || reg.ate <= Date.now() || reg.t >= CODIGO_TENTATIVAS) return false;
  if (igual(reg.h, await sha256(`${String(codigo).trim()}|${e}`))) {
    if (s.delete) await s.delete(k); else await s.put(k, '{"h":"","t":99}', { expirationTtl: 60 });
    return true;
  }
  reg.t++; await s.put(k, JSON.stringify(reg), { expirationTtl: Math.max(60, Math.ceil((reg.ate - Date.now()) / 1000)) });
  return false;
}

/* ---------------- Webhook da Kiwify ---------------- */
export type ResultadoWebhook = { acao: 'creditado' | 'estornado' | 'repetido' | 'ignorado'; creditos?: number; motivo?: string };

/** Créditos de cada produto: KIWIFY_PRODUTOS = '{"<id do produto>": 50, ...}'; senão, CREDITOS_PADRAO. */
export function creditosDoProduto(produtoId: string, mapa: string | undefined, padrao: number): number {
  if (mapa) {
    try { const m = JSON.parse(mapa) as Record<string, number>; if (produtoId && Number.isFinite(m[produtoId])) return Math.max(0, Math.floor(m[produtoId])); }
    catch { /* mapa mal formado: usa o padrão */ }
  }
  return padrao;
}

/** Aplica um evento da Kiwify à licença do comprador. Idempotente: o mesmo pedido não credita duas vezes. */
export async function aplicarEventoKiwify(s: Store, p: any, opts: { mapa?: string; padrao: number; now?: Date }): Promise<ResultadoWebhook> {
  const now = opts.now || new Date();
  const pedidoId = String(p?.order_id ?? p?.order_ref ?? '').trim();
  const email = normEmail(p?.Customer?.email ?? p?.customer?.email);
  const status = String(p?.order_status ?? '').toLowerCase();
  const evento = String(p?.webhook_event_type ?? '').toLowerCase();
  const produto = String(p?.Product?.product_id ?? p?.product_id ?? '');
  if (!pedidoId || !validEmail(email)) return { acao: 'ignorado', motivo: 'sem pedido ou e-mail' };

  const chargeback = status === 'chargedback' || evento === 'chargeback';
  const reembolso = status === 'refunded' || evento === 'order_refunded';
  // estorno tem precedência: um aviso de reembolso pode vir com o status ainda "paid"
  const pago = !chargeback && !reembolso && (status === 'paid' || evento === 'order_approved');
  if (!pago && !chargeback && !reembolso) return { acao: 'ignorado', motivo: `status ${status || evento || 'desconhecido'}` };

  const lic = (await getLic(s, email)) || novaLic(email, now);
  const atual = lic.pedidos[pedidoId];

  if (pago) {
    if (atual) return { acao: 'repetido' };
    const creditos = creditosDoProduto(produto, opts.mapa, opts.padrao);
    lic.pedidos[pedidoId] = { creditos, status: 'pago', em: now.toISOString(), produto: produto || undefined };
    lic.creditos += creditos;
    await putLic(s, lic, now);
    return { acao: 'creditado', creditos };
  }

  // reembolso ou chargeback
  if (!atual || atual.status !== 'pago') {
    if (chargeback && atual?.status !== 'chargeback') lic.status = 'bloqueada';
    // guarda o estorno que chegou antes da compra, para a compra atrasada não creditar
    if (!atual) lic.pedidos[pedidoId] = { creditos: 0, status: chargeback ? 'chargeback' : 'reembolsado', em: now.toISOString(), produto: produto || undefined };
    if (!atual || chargeback) await putLic(s, lic, now);
    return { acao: atual ? 'repetido' : 'ignorado', motivo: atual ? undefined : 'pedido não encontrado' };
  }
  lic.creditos = Math.max(0, lic.creditos - atual.creditos);
  atual.status = chargeback ? 'chargeback' : 'reembolsado';
  if (chargeback) lic.status = 'bloqueada';
  await putLic(s, lic, now);
  return { acao: 'estornado', creditos: atual.creditos };
}

/* ---------------- Leituras de teste (sem compra) ---------------- */
const TESTE_TTL = 60 * 60 * 24 * 365;
export async function testeUsados(s: Store, pessoa: string): Promise<number> { return Number((await s.get(`teste:${pessoa}`)) || 0); }
export async function testeAjustar(s: Store, pessoa: string, delta: number): Promise<number> {
  const n = Math.max(0, (await testeUsados(s, pessoa)) + delta);
  await s.put(`teste:${pessoa}`, String(n), { expirationTtl: TESTE_TTL });
  return n;
}

/** Envia o código de acesso pelo Resend (resend.com). */
export async function enviarCodigoEmail(apiKey: string, remetente: string, para: string, codigo: string, fetchImpl: typeof fetch): Promise<boolean> {
  try {
    const r = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: remetente, to: [para], subject: `Seu código do CertificaR Acadêmico: ${codigo}`,
        text: `Seu código de acesso ao CertificaR Acadêmico é ${codigo}.\n\nEle vale por 5 minutos. Se você não pediu este código, ignore este e-mail.`,
      }),
    });
    return r.ok;
  } catch { return false; }
}
