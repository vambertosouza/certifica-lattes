/** Cliente do serviço de leitura (Worker). */
import { MAX_IMAGES, type LerRequest, type LerResponse, type LerErro } from '@cl/shared';
import { S, store, type AppDoc } from '../state';
import { blobToBase64 } from './files';

/** Endereço do serviço. Vazio = mesmo domínio do app. */
const BASE = (import.meta.env.VITE_API_BASE as string | undefined) || '';

export async function checkHealth(): Promise<void> {
  try {
    const r = await fetch(`${BASE}/api/saude`, { cache: 'no-store' });
    if (!r.ok) throw new Error(String(r.status));
    const j = await r.json() as {
      leitura: 'ativa' | 'simulada' | 'desligada'; limiteDiario: number; turnstile: boolean;
      interesse?: boolean; agenda?: boolean; venda?: boolean; ativacao?: 'email' | 'codigo'; linkCompra?: string; leiturasTeste?: number; testeRestantes?: number;
    };
    S.api.estado = j.leitura; S.api.limiteDiario = j.limiteDiario; S.api.turnstile = j.turnstile;
    S.flags = { interesse: !!j.interesse, agenda: !!j.agenda };
    const a = S.acesso;
    a.venda = !!j.venda; a.ativacao = j.ativacao || 'email'; a.linkCompra = /^https:\/\//.test(j.linkCompra || '') ? j.linkCompra! : '';
    a.leiturasTeste = j.leiturasTeste || 0; a.testeRestantes = j.testeRestantes ?? null;
    if (a.venda && a.token) await atualizarSaldo();
  } catch { S.api.estado = 'offline'; }
}

/* ---------------- Acesso (compra pela Kiwify) ---------------- */
const authHeaders = (): Record<string, string> => S.acesso.token ? { authorization: `Bearer ${S.acesso.token}` } : {};

async function chamar<T>(rota: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`${BASE}/api/acesso/${rota}`, body === undefined
      ? { headers: authHeaders(), cache: 'no-store' }
      : { method: 'POST', headers: { 'content-type': 'application/json', ...authHeaders() }, body: JSON.stringify(body) });
  } catch { throw new ApiError('rede', 'Sem conexão com o serviço. Confira a internet e tente de novo.'); }
  let j: any; try { j = await r.json(); } catch { throw new ApiError('resposta_invalida', 'O serviço respondeu fora do formato esperado.'); }
  if (!j.ok) throw new ApiError(j.codigo, j.mensagem);
  return j as T;
}

function guardarSessao(token: string | null, email: string | null) {
  S.acesso.token = token; S.acesso.email = email;
  store('cl2_token', token); store('cl2_email', email);
}

export async function atualizarSaldo(): Promise<void> {
  try { const j = await chamar<{ restantes: number }>('saldo'); S.acesso.restantes = j.restantes; }
  catch (e) { if ((e as ApiError).codigo === 'sessao') { guardarSessao(null, null); S.acesso.restantes = null; } }
}

/** Primeiro passo: pede o código (modo "codigo") ou entra direto (modo "email"). */
export async function pedirCodigo(email: string): Promise<string> {
  const j = await chamar<{ modo: 'codigo' | 'email'; mensagem?: string }>('codigo', { email });
  return j.mensagem || '';
}

export async function entrar(email: string, codigo?: string): Promise<void> {
  const j = await chamar<{ token: string; email: string; restantes: number }>('entrar', { email, codigo });
  guardarSessao(j.token, j.email); S.acesso.restantes = j.restantes;
}

export async function sair(): Promise<void> {
  try { await chamar('sair', {}); } catch { /* a sessão some do aparelho de qualquer jeito */ }
  guardarSessao(null, null); S.acesso.restantes = null;
}

export class ApiError extends Error { constructor(readonly codigo: string, msg: string) { super(msg); } }

export async function lerDocumento(doc: AppDoc, signal: AbortSignal, turnstile?: string): Promise<LerResponse> {
  const imgs = doc.pages.filter(p => p.blob).slice(0, MAX_IMAGES);
  const body: LerRequest = {
    imagens: await Promise.all(imgs.map(p => blobToBase64(p.blob!))),
    paginas: doc.pages.filter(p => p.text).map(p => ({ n: p.n, texto: p.text })),
    totalPaginas: doc.pageCount,
    textoDeOCR: doc.pages.some(p => p.ocr),
    turnstile,
  };
  let r: Response;
  try {
    r = await fetch(`${BASE}/api/ler`, { method: 'POST', headers: { 'content-type': 'application/json', ...authHeaders() }, body: JSON.stringify(body), signal });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw new ApiError('cancelado', 'Leitura interrompida.');
    throw new ApiError('rede', 'Sem conexão com o serviço de leitura. Confira a internet e tente de novo.');
  }
  let j: LerResponse | LerErro;
  try { j = await r.json(); } catch { throw new ApiError('resposta_invalida', 'O serviço de leitura respondeu fora do formato esperado.'); }
  if (!j.ok) throw new ApiError(j.codigo, j.mensagem);
  if (typeof j.restantesHoje === 'number') S.api.restantes = j.restantesHoje;
  if (j.plano === 'pago' && typeof j.restantes === 'number') S.acesso.restantes = j.restantes;
  if (j.plano === 'teste' && typeof j.restantes === 'number') S.acesso.testeRestantes = j.restantes;
  return j;
}
